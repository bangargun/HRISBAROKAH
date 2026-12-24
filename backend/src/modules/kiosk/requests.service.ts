import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { KioskMethod, UserRole } from '@prisma/client';

const ADMIN_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN, UserRole.OWNER];
const SKIP_BREAK_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER];
import { PrismaService } from '../../prisma/prisma.service';
import { decodePhoto } from '../../common/utils/attendance-photo.util';
import { FaceEnrollmentService } from '../face/face-enrollment.service';
import { RequestsService } from '../requests/requests.service';
import { DeviceContext } from './device-auth.guard';
import { EventsService } from './events.service';
import { KioskBreakSwapDto, KioskBreakTimesDto, KioskSkipBreakDto, KioskFaceEnrollDto, KioskPinCheckDto, KioskProofDto, KioskRecapDto, KioskRequestDto } from './kiosk.dto';
import { BreakSwapService } from '../breaks/break-swap.service';
import { BreakRosterService } from '../breaks/break-roster.service';
import { BreakSkipService } from '../breaks/break-skip.service';
import { WorshipService } from '../worship/worship.service';
import { PayrollService } from '../payroll/payroll.service';
import { NotificationsService } from '../notifications/notifications.service';

/**
 * Pengajuan cuti / izin / sakit dari tablet. Tablet sudah mengenali kru, tetapi server memastikan ulang:
 * wajah dicocokkan dengan wajah terdaftar, atau PIN diperiksa. Butuh internet (tidak diantrekan).
 */
@Injectable()
export class KioskRequestsService {
  constructor(
    private prisma: PrismaService,
    private faceEnrollment: FaceEnrollmentService,
    private events: EventsService,
    private requests: RequestsService,
    private notifications: NotificationsService,
    private payroll: PayrollService,
    private swaps: BreakSwapService,
    private roster: BreakRosterService,
    private skips: BreakSkipService,
    private worship: WorshipService,
  ) {}

  /**
   * Atur jam istirahat kru hari ini dari tablet cabang. Tanpa wajah / PIN (keputusan pemilik): jam yang
   * panjangnya beda dari durasi cabang tetap dilaporkan ke HR / Supervisor oleh BreakRosterService.
   */
  breakTimes(device: DeviceContext, dto: KioskBreakTimesDto) {
    return this.roster.atTablet(device.outletId, device.supervisor ? `${device.supervisor.fullName} (mode pengawas)` : 'Tablet cabang', dto.change);
  }

  /**
   * Lembur tanpa istirahat: perintah hanya Kepala Cabang / Supervisor / HR (PIN atau mode pengawas),
   * tanda sudah dibayar oleh kasir (PIN kru mana pun yang aktif, namanya dicatat).
   */
  async skipBreak(device: DeviceContext, dto: KioskSkipBreakDto) {
    if (!dto.action) return this.skips.today(device.outletId);
    let byName: string;
    if (device.supervisor) {
      byName = `${device.supervisor.fullName} (mode pengawas)`;
    } else {
      if (!dto.by) throw new BadRequestException('Pilih nama Anda dan masukkan PIN');
      const who = await this.proven(device, dto.by);
      if (dto.action !== 'pay') {
        const user = await this.prisma.user.findUnique({ where: { id: who.userId }, select: { role: true } });
        if (!user || !SKIP_BREAK_ROLES.includes(user.role)) throw new ForbiddenException('Perintah tanpa istirahat hanya oleh Kepala Cabang atau Supervisor');
      }
      byName = who.fullName;
    }
    if (dto.action === 'order') return this.skips.order(device.outletId, dto.employeeId!, dto.hours!, byName);
    if (dto.action === 'cancel') return this.skips.cancel(device.outletId, dto.employeeId!);
    return this.skips.pay(device.outletId, dto.employeeId!, byName);
  }

  /** Kru aktif dari bukti wajah / PIN di tablet; galat bila tidak cocok. */
  private async proven(device: DeviceContext, proof: KioskProofDto) {
    const employee = await this.prisma.employeeProfile.findUnique({
      where: { id: proof.employeeId },
      include: { user: { select: { isActive: true } } },
    });
    if (!employee || !employee.user.isActive) throw new NotFoundException('Karyawan tidak ditemukan atau sudah nonaktif');
    if (proof.method !== KioskMethod.PIN && !proof.photoBase64) throw new BadRequestException('Foto wajah wajib disertakan');
    await this.verify(device, employee, proof.method, proof.photoBase64 ?? '', proof.pin);
    return employee;
  }

  /** Izin shalat di jam kerja: mulai, atau kembali bila masih berjalan. */
  async prayer(device: DeviceContext, dto: KioskProofDto) {
    const employee = await this.proven(device, dto);
    return this.worship.tapPrayer(employee.id, device.outletId);
  }

  /** Tukar giliran istirahat hari ini di tablet; kedua kru dipastikan wajah atau PIN-nya. */
  async breakSwap(device: DeviceContext, dto: KioskBreakSwapDto) {
    const requester = await this.proven(device, dto.requester);
    let target;
    try {
      target = await this.proven(device, dto.target);
    } catch (e) {
      // Sebutkan bahwa yang gagal adalah rekan, bukan yang mengajak
      if (e instanceof ForbiddenException || e instanceof BadRequestException) {
        throw new ForbiddenException(`Rekan: ${(e as Error).message}`);
      }
      throw e;
    }
    return this.swaps.swapAtTablet(device.outletId, requester.id, target.id);
  }

  /** Pastikan yang di depan tablet memang karyawan ini: PIN benar, atau wajah cocok dengan wajah terdaftar. */
  private async verify(device: DeviceContext, employee: { id: string; attendancePinHash: string | null }, method: KioskMethod, photoBase64: string, pin?: string) {
    if (method === KioskMethod.PIN) {
      const res = await this.events.checkPin(device.deviceId, employee.attendancePinHash, pin);
      if (res === 'budget') throw new HttpException('Terlalu banyak PIN salah, coba lagi nanti', HttpStatus.TOO_MANY_REQUESTS);
      if (res === 'wrong') throw new ForbiddenException('PIN salah');
      return;
    }
    const photo = decodePhoto(photoBase64, 'Foto');
    const check = await this.faceEnrollment.scoreAgainst(employee.id, photo.buffer);
    if (!check.enrolled) throw new BadRequestException('Wajah belum terdaftar, gunakan PIN');
    if (check.reason) throw new ForbiddenException('Wajah tidak cocok, gunakan PIN');
  }

  /** Rekap pribadi: potongan dan denda kehadiran periode gaji berjalan (perkiraan sampai hari ini). */
  async recap(device: DeviceContext, dto: KioskRecapDto) {
    const employee = await this.prisma.employeeProfile.findUnique({
      where: { id: dto.employeeId },
      include: { user: { select: { isActive: true } } },
    });
    if (!employee || !employee.user.isActive) throw new NotFoundException('Karyawan tidak ditemukan atau sudah nonaktif');
    await this.verify(device, employee, dto.method, dto.photoBase64, dto.pin);
    return this.payroll.attendanceFinesFor(employee.id);
  }

  /**
   * Kru mendaftarkan wajahnya sendiri di tablet cabangnya: PIN absen sendiri sebagai bukti, hanya bila
   * belum punya wajah terdaftar. Kepala Cabang diberi tahu. Daftar ulang tetap lewat Kepala Cabang/HR.
   */
  async enrollFace(device: DeviceContext, dto: KioskFaceEnrollDto) {
    const employee = await this.prisma.employeeProfile.findUnique({
      where: { id: dto.employeeId },
      include: { user: { select: { isActive: true, role: true } } },
    });
    if (!employee || !employee.user.isActive || ADMIN_ROLES.includes(employee.user.role)) {
      throw new NotFoundException('Karyawan tidak ditemukan atau sudah nonaktif');
    }
    if (employee.outletId !== device.outletId) {
      throw new ForbiddenException('Daftar wajah di tablet cabang Anda sendiri');
    }
    if (!employee.attendancePinHash) {
      throw new BadRequestException('PIN absen Anda belum diatur. Minta HR mengatur PIN di Data Karyawan.');
    }
    const pin = await this.events.checkPin(device.deviceId, employee.attendancePinHash, dto.pin);
    if (pin === 'budget') throw new HttpException('Terlalu banyak PIN salah, coba lagi nanti', HttpStatus.TOO_MANY_REQUESTS);
    if (pin === 'wrong') throw new ForbiddenException('PIN salah');
    await this.faceEnrollment.enrollSelf(employee.id, employee.userId, dto.photosBase64);
    this.notifications.fire(async () => {
      const managers = await this.notifications.storeManagers(device.outletId);
      await this.notifications.notify(managers, `🙂 ${employee.fullName} mendaftarkan wajahnya di tablet cabang. Bila bukan dia, hapus wajahnya lewat menu kelola wajah dan hubungi HR.`);
    });
    return { enrolled: true };
  }

  /** Kru tamu (cabang lain) juga boleh: absen PIN di tablet mana pun diperiksa dengan cara yang sama. */
  async pinCheck(device: DeviceContext, dto: KioskPinCheckDto) {
    const employee = await this.prisma.employeeProfile.findUnique({
      where: { id: dto.employeeId },
      select: { attendancePinHash: true, user: { select: { isActive: true } } },
    });
    if (!employee || !employee.user.isActive) throw new NotFoundException('Karyawan tidak ditemukan atau sudah nonaktif');
    if (!employee.attendancePinHash) {
      throw new BadRequestException('PIN absen belum diatur. Minta HR mengatur PIN, atau atur di aplikasi kru menu Akun.');
    }
    const pin = await this.events.checkPin(device.deviceId, employee.attendancePinHash, dto.pin);
    if (pin === 'budget') throw new HttpException('Terlalu banyak PIN salah, coba lagi nanti', HttpStatus.TOO_MANY_REQUESTS);
    if (pin === 'wrong') throw new ForbiddenException('PIN salah');
    return { ok: true };
  }

  async create(device: DeviceContext, dto: KioskRequestDto) {
    const employee = await this.prisma.employeeProfile.findUnique({
      where: { id: dto.employeeId },
      include: { user: { select: { isActive: true } } },
    });
    if (!employee || !employee.user.isActive) throw new NotFoundException('Karyawan tidak ditemukan atau sudah nonaktif');

    await this.verify(device, employee, dto.method, dto.photoBase64, dto.pin);

    const request = await this.requests.createForProfile(employee, {
      type: dto.type,
      startDate: dto.startDate,
      endDate: dto.endDate,
      reason: dto.reason,
      sickType: dto.sickType,
    });
    return { id: request.id, type: request.type, status: request.status, startDate: request.startDate, endDate: request.endDate, totalDays: request.totalDays };
  }
}
