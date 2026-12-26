import { BadRequestException, GoneException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { BreakRosterService } from '../breaks/break-roster.service';
import { AttendanceEventStatus, AttendanceSource, KioskEventType, KioskMethod, OutletKind, Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { rm } from 'fs/promises';
import { randomUUID } from 'crypto';
import { join } from 'path';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AttendanceService } from '../attendance/attendance.service';
import { FaceEnrollmentService } from '../face/face-enrollment.service';
import { DecodedPhoto, UPLOADS_ROOT, decodePhoto, saveAttendancePhoto } from '../../common/utils/attendance-photo.util';
import { businessDateString, toDateOnly } from '../../common/utils/business-date.util';
import { dayTypeFor, holidaysBetween, workWindow } from '../../common/utils/work-hours.util';
import { sealPin } from '../../common/utils/pin-cipher.util';
import { AttemptLimiter } from './attempt-limiter';
import { DeviceContext } from './device-auth.guard';
import { KioskEventDto, KioskEventsDto } from './kiosk.dto';
import {
  DayState,
  FLAG_BREAK_AUTO_CLOSED,
  FLAG_OUTSIDE_BREAK_ROSTER,
  FLAG_CLOCK_CHANGED,
  FLAG_FACE_REVIEW,
  FLAG_GUEST,
  FLAG_NO_FACE,
  FLAG_OFFLINE,
  FLAG_PENDING_REVIEW,
  FLAG_PIN,
  FLAG_UNSCHEDULED,
  OPEN_ATTENDANCE_MAX_MS,
  checkTransition,
  clockInOpensAt,
  isSevereLate,
  clockChanged,
  effectiveTime,
  inFuture,
  wasOffline,
} from './kiosk.rules';

export const REASON_WRONG_PIN = 'PIN salah';
const REASON_EMPLOYEE_NOT_FOUND = 'Karyawan tidak ditemukan';
const REASON_BAD_PHOTO = 'Foto absen tidak valid';
export const REASON_NO_FACE_PHOTO = 'Foto tanpa wajah';
export const REASON_INACTIVE = 'Karyawan nonaktif';

// Tanda yang membuat event tetap diterapkan tetapi menunggu tinjauan HR
const REVIEW_FLAGS: Record<string, string> = {
  [FLAG_CLOCK_CHANGED]: 'Jam tablet berubah',
  [FLAG_FACE_REVIEW]: 'Wajah tidak cocok',
  [FLAG_NO_FACE]: 'Belum daftar wajah',
  [FLAG_UNSCHEDULED]: 'Tidak terjadwal di cabang ini',
  [FLAG_PIN]: 'Absen dengan PIN',
};

// 10 kegagalan per tablet per 10 menit, terpisah untuk identify dan PIN
const LIMIT_FAILURES = 10;
const LIMIT_WINDOW_MS = 10 * 60_000;

export type PinHolder = { id: string; attendancePinHash: string | null; attendancePinCipher: string | null };

export interface EventResult {
  id: string;
  status: AttendanceEventStatus;
  reason: string | null;
}

type Tx = Prisma.TransactionClient;

interface ClockInContext {
  opensAt: Date;
  date: Date;
  punctuality: Awaited<ReturnType<AttendanceService['punctuality']>>;
}

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Menerapkan event absen dari tablet tepat sekali. Id event (dari tablet) adalah kunci
 * primer AttendanceEvent: kiriman ulang mengembalikan hasil yang tersimpan.
 */
@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);
  private readonly limiter = new AttemptLimiter(LIMIT_FAILURES, LIMIT_WINDOW_MS);

  constructor(
    private prisma: PrismaService,
    private attendance: AttendanceService,
    private faceEnrollment: FaceEnrollmentService,
    private notifications: NotificationsService,
  ) {}

  /**
   * Hasil dikembalikan sesuai urutan kiriman. Dua jenis kegagalan dibedakan:
   * - kesalahan event itu sendiri yang akan sama setiap kali dikirim (mis. foto tidak bisa
   *   dibaca) -> disimpan NEEDS_REVIEW, tidak diterapkan, dijawab (lihat applyOne);
   * - error server/infrastruktur (DB putus, timeout transaksi, disk) dan jatah PIN habis ->
   *   tidak ikut di `results`; tablet tetap mengantre dan mengirim ulang (aman: idempoten).
   */
  async ingest(device: DeviceContext, dto: KioskEventsDto): Promise<{ results: EventResult[] }> {
    const receivedAt = new Date();
    // Selisih jam sekarang: yang diukur tablet tepat sebelum batch (GET /kiosk/time) bila ada.
    // deviceNow dicap sebelum unggahan; unggahan lambat (foto, Nginx menampung body) membuat
    // receivedAt - deviceNow membengkak dan menandai CLOCK_CHANGED palsu. Bentuk lama tetap diterima.
    const offsetNowMs = dto.offsetNowMs ?? receivedAt.getTime() - new Date(dto.deviceNow).getTime();
    const ordered = dto.events
      .map((e, index) => ({ e, index, effective: effectiveTime(new Date(e.deviceTime), e.offsetAtEventMs) }))
      .sort((a, b) => a.effective.getTime() - b.effective.getTime() || a.index - b.index);

    const results: (EventResult | null)[] = new Array(dto.events.length).fill(null);
    for (const { e, index, effective } of ordered) {
      try {
        results[index] = await this.applyOne(device, e, effective, offsetNowMs, receivedAt);
      } catch (err) {
        // Error tak terduga = sementara: jangan disimpan permanen, biarkan tablet mengulang
        this.logger.error(`Event ${e.id} gagal diproses, menunggu kiriman ulang: ${err?.message}`, err?.stack);
        results[index] = null;
      }
    }
    const done = results.filter((r): r is EventResult => r !== null);
    if (done.some((r) => r.status === AttendanceEventStatus.NEEDS_REVIEW)) {
      this.notifications.fire(() => this.notifications.reviewNeeded(device.outletId));
    }
    return { results: done };
  }

  async identify(device: DeviceContext, photoBase64: string) {
    const key = `identify:${device.deviceId}`;
    if (!this.limiter.tryAcquire(key)) {
      throw new HttpException('Terlalu banyak percobaan, coba lagi beberapa menit lagi', HttpStatus.TOO_MANY_REQUESTS);
    }
    const photo = decodePhoto(photoBase64, 'Foto');
    const match = await this.faceEnrollment.identify(photo.buffer);
    if (!match) throw new NotFoundException('Wajah tidak dikenali');
    const employee = await this.prisma.employeeProfile.findUnique({
      where: { id: match.employeeId },
      select: { fullName: true, outlet: { select: { name: true } } },
    });
    if (!employee) throw new NotFoundException('Wajah tidak dikenali');
    this.limiter.release(key);
    return {
      employeeId: match.employeeId,
      fullName: employee.fullName,
      homeOutletName: employee.outlet.name,
      score: match.score,
    };
  }

  private async applyOne(
    device: DeviceContext,
    e: KioskEventDto,
    effective: Date,
    offsetNowMs: number,
    receivedAt: Date,
  ): Promise<EventResult | null> {
    // 1. Sudah pernah diterima: kembalikan hasil tersimpan, tanpa kerja lain
    const stored = await this.findStored(e.id);
    if (stored) return stored;

    const employee = await this.prisma.employeeProfile.findUnique({
      where: { id: e.employeeId },
      select: { id: true, outletId: true, attendancePinHash: true, attendancePinCipher: true, user: { select: { isActive: true } } },
    });
    // Tidak bisa disimpan (FK); tetap dijawab agar tidak terkirim ulang terus
    if (!employee) return { id: e.id, status: AttendanceEventStatus.REJECTED, reason: REASON_EMPLOYEE_NOT_FOUND };

    // 2. Tanda
    const flags = new Set<string>();
    if (clockChanged(e.offsetAtEventMs, offsetNowMs) || e.clockSuspect || inFuture(effective, receivedAt)) {
      flags.add(FLAG_CLOCK_CHANGED);
    }
    if (wasOffline(effective, receivedAt)) flags.add(FLAG_OFFLINE);
    const isGuest = employee.outletId !== device.outletId;
    if (isGuest) flags.add(FLAG_GUEST);

    const base = {
      id: e.id,
      deviceId: device.deviceId,
      employeeId: e.employeeId,
      outletId: device.outletId,
      type: e.type,
      method: e.method,
      deviceTime: new Date(e.deviceTime),
      offsetAtEventMs: e.offsetAtEventMs,
      effectiveTime: effective,
      localScore: e.localScore ?? null,
      receivedAt,
    };

    // Akun nonaktif: tidak diterapkan, disimpan agar HR melihatnya
    if (!employee.user.isActive) {
      return this.storeNotApplied(base, flags, AttendanceEventStatus.NEEDS_REVIEW, REASON_INACTIVE);
    }

    // 3. PIN diperiksa server; salah -> ditolak, tidak diterapkan.
    //    Jatah PIN salah tablet ini habis -> tidak dijawab (diulang tablet setelah jendela lewat)
    if (e.method === KioskMethod.PIN) {
      const pin = await this.checkPin(device.deviceId, employee, e.pin);
      if (pin === 'budget') return null;
      if (pin === 'wrong') return this.storeNotApplied(base, flags, AttendanceEventStatus.REJECTED, REASON_WRONG_PIN);
    }

    // 4. Foto diperiksa (harus berisi wajah) dan disimpan (di luar transaksi: berat)
    let photo: DecodedPhoto;
    try {
      photo = decodePhoto(e.photoBase64, 'Foto absen');
    } catch (err) {
      if (!(err instanceof BadRequestException)) throw err;
      // Kesalahan deterministik event ini: kiriman ulang pasti gagal sama -> simpan, jangan ulang
      return this.storeNotApplied(base, flags, AttendanceEventStatus.NEEDS_REVIEW, `${REASON_BAD_PHOTO}: ${err.message}`);
    }
    // Wajah tidak dicocokkan lagi (keputusan pemilik): foto cukup berisi satu wajah, selain itu ditolak
    const noFace = await this.faceEnrollment.faceProblem(photo.buffer);
    if (noFace) return this.storeNotApplied(base, flags, AttendanceEventStatus.REJECTED, `${REASON_NO_FACE_PHOTO}: ${noFace}`);
    const serverScore = null;

    // Keterlambatan dihitung sebelum transaksi (kueri jadwal/libur tidak memegang koneksi transaksi)
    const clockIn =
      e.type === KioskEventType.CLOCK_IN ? await this.clockInContext(e.employeeId, device.outletId, effective) : null;

    const photoPath = await saveAttendancePhoto(photo);
    try {
      return await this.prisma.$transaction(
        (tx) => this.applyInTx(tx, device, e, effective, isGuest, flags, base, photoPath, serverScore, clockIn, false),
        { maxWait: 10_000, timeout: 20_000 },
      );
    } catch (err) {
      // Percobaan ini tidak tersimpan: foto yang baru disimpan dibuang
      await rm(join(UPLOADS_ROOT, photoPath.replace(/^\/uploads\//, '')), { force: true }).catch(() => undefined);
      // Kiriman ganda serentak: kunci primer menolak yang kalah, kembalikan hasil yang menang
      if (isUniqueViolation(err)) {
        const winner = await this.findStored(e.id);
        if (winner) return winner;
      }
      throw err;
    }
  }

  private async clockInContext(employeeId: string, outletId: string, effective: Date): Promise<ClockInContext> {
    const ymd = businessDateString(effective);
    const date = toDateOnly(ymd);
    const outlet = await this.prisma.outlet.findUniqueOrThrow({ where: { id: outletId } });
    const { start } = workWindow(outlet, dayTypeFor(ymd, await holidaysBetween(this.prisma, ymd, ymd)));
    return { date, opensAt: clockInOpensAt(ymd, start), punctuality: await this.attendance.punctuality(employeeId, outlet, date, effective) };
  }

  /**
   * Absen kru resto dari HP sendiri (cabang menyalakan absen HP): cukup selfie berisi wajah,
   * lalu diterapkan dengan aturan yang sama dengan tablet. Urutan tidak sah langsung ditolak.
   */
  async phone(userId: string, type: KioskEventType, photoBase64: string): Promise<EventResult> {
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId },
      select: { id: true, outletId: true, user: { select: { isActive: true } } },
    });
    if (!profile) throw new NotFoundException('Profil karyawan tidak ditemukan');
    const outlet = await this.attendance.workingOutletToday(profile.id);
    if (!profile.user.isActive || outlet.kind !== OutletKind.RESTO || !outlet.phoneAttendance) {
      throw new GoneException('Absen hanya lewat tablet cabang');
    }
    const photo = decodePhoto(photoBase64, 'Foto absen');
    const noFace = await this.faceEnrollment.faceProblem(photo.buffer);
    if (noFace) throw new BadRequestException(`Absen ditolak: ${noFace}`);

    const now = new Date();
    const e = { id: randomUUID(), employeeId: profile.id, type };
    const isGuest = profile.outletId !== outlet.id;
    const flags = new Set<string>(isGuest ? [FLAG_GUEST] : []);
    const base = {
      id: e.id,
      deviceId: null,
      employeeId: profile.id,
      outletId: outlet.id,
      type,
      method: KioskMethod.FACE_SERVER,
      deviceTime: now,
      offsetAtEventMs: 0,
      effectiveTime: now,
      localScore: null,
      receivedAt: now,
    };
    const clockIn = type === KioskEventType.CLOCK_IN ? await this.clockInContext(profile.id, outlet.id, now) : null;
    const photoPath = await saveAttendancePhoto(photo);
    const device = { deviceId: null, outletId: outlet.id };
    let result: EventResult;
    try {
      result = await this.prisma.$transaction(
        (tx) => this.applyInTx(tx, device, e, now, isGuest, flags, base, photoPath, null, clockIn, true),
        { maxWait: 10_000, timeout: 20_000 },
      );
    } catch (err) {
      await rm(join(UPLOADS_ROOT, photoPath.replace(/^\/uploads\//, '')), { force: true }).catch(() => undefined);
      throw err;
    }
    if (result.status === AttendanceEventStatus.NEEDS_REVIEW) {
      this.notifications.fire(() => this.notifications.reviewNeeded(outlet.id));
    }
    return result;
  }

  private async applyInTx(
    tx: Tx,
    // deviceId null = HP kru
    device: { deviceId: string | null; outletId: string },
    e: Pick<KioskEventDto, 'id' | 'employeeId' | 'type'>,
    effective: Date,
    isGuest: boolean,
    flags: Set<string>,
    base: Omit<Prisma.AttendanceEventUncheckedCreateInput, 'status' | 'applied'>,
    photoPath: string,
    serverScore: number | null,
    clockIn: ClockInContext | null,
    // HP: kru masih di layar, urutan tidak sah dijawab sebagai galat (tidak disimpan)
    rejectInvalid: boolean,
  ): Promise<EventResult> {
    // Event seorang kru diterapkan bergiliran (dua tablet / dua kiriman serentak)
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${e.employeeId}))`;

    // 5. Keadaan absen: CLOCK_IN -> baris tanggal kalender waktu absen; lainnya -> absen terbuka
    const isClockIn = e.type === KioskEventType.CLOCK_IN;
    const include = {
      breaks: { where: { endBreak: null }, orderBy: { startBreak: 'desc' as const }, take: 1 },
      outlet: { select: { breakLimitMins: true, severeLateAfter: true } },
    };
    const row = isClockIn
      ? await tx.attendance.findFirst({
          where: { employeeId: e.employeeId, date: toDateOnly(businessDateString(effective)) },
          include,
        })
      : await tx.attendance.findFirst({
          where: {
            employeeId: e.employeeId,
            clockOutTime: null,
            // Hanya absen yang dimulai sebelum kejadian: event telat untuk hari D tidak
            // menempel ke absen hari berikutnya
            clockInTime: { gte: new Date(effective.getTime() - OPEN_ATTENDANCE_MAX_MS), lte: effective },
          },
          orderBy: { clockInTime: 'desc' },
          include,
        });
    let openBreak = row?.breaks[0] ?? null;
    const noBreak = !!row?.clockInTime && isSevereLate(row.clockInTime, row.lateMinutes, ymd(row.date), row.outlet.severeLateAfter);
    // Istirahat otomatis (lewat toleransi cabang dari mulai sesi) yang belum dibuat timer server: buat dulu,
    // supaya "Selesai istirahat" / "Pulang" berikutnya menutupnya dan "Istirahat" tidak membuat dua
    if (!isClockIn && row?.clockInTime && !row.clockOutTime && !openBreak && !noBreak) {
      const slot = await tx.breakRoster.findUnique({
        where: { employeeId_date: { employeeId: e.employeeId, date: row.date } },
        select: { startAt: true, outlet: { select: { breakAutoStartMins: true } }, employee: { select: { breakAutoStartMins: true } } },
      });
      const hadBreak = slot ? (await tx.attendanceBreak.count({ where: { attendanceId: row.id } })) > 0 : true;
      const autoAt = slot ? BreakRosterService.autoStartAt(slot.startAt, row.clockInTime, hadBreak, effective, slot.employee.breakAutoStartMins ?? slot.outlet.breakAutoStartMins) : null;
      if (autoAt) {
        openBreak = await tx.attendanceBreak.create({ data: { attendanceId: row.id, startBreak: autoAt, autoStarted: true } });
      }
    }
    const state: DayState | null = row?.clockInTime
      ? { attendanceId: row.id, clockIn: row.clockInTime, clockOut: row.clockOutTime, openBreakStart: openBreak?.startBreak ?? null, noBreak }
      : null;

    const dateYmd = isClockIn || !row ? businessDateString(effective) : ymd(row.date);
    if (isGuest) {
      const here = await tx.shiftSchedule.findFirst({
        where: { employeeId: e.employeeId, date: toDateOnly(dateYmd), outletId: device.outletId },
        select: { id: true },
      });
      if (!here) flags.add(FLAG_UNSCHEDULED);
    }

    const transition = checkTransition(state, e.type, effective, clockIn?.opensAt);
    if ('reason' in transition) {
      if (rejectInvalid) throw new BadRequestException(transition.reason);
      // Urutan tidak sah: disimpan agar terlihat, tidak diterapkan
      await tx.attendanceEvent.create({
        data: {
          ...base,
          photoPath,
          serverScore,
          status: AttendanceEventStatus.NEEDS_REVIEW,
          applied: false,
          reason: transition.reason,
          flags: [...flags],
          attendanceId: row?.id ?? null,
        },
      });
      return { id: e.id, status: AttendanceEventStatus.NEEDS_REVIEW, reason: transition.reason };
    }

    const closeBreakAt = transition.ok ? transition.closeBreakAt : undefined;
    if (closeBreakAt) flags.add(FLAG_BREAK_AUTO_CLOSED);
    const review = Object.keys(REVIEW_FLAGS).filter((f) => flags.has(f));
    if (review.length) flags.add(FLAG_PENDING_REVIEW);
    const mergedFlags = (existing: string[] = []) => [...new Set([...existing, ...flags])];

    // 6. Terapkan ke Attendance / AttendanceBreak
    let attendanceId: string;
    let createdAttendance: boolean | null = null;
    if (isClockIn) {
      const { date, punctuality } = clockIn!;
      const data = {
        outletId: device.outletId,
        clockInTime: effective,
        clockInPhotoUrl: photoPath,
        clockInFaceScore: serverScore,
        ...punctuality,
        source: device.deviceId ? AttendanceSource.TABLET : AttendanceSource.MOBILE,
        deviceId: device.deviceId,
        isGuest,
      };
      // Baris tanpa jam masuk (mis. dibuat koreksi) dilengkapi, bukan diduplikasi
      const saved = row
        ? await tx.attendance.update({ where: { id: row.id }, data: { ...data, flags: mergedFlags(row.flags) } })
        : await tx.attendance.create({ data: { ...data, employeeId: e.employeeId, date, flags: mergedFlags() } });
      attendanceId = saved.id;
      if (flags.has(FLAG_UNSCHEDULED)) {
        // Kru langsung absen di cabang yang dibantu: tugas hari itu ikut pindah, supaya giliran istirahat,
        // aplikasi HP dan absen berikutnya memakai cabang ini (dikembalikan bila HR menolak absen masuknya)
        const day = { employeeId: e.employeeId, date };
        await tx.shiftSchedule.updateMany({ where: day, data: { outletId: device.outletId } });
        await tx.breakRoster.deleteMany({ where: { ...day, outletId: { not: device.outletId } } });
      }
      createdAttendance = !row;
    } else {
      // checkTransition ok untuk selain CLOCK_IN berarti ada absen terbuka
      const open = row!;
      attendanceId = open.id;
      if (e.type === KioskEventType.BREAK_START) {
        const slot = await tx.breakRoster.findUnique({
          where: { employeeId_date: { employeeId: e.employeeId, date: toDateOnly(dateYmd) } },
          select: { startAt: true, endAt: true },
        });
        const outsideRoster = BreakRosterService.outside(slot, effective);
        if (outsideRoster) flags.add(FLAG_OUTSIDE_BREAK_ROSTER);
        await tx.attendanceBreak.create({ data: { attendanceId, startBreak: effective, outsideRoster } });
        // Tetap istirahat padahal diperintah tidak istirahat: lembur tunai yang belum dibayar batal
        await tx.breakSkipOrder.deleteMany({ where: { employeeId: e.employeeId, date: toDateOnly(dateYmd), paidAt: null } });
      }
      if (e.type === KioskEventType.BREAK_END || closeBreakAt) {
        await this.closeBreak(tx, openBreak!, effective, open.outlet.breakLimitMins);
      }
      await tx.attendance.update({
        where: { id: attendanceId },
        data: {
          flags: mergedFlags(open.flags),
          ...(e.type === KioskEventType.CLOCK_OUT && {
            clockOutTime: effective,
            clockOutPhotoUrl: photoPath,
            clockOutFaceScore: serverScore,
          }),
        },
      });
    }

    const status = review.length ? AttendanceEventStatus.NEEDS_REVIEW : AttendanceEventStatus.APPLIED;
    const reason = review.length ? review.map((f) => REVIEW_FLAGS[f]).join(', ') : null;
    await tx.attendanceEvent.create({
      data: { ...base, photoPath, serverScore, status, applied: true, reason, flags: [...flags], attendanceId, createdAttendance },
    });
    return { id: e.id, status, reason };
  }

  /** Sama dengan istirahat dari HP: menit dibulatkan, lewat batas cabang ditandai. */
  private closeBreak(tx: Tx, brk: { id: string; startBreak: Date }, end: Date, breakLimitMins: number) {
    const totalMinutes = Math.round((end.getTime() - brk.startBreak.getTime()) / 60_000);
    const isOverLimit = totalMinutes > breakLimitMins;
    return tx.attendanceBreak.update({
      where: { id: brk.id },
      data: { endBreak: end, totalMinutes, isOverLimit, overLimitMins: isOverLimit ? totalMinutes - breakLimitMins : 0 },
    });
  }

  /** Null bila PIN benar. Setiap percobaan memesan jatah lebih dulu; yang benar dikembalikan. */
  /** Periksa PIN dengan jatah percobaan per tablet (dipakai event absen dan pengajuan dari tablet). */
  async checkPin(deviceId: string, employee: PinHolder, pin?: string): Promise<'budget' | 'wrong' | null> {
    const key = `pin:${deviceId}`;
    if (!this.limiter.tryAcquire(key)) return 'budget';
    const pinHash = employee.attendancePinHash;
    let ok = false;
    if (pinHash && pin) {
      try {
        ok = await bcrypt.compare(pin, pinHash);
      } catch {
        ok = false; // hash rusak dianggap PIN salah
      }
    }
    if (!ok) return 'wrong';
    this.limiter.release(key);
    // PIN lama hanya punya hash; begitu dipakai dengan benar, disimpan juga untuk tombol mata HR
    if (!employee.attendancePinCipher) {
      await this.prisma.employeeProfile.updateMany({ where: { id: employee.id, attendancePinHash: pinHash }, data: { attendancePinCipher: sealPin(pin!) } });
    }
    return null;
  }

  /** Simpan event yang tidak diterapkan (PIN salah, foto tidak terbaca); jawaban tetap untuk kiriman ulang. */
  private async storeNotApplied(
    base: Omit<Prisma.AttendanceEventUncheckedCreateInput, 'status' | 'applied'>,
    flags: Set<string>,
    status: AttendanceEventStatus,
    reason: string,
  ): Promise<EventResult> {
    try {
      await this.prisma.attendanceEvent.create({
        data: { ...base, status, applied: false, reason, flags: [...flags] },
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      return (await this.findStored(base.id as string))!;
    }
    return { id: base.id as string, status, reason };
  }

  private findStored(id: string): Promise<EventResult | null> {
    return this.prisma.attendanceEvent.findUnique({ where: { id }, select: { id: true, status: true, reason: true } });
  }
}
