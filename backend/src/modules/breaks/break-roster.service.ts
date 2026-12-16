import { isSevereLate } from '../kiosk/kiosk.rules';
import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Outlet, RequestStatus, RequestType, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, assertOutletAccess } from '../../common/utils/outlet-scope.util';
import { dayTypeFor, holidaysBetween, workWindow } from '../../common/utils/work-hours.util';
import {
  BUSINESS_TIMEZONE,
  businessDateString,
  businessDateTime,
  toDateOnly,
} from '../../common/utils/business-date.util';
import { NotificationsService } from '../notifications/notifications.service';
import { BreakSettings, Slot, assertBreakWindow, assignWithCapacity, leastLoaded, slotsOf } from './break-roster.util';

const STATE_KEY = 'break-roster-date';
const SEND_FROM_HOUR = 7;
const SEND_UNTIL_HOUR = 12;
// Mulai istirahat sedikit lebih awal dari giliran masih dianggap sesuai giliran
const EARLY_TOLERANCE_MS = 10 * 60_000;
// Supervisor tidak mendapat giliran istirahat
const NO_ROSTER_ROLES: UserRole[] = [UserRole.AREA_MANAGER];
// Pengajuan yang membuat kru tidak masuk pada tanggal itu
const AWAY_TYPES: RequestType[] = [RequestType.CUTI_TAHUNAN, RequestType.CUTI_KHUSUS, RequestType.IZIN, RequestType.SAKIT, RequestType.OFF];
const ALL_OUTLET_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.FINANCE_ADMIN];

interface CrewMember {
  employeeId: string;
  userId: string;
  fullName: string;
  position: string;
}

export interface RosterSlot extends Slot {
  crew: Array<{ employeeId: string; fullName: string; position: string }>;
}

export interface RosterView {
  outletId: string;
  outletName: string;
  date: string;
  enabled: boolean;
  durationMins: number;
  window: { start: string; end: string } | null;
  /** Cabang belum menyusun jadwal kru untuk tanggal ini sama sekali */
  scheduleMissing: boolean;
  /** Jam istirahat tiap kru diatur manual, tidak dibagi otomatis */
  manual: boolean;
  slots: RosterSlot[];
  /** Kru masuk yang jam istirahatnya belum diatur */
  unset: RosterSlot['crew'];
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** 150 -> "2 jam 30 menit" */
const durationText = (m: number) => [Math.floor(m / 60) && `${Math.floor(m / 60)} jam`, m % 60 && `${m % 60} menit`].filter(Boolean).join(' ') || '0 menit';
const hhmm = (d: Date) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: BUSINESS_TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const dayLabel = (ymd: string) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(toDateOnly(ymd));
const byPositionThenName = (a: CrewMember, b: CrewMember) =>
  a.position.localeCompare(b.position, 'id') || a.fullName.localeCompare(b.fullName, 'id');

/**
 * Giliran istirahat per cabang per hari. Dibagi dari jadwal kru (ShiftSchedule) saat pertama kali
 * dibutuhkan, lalu diselaraskan: kru yang dijadwalkan belakangan masuk giliran tersepi, kru yang
 * jadwalnya dihapus keluar. Setiap pagi dikirim ke Kepala Cabang dan kru (kotak masuk + Telegram).
 */
@Injectable()
export class BreakRosterService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BreakRosterService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  onModuleInit() {
    this.notifications.registerCommand('/istirahat', (userId) => this.commandReplies(userId));
    // Tetap berjalan tanpa bot: pesan kru juga masuk kotak masuk aplikasi
    this.timer = setInterval(() => void this.tick(), 60_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    try {
      await this.autoStartDue(new Date());
    } catch (err) {
      this.logger.warn(`Istirahat otomatis gagal: ${(err as Error).message}`);
    }
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: BUSINESS_TIMEZONE, hour: '2-digit', hour12: false }).format(new Date()));
    if (hour < SEND_FROM_HOUR || hour >= SEND_UNTIL_HOUR) return;
    try {
      const today = businessDateString();
      if (await this.claim(today)) await this.sendDaily(today);
    } catch (err) {
      this.logger.warn(`Giliran istirahat pagi gagal: ${(err as Error).message}`);
    }
  }

  /**
   * Saat mulai istirahat otomatis: kru sudah masuk sebelum sesinya dimulai, belum istirahat hari itu,
   * dan sudah lewat toleransi cabang (Outlet.breakAutoStartMins) dari mulai sesi. Null bila belum / tidak berlaku.
   */
  static autoStartAt(slotStart: Date, clockIn: Date | null, hadBreak: boolean, at: Date, afterMins: number): Date | null {
    if (!clockIn || hadBreak || clockIn.getTime() > slotStart.getTime()) return null;
    const due = new Date(slotStart.getTime() + afterMins * 60_000);
    return at.getTime() >= due.getTime() ? due : null;
  }

  /** Mulai istirahat otomatis untuk kru yang lewat toleransi cabang dari sesinya tanpa menekan Istirahat. */
  async autoStartDue(now: Date) {
    const ymd = businessDateString(now);
    const rows = await this.prisma.breakRoster.findMany({
      where: { date: toDateOnly(ymd), startAt: { lte: now } },
      select: { employeeId: true, startAt: true, outlet: { select: { breakAutoStartMins: true } }, employee: { select: { breakAutoStartMins: true } } },
    });
    let started = 0;
    for (const r of rows) {
      const att = await this.prisma.attendance.findFirst({
        where: { employeeId: r.employeeId, date: toDateOnly(ymd), clockInTime: { not: null }, clockOutTime: null },
        select: { id: true, date: true, clockInTime: true, lateMinutes: true, outlet: { select: { severeLateAfter: true } }, _count: { select: { breaks: true } } },
      });
      if (!att) continue;
      if (isSevereLate(att.clockInTime!, att.lateMinutes, ymd, att.outlet.severeLateAfter)) continue;
      const at = BreakRosterService.autoStartAt(r.startAt, att.clockInTime, att._count.breaks > 0, now, r.employee.breakAutoStartMins ?? r.outlet.breakAutoStartMins);
      if (!at) continue;
      // Dua proses serentak: hanya satu yang membuat (cek ulang di dalam transaksi berkunci)
      await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${r.employeeId}))`;
        if (await tx.attendanceBreak.count({ where: { attendanceId: att.id } })) return;
        await tx.attendanceBreak.create({ data: { attendanceId: att.id, startBreak: at, autoStarted: true } });
        started++;
      });
    }
    return started;
  }

  /** Tandai hari ini sudah dikirim; false bila sudah (restart server tidak mengirim dua kali). */
  private async claim(today: string) {
    const created = await this.prisma.appState.createMany({ data: [{ key: STATE_KEY, value: today }], skipDuplicates: true });
    if (created.count) return true;
    const updated = await this.prisma.appState.updateMany({ where: { key: STATE_KEY, value: { not: today } }, data: { value: today } });
    return updated.count > 0;
  }

  // ---------- data ----------

  private async outletOrThrow(outletId: string) {
    const outlet = await this.prisma.outlet.findUnique({ where: { id: outletId } });
    if (!outlet) throw new NotFoundException('Cabang tidak ditemukan');
    return outlet;
  }

  /** Kru aktif yang dijadwalkan masuk di cabang ini pada tanggal itu, plus apakah cabang punya jadwal. */
  private async scheduledCrew(outletId: string, ymd: string) {
    const date = toDateOnly(ymd);
    const dayEnd = businessDateTime(ymd, '23:59');
    const rows = await this.prisma.shiftSchedule.findMany({
      where: {
        date,
        OR: [{ outletId }, { outletId: null, employee: { outletId } }],
      },
      select: {
        employee: {
          select: {
            id: true,
            userId: true,
            fullName: true,
            user: { select: { isActive: true, role: true } },
            position: { select: { title: true } },
            // Cuti, izin, sakit atau off yang disetujui pada tanggal ini: tidak masuk, tidak dapat giliran
            requests: {
              where: {
                status: RequestStatus.APPROVED,
                type: { in: AWAY_TYPES },
                startDate: { lte: dayEnd },
                OR: [{ endDate: { gte: date } }, { endDate: null, startDate: { gte: date } }],
              },
              select: { id: true },
              take: 1,
            },
            // Diperintah tidak istirahat hari itu (lembur tunai): tidak dapat giliran
            breakSkips: { where: { date }, select: { id: true }, take: 1 },
          },
        },
      },
    });
    const crew: CrewMember[] = rows
      .filter((r) => r.employee.user.isActive && !NO_ROSTER_ROLES.includes(r.employee.user.role) && r.employee.requests.length === 0 && r.employee.breakSkips.length === 0)
      .map((r) => ({ employeeId: r.employee.id, userId: r.employee.userId, fullName: r.employee.fullName, position: r.employee.position?.title ?? '-' }))
      .sort(byPositionThenName);
    return { crew, hasSchedules: rows.length > 0 };
  }

  private settingsOf(o: Outlet | BreakSettings) {
    const s = o as BreakSettings;
    // Cabang Kantor tidak punya istirahat
    if ((o as Outlet).kind === 'KANTOR' || !s.breakRosterEnabled) return { active: false, manual: false, slots: [] };
    // Manual: tidak ada giliran bawaan, jam tiap kru diatur lewat setTime
    if (s.breakManual) return { active: true, manual: true, slots: [] };
    const slots = s.breakWindowStart && s.breakWindowEnd ? slotsOf(s) : [];
    return { active: slots.length > 0, manual: false, slots };
  }

  /** Buat giliran bila belum ada, atau selaraskan dengan jadwal terbaru. */
  private async ensure(outlet: Outlet, ymd: string) {
    const { active, manual, slots } = this.settingsOf(outlet);
    const { crew, hasSchedules } = await this.scheduledCrew(outlet.id, ymd);
    if (!active) return { active, manual, slots, hasSchedules, crew };
    const date = toDateOnly(ymd);
    const existing = await this.prisma.breakRoster.findMany({ where: { outletId: outlet.id, date } });
    const wanted = new Set(crew.map((c) => c.employeeId));
    const stale = existing.filter((r) => !wanted.has(r.employeeId)).map((r) => r.id);
    if (stale.length) await this.prisma.breakRoster.deleteMany({ where: { id: { in: stale } } });

    const kept = existing.filter((r) => wanted.has(r.employeeId));
    const have = new Set(kept.map((r) => r.employeeId));
    const missing = crew.filter((c) => !have.has(c.employeeId));
    if (missing.length && !manual) {
      let placed: Array<{ member: CrewMember; slot: number }>;
      if (kept.length === 0) {
        placed = assignWithCapacity(missing, slots, ymd);
      } else {
        const counts = slots.map((s) => kept.filter((r) => hhmm(r.startAt) === s.start).length);
        placed = missing.map((member) => {
          // Giliran tersepi yang belum penuh; bila semua penuh, yang tersepi
          const open = counts.map((c, i) => (slots[i].capacity && c >= slots[i].capacity! ? Infinity : c));
          const slot = open.some((c) => c !== Infinity) ? leastLoaded(open) : leastLoaded(counts);
          counts[slot]++;
          return { member, slot };
        });
      }
      // skipDuplicates: dua permintaan serentak, atau kru yang hari itu sudah punya giliran di cabang lain
      await this.prisma.breakRoster.createMany({
        data: placed.map(({ member, slot }) => ({
          outletId: outlet.id,
          date,
          employeeId: member.employeeId,
          startAt: businessDateTime(ymd, slots[slot].start),
          endAt: businessDateTime(ymd, slots[slot].end),
        })),
        skipDuplicates: true,
      });
    }
    return { active, manual, slots, hasSchedules, crew };
  }

  private async view(outlet: Outlet, ymd: string, sync: boolean): Promise<RosterView> {
    const { active, manual, slots, hasSchedules, crew } = sync
      ? await this.ensure(outlet, ymd)
      : { ...this.settingsOf(outlet), ...(await this.scheduledCrew(outlet.id, ymd)) };
    const rows = await this.prisma.breakRoster.findMany({
      where: { outletId: outlet.id, date: toDateOnly(ymd) },
      include: { employee: { select: { fullName: true, position: { select: { title: true } } } } },
      orderBy: { startAt: 'asc' },
    });
    const groups = new Map<string, RosterSlot>(slots.map((s) => [`${s.start}-${s.end}`, { ...s, crew: [] }]));
    for (const r of rows) {
      const start = hhmm(r.startAt);
      const end = hhmm(r.endAt);
      // Jam yang tidak cocok dengan pengaturan sekarang (diatur manual) tetap ditampilkan sebagai giliran sendiri
      const key = `${start}-${end}`;
      if (!groups.has(key)) groups.set(key, { start, end, crew: [] });
      groups.get(key)!.crew.push({ employeeId: r.employeeId, fullName: r.employee.fullName, position: r.employee.position?.title ?? '-' });
    }
    const sorted = [...groups.values()].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
    for (const g of sorted) g.crew.sort((a, b) => a.position.localeCompare(b.position, 'id') || a.fullName.localeCompare(b.fullName, 'id'));
    // Kru yang masuk hari itu tetapi jam istirahatnya belum diatur (mode manual); boleh istirahat kapan saja
    const placed = new Set(rows.map((r) => r.employeeId));
    const unset = active ? crew.filter((c) => !placed.has(c.employeeId)).map(({ employeeId, fullName, position }) => ({ employeeId, fullName, position })) : [];
    return {
      outletId: outlet.id,
      outletName: outlet.name,
      date: ymd,
      enabled: active,
      manual,
      durationMins: outlet.breakLimitMins,
      window: outlet.breakWindowStart && outlet.breakWindowEnd ? { start: outlet.breakWindowStart, end: outlet.breakWindowEnd } : null,
      scheduleMissing: !hasSchedules,
      slots: sorted,
      unset,
    };
  }

  // ---------- API ----------

  async get(actor: AuthUser, outletId: string, ymd: string) {
    assertOutletAccess(actor, outletId, 'Anda hanya bisa melihat giliran istirahat cabang Anda sendiri');
    const outlet = await this.outletOrThrow(outletId);
    // Tanggal lampau hanya dibaca apa adanya (tidak dibagi ulang dari jadwal)
    return this.view(outlet, ymd, ymd >= businessDateString());
  }

  /** Bagi ulang dari awal. Kru yang gilirannya berubah diberi tahu bila tanggalnya hari ini. */
  async regenerate(actor: AuthUser, outletId: string, ymd: string) {
    assertOutletAccess(actor, outletId, 'Anda hanya bisa mengatur giliran istirahat cabang Anda sendiri');
    this.assertNotPast(ymd);
    const outlet = await this.outletOrThrow(outletId);
    const mode = this.settingsOf(outlet);
    if (!mode.active) throw new BadRequestException('Pembagian giliran istirahat belum diaktifkan di cabang ini');
    if (mode.manual) throw new BadRequestException('Cabang ini memakai istirahat manual: atur jam tiap kru, tidak dibagi otomatis');
    const date = toDateOnly(ymd);
    const before = await this.slotByEmployee(outletId, date);
    await this.prisma.breakRoster.deleteMany({ where: { outletId, date } });
    const result = await this.view(outlet, ymd, true);
    await this.notifyChanged(outlet, ymd, before);
    return result;
  }

  async move(actor: AuthUser, outletId: string, ymd: string, employeeId: string, start: string) {
    assertOutletAccess(actor, outletId, 'Anda hanya bisa mengatur giliran istirahat cabang Anda sendiri');
    this.assertNotPast(ymd);
    const outlet = await this.outletOrThrow(outletId);
    const date = toDateOnly(ymd);
    const row = await this.prisma.breakRoster.findUnique({ where: { employeeId_date: { employeeId, date } } });
    if (!row || row.outletId !== outletId) throw new NotFoundException('Kru ini tidak ada di giliran istirahat cabang ini pada tanggal itu');
    const slot = this.settingsOf(outlet).slots.find((s) => s.start === start);
    if (!slot) throw new BadRequestException(`Giliran ${start} tidak ada di pengaturan istirahat cabang ini`);
    const before = await this.slotByEmployee(outletId, date);
    await this.prisma.breakRoster.update({
      where: { id: row.id },
      data: { startAt: businessDateTime(ymd, slot.start), endAt: businessDateTime(ymd, slot.end) },
    });
    await this.notifyChanged(outlet, ymd, before);
    return this.view(outlet, ymd, false);
  }

  async setTimeByUser(actor: AuthUser, outletId: string, ymd: string, employeeId: string, start: string, end: string) {
    assertOutletAccess(actor, outletId, 'Anda hanya bisa mengatur giliran istirahat cabang Anda sendiri');
    const me = await this.prisma.user.findUnique({ where: { id: actor.id }, select: { username: true, profile: { select: { fullName: true } } } });
    return this.setTime(await this.outletOrThrow(outletId), ymd, employeeId, start, end, me?.profile?.fullName ?? me?.username ?? 'Admin');
  }

  /**
   * Jam istirahat satu kru hari itu, diatur manual (web atau tablet). Panjang yang beda dari durasi cabang
   * tetap boleh, tetapi diberi peringatan dan HR / Supervisor cabang diberi tahu. Batas kembali dan denda
   * tetap jam mulai istirahat + durasi cabang.
   */
  async setTime(outlet: Outlet, ymd: string, employeeId: string, start: string, end: string, byName: string) {
    this.assertNotPast(ymd);
    if (!this.settingsOf(outlet).active) throw new BadRequestException('Pembagian giliran istirahat belum diaktifkan di cabang ini');
    const mins = toMin(end) - toMin(start);
    if (mins <= 0) throw new BadRequestException('Jam selesai istirahat harus setelah jam mulai');
    const dayType = dayTypeFor(ymd, await holidaysBetween(this.prisma, ymd, ymd));
    const work = workWindow(outlet, dayType);
    let a = toMin(start);
    let b = toMin(end);
    const from = toMin(work.start);
    let to = toMin(work.end);
    if (to <= from) to += 24 * 60; // jam kerja lewat tengah malam
    if (a < from) {
      a += 24 * 60;
      b += 24 * 60;
    }
    if (a < from || b > to) throw new BadRequestException(`Jam istirahat ${start}–${end} di luar jam kerja hari itu (${work.start}–${work.end})`);

    const date = toDateOnly(ymd);
    await this.ensure(outlet, ymd);
    let row = await this.prisma.breakRoster.findUnique({ where: { employeeId_date: { employeeId, date } }, include: { employee: { select: { fullName: true } } } });
    if (!row) {
      // Mode manual: kru yang masuk belum punya baris sampai jamnya diatur pertama kali
      const { crew } = await this.scheduledCrew(outlet.id, ymd);
      if (crew.some((c) => c.employeeId === employeeId)) {
        row = await this.prisma.breakRoster.create({
          data: { outletId: outlet.id, date, employeeId, startAt: businessDateTime(ymd, start), endAt: businessDateTime(ymd, end) },
          include: { employee: { select: { fullName: true } } },
        });
      }
    }
    if (!row || row.outletId !== outlet.id) throw new NotFoundException('Kru ini tidak dijadwalkan masuk di cabang ini pada tanggal itu');
    const started = await this.prisma.attendanceBreak.count({ where: { attendance: { employeeId, date } } });
    if (started) throw new BadRequestException(`${row.employee.fullName} sudah mulai istirahat hari ini, jamnya tidak bisa diubah lagi`);

    const before = await this.slotByEmployee(outlet.id, date);
    await this.prisma.breakRoster.update({ where: { id: row.id }, data: { startAt: businessDateTime(ymd, start), endAt: businessDateTime(ymd, end) } });
    await this.notifyChanged(outlet, ymd, before);

    const offBy = mins - outlet.breakLimitMins;
    const warning = offBy === 0 ? null : `${durationText(mins)}, ${offBy > 0 ? 'lebih' : 'kurang'} ${durationText(Math.abs(offBy))} dari durasi istirahat ${durationText(outlet.breakLimitMins)}`;
    if (warning) {
      const to = await this.notifications.admins([UserRole.HR_ADMIN, UserRole.AREA_MANAGER], outlet.id);
      this.notifications.fire(() =>
        this.notifications.notify(to, `⚠️ Istirahat tidak sesuai durasi — ${outlet.name}\n${byName} mengatur istirahat ${row.employee.fullName} ${start}–${end} (${warning}).`),
      );
    }
    return { ...(await this.view(outlet, ymd, false)), warning };
  }

  /** Tablet: giliran hari ini untuk diatur penanggung jawab cabang, dengan perubahan satu kru bila ada. */
  async atTablet(outletId: string, byName: string, change?: { employeeId: string; start: string; end: string }) {
    const outlet = await this.outletOrThrow(outletId);
    const ymd = businessDateString();
    if (change) return this.setTime(outlet, ymd, change.employeeId, change.start, change.end, byName);
    return { ...(await this.view(outlet, ymd, true)), warning: null };
  }

  /** Pembagian dengan pengaturan dari form (belum disimpan). Tidak menulis apa pun. */
  async simulate(actor: AuthUser, outletId: string, ymd: string, overrides: Partial<BreakSettings>) {
    assertOutletAccess(actor, outletId, 'Anda hanya bisa melihat giliran istirahat cabang Anda sendiri');
    const outlet = await this.outletOrThrow(outletId);
    // Simulasi hanya untuk pembagian otomatis
    const settings = { ...outlet, ...overrides, breakRosterEnabled: true, breakManual: false };
    assertBreakWindow(settings);
    const slots = slotsOf(settings);
    const { crew, hasSchedules } = await this.scheduledCrew(outletId, ymd);
    const groups: RosterSlot[] = slots.map((s) => ({ ...s, crew: [] }));
    for (const { member, slot } of assignWithCapacity(crew, slots, ymd)) {
      groups[slot].crew.push({ employeeId: member.employeeId, fullName: member.fullName, position: member.position });
    }
    const result: RosterView = {
      outletId,
      outletName: outlet.name,
      date: ymd,
      enabled: true,
      durationMins: settings.breakLimitMins,
      window: { start: settings.breakWindowStart!, end: settings.breakWindowEnd! },
      scheduleMissing: !hasSchedules,
      manual: false,
      slots: groups,
      unset: [],
    };
    return result;
  }

  /** Kirim hasil simulasi hanya ke Telegram akun yang meminta. */
  async simulateToTelegram(actor: AuthUser, outletId: string, ymd: string, overrides: Partial<BreakSettings>) {
    const result = await this.simulate(actor, outletId, ymd, overrides);
    if (!(await this.notifications.canReach(actor.id))) {
      return { sent: false, reason: 'Akun Anda belum terhubung ke Telegram, atau bot belum dipasang. Hubungkan lewat menu Akun → Telegram.' };
    }
    await this.notifications.notify([actor.id], `🧪 SIMULASI (tidak dikirim ke kru)\n${this.summaryText(result)}`);
    return { sent: true };
  }

  /**
   * Jadwal istirahat hari ini untuk tablet cabang: sesi beserta kru, jam mulai/selesai dalam ISO.
   * null bila cabang tidak membagi giliran (kru bebas istirahat).
   */
  async forTablet(outletId: string) {
    const ymd = businessDateString();
    const outlet = await this.prisma.outlet.findUnique({ where: { id: outletId } });
    if (!outlet || !this.settingsOf(outlet).active) return null;
    const v = await this.view(outlet, ymd, true);
    // Toleransi mulai istirahat: khusus kru bila diatur, selain itu ikut cabang
    const custom = new Map(
      (
        await this.prisma.employeeProfile.findMany({
          where: { id: { in: v.slots.flatMap((s) => s.crew.map((c) => c.employeeId)) }, breakAutoStartMins: { not: null } },
          select: { id: true, breakAutoStartMins: true },
        })
      ).map((e) => [e.id, e.breakAutoStartMins!]),
    );
    return {
      date: ymd,
      durationMins: v.durationMins,
      sessions: v.slots.map((s) => ({
        start: s.start,
        end: s.end,
        startAt: businessDateTime(ymd, s.start).toISOString(),
        endAt: businessDateTime(ymd, s.end).toISOString(),
        crew: s.crew.map((c) => ({ employeeId: c.employeeId, fullName: c.fullName, autoStartMins: custom.get(c.employeeId) ?? outlet.breakAutoStartMins })),
      })),
    };
  }

  /** Bagi / selaraskan giliran cabang pada tanggal itu bila cabang membagi giliran (tanpa cek akses). */
  async syncFor(outletId: string, ymd: string) {
    const outlet = await this.prisma.outlet.findUnique({ where: { id: outletId } });
    if (outlet && this.settingsOf(outlet).active) await this.ensure(outlet, ymd);
  }

  /** Giliran sendiri hari ini untuk aplikasi kru (null bila cabang tidak membagi giliran). */
  async mySlot(employeeId: string, outletId: string, ymd = businessDateString()) {
    const outlet = await this.prisma.outlet.findUnique({ where: { id: outletId } });
    if (!outlet || !this.settingsOf(outlet).active) return null;
    await this.ensure(outlet, ymd);
    const row = await this.prisma.breakRoster.findUnique({ where: { employeeId_date: { employeeId, date: toDateOnly(ymd) } } });
    return row ? { start: hhmm(row.startAt), end: hhmm(row.endAt), startAt: row.startAt, endAt: row.endAt } : null;
  }

  /** Untuk tablet: istirahat yang dimulai di luar giliran (toleransi 10 menit lebih awal). */
  static outside(slot: { startAt: Date; endAt: Date } | null, at: Date) {
    if (!slot) return false;
    return at.getTime() < slot.startAt.getTime() - EARLY_TOLERANCE_MS || at.getTime() >= slot.endAt.getTime();
  }

  // ---------- pesan ----------

  summaryText(v: RosterView) {
    const head = `☕ Giliran istirahat · ${v.outletName} · ${dayLabel(v.date)}`;
    if (v.scheduleMissing) return `${head}\nJadwal kru tanggal ini belum dibuat, jadi giliran belum bisa dibagi.`;
    const lines = v.slots.map((s) => `${s.start}–${s.end}  ${s.crew.length ? s.crew.map((c) => `${c.fullName} (${c.position})`).join(', ') : '-'}`);
    if (v.unset.length) lines.push(`Belum diatur  ${v.unset.map((c) => `${c.fullName} (${c.position})`).join(', ')}`);
    return `${head}\n${lines.join('\n')}`;
  }

  private crewText(slot: { start: string; end: string }, minutes: number) {
    return `${slot.start}–${slot.end} (${minutes} menit)`;
  }

  /** Pesan pagi: ringkasan ke Kepala Cabang, giliran sendiri ke setiap kru. Mengembalikan jumlah cabang. */
  async sendDaily(ymd: string) {
    const outlets = await this.prisma.outlet.findMany({ where: { isActive: true, breakRosterEnabled: true } });
    let count = 0;
    for (const outlet of outlets) {
      if (!this.settingsOf(outlet).active) continue;
      const v = await this.view(outlet, ymd, true);
      count++;
      const managers = await this.notifications.storeManagers(outlet.id);
      await this.notifications.notify(managers, this.summaryText(v), this.notifications.adminLink('outlets'));
      const users = await this.usersOf(v);
      for (const s of v.slots) {
        for (const c of s.crew) {
          const userId = users.get(c.employeeId);
          if (userId) await this.notifications.crewMessage(userId, '☕ Giliran istirahat hari ini', this.crewText(s, v.durationMins));
        }
      }
    }
    return count;
  }

  /** Kirim ulang pesan pagi hari ini (mis. server mati saat jam kirim). */
  async resendToday() {
    return { outlets: await this.sendDaily(businessDateString()) };
  }

  private async usersOf(v: RosterView) {
    const ids = v.slots.flatMap((s) => s.crew.map((c) => c.employeeId));
    const rows = await this.prisma.employeeProfile.findMany({ where: { id: { in: ids } }, select: { id: true, userId: true } });
    return new Map(rows.map((r) => [r.id, r.userId]));
  }

  private async slotByEmployee(outletId: string, date: Date) {
    const rows = await this.prisma.breakRoster.findMany({ where: { outletId, date } });
    return new Map(rows.map((r) => [r.employeeId, `${hhmm(r.startAt)}-${hhmm(r.endAt)}`]));
  }

  private async notifyChanged(outlet: Outlet, ymd: string, before: Map<string, string>) {
    if (ymd !== businessDateString()) return;
    const v = await this.view(outlet, ymd, false);
    const users = await this.usersOf(v);
    for (const s of v.slots) {
      for (const c of s.crew) {
        const userId = users.get(c.employeeId);
        if (!userId || before.get(c.employeeId) === `${s.start}-${s.end}`) continue;
        this.notifications.fire(() =>
          this.notifications.crewMessage(userId, '☕ Giliran istirahat diubah', `Istirahat hari ini: ${this.crewText(s, v.durationMins)}`),
        );
      }
    }
  }

  private assertNotPast(ymd: string) {
    if (ymd < businessDateString()) throw new BadRequestException('Giliran istirahat tanggal yang sudah lewat tidak bisa diubah');
  }

  /** Balasan perintah /istirahat sesuai peran akun. */
  private async commandReplies(userId: string): Promise<string[]> {
    const ymd = businessDateString();
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, profile: { select: { id: true, outletId: true } } },
    });
    if (!user) return ['Akun tidak ditemukan.'];
    const textOf = async (o: Outlet) => this.summaryText(await this.view(o, ymd, true));

    if (ALL_OUTLET_ROLES.includes(user.role)) {
      const outlets = await this.prisma.outlet.findMany({ where: { isActive: true, breakRosterEnabled: true }, orderBy: { name: 'asc' } });
      const active = outlets.filter((o) => this.settingsOf(o).active);
      if (!active.length) return ['Belum ada cabang yang memakai pembagian giliran istirahat.'];
      return Promise.all(active.map(textOf));
    }
    const outletId = user.profile?.outletId;
    if (!outletId || !user.profile) return ['Akun ini belum terdaftar di cabang mana pun.'];
    const outlet = await this.prisma.outlet.findUnique({ where: { id: outletId } });
    if (!outlet || !this.settingsOf(outlet).active) return ['Cabang Anda belum memakai pembagian giliran istirahat.'];
    if (user.role === UserRole.STORE_MANAGER) return [await textOf(outlet)];

    // Kru: giliran sendiri, di cabang tempat bertugas hari ini (bisa berbeda dari cabang asal)
    const row = await this.prisma.breakRoster.findUnique({
      where: { employeeId_date: { employeeId: user.profile.id, date: toDateOnly(ymd) } },
      include: { outlet: true },
    });
    if (!row) {
      await this.ensure(outlet, ymd);
      const again = await this.prisma.breakRoster.findUnique({ where: { employeeId_date: { employeeId: user.profile.id, date: toDateOnly(ymd) } } });
      if (!again) return ['Anda tidak punya giliran istirahat hari ini (tidak dijadwalkan masuk, atau jadwal belum dibuat).'];
      return [`☕ Istirahat hari ini: ${this.crewText({ start: hhmm(again.startAt), end: hhmm(again.endAt) }, outlet.breakLimitMins)}`];
    }
    return [`☕ Istirahat hari ini di ${row.outlet.name}: ${this.crewText({ start: hhmm(row.startAt), end: hhmm(row.endAt) }, row.outlet.breakLimitMins)}`];
  }
}
