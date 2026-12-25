import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PayrollService } from '../payroll/payroll.service';
import { CreateKasbonDto, CreateGeneralRequestDto, AddLeaveDto, ApprovalActionDto } from './requests.dto';
import { EmployeeRequest, ManualDayKind, OutletKind, PayrollStatus, Prisma, RequestStatus, RequestType } from '@prisma/client';
import { AuthUser, assertNotOwn, assertOutletAccess, scopedOutletId, type OutletFilter } from '../../common/utils/outlet-scope.util';
import {
  addDays,
  businessDateString,
  businessDateTime,
  daysBetween,
  parseDateParam,
  toDateOnly,
} from '../../common/utils/business-date.util';
import { worksRestoDays } from '../../common/utils/office-days.util';
import { activeManualDays, attendanceAutoStart } from '../../common/utils/manual-attendance.util';

const MAX_REQUEST_DAYS = 366;

/** Jenis pengajuan yang berarti kru tidak bekerja di tanggal itu (juga yang boleh diajukan dari tablet). */
export const LEAVE_TYPES: RequestType[] = [RequestType.CUTI_TAHUNAN, RequestType.CUTI_KHUSUS, RequestType.IZIN, RequestType.SAKIT, RequestType.OFF];
/** Off paling lambat diajukan H-3 (SOP Juknis Libur); lebih mendadak ditolak dan bila tidak masuk dihitung mangkir. */
export const OFF_MIN_NOTICE_DAYS = 3;

@Injectable()
export class RequestsService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private payroll: PayrollService,
  ) {}

  async kasbonLimit(userId: string) {
    const profile = await this.prisma.employeeProfile.findUnique({ where: { userId }, select: { joinDate: true, outletId: true } });
    if (!profile) throw new NotFoundException('Profil karyawan tidak ditemukan');
    return this.payroll.kasbonLimit(profile.joinDate, profile.outletId);
  }

  async createKasbon(userId: string, dto: CreateKasbonDto) {
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId },
      include: {
        kasbonLoans: {
          where: {
            isFullyPaid: false,
            request: { status: { notIn: [RequestStatus.REJECTED, RequestStatus.CANCELLED] } },
          },
        },
      },
    });

    if (!profile) throw new NotFoundException('Profil karyawan tidak ditemukan');

    // Cek apakah masih memiliki tanggungan kasbon aktif yang belum lunas
    if (profile.kasbonLoans.length > 0) {
      throw new BadRequestException('Anda masih memiliki pinjaman kasbon yang belum lunas');
    }

    const today = businessDateString();
    // Aturan cabang: masa kerja minimal dan jendela tanggal pengajuan sekitar gajian
    const limit = await this.payroll.kasbonLimit(profile.joinDate, profile.outletId);
    if (today < limit.eligibleFrom) {
      throw new BadRequestException(`Kasbon bisa diajukan setelah masa kerja cukup, mulai ${this.tgl(limit.eligibleFrom)}`);
    }
    if (today < limit.window.open || limit.window.open > limit.window.close) {
      throw new BadRequestException(`Pengajuan kasbon dibuka ${this.tgl(limit.window.open)} s.d. ${this.tgl(limit.window.close)}`);
    }
    const latest = businessDateString(new Date(Date.now() + 60 * 86_400_000));
    if (dto.neededDate < today || dto.neededDate > latest) {
      throw new BadRequestException('Tanggal kebutuhan antara hari ini dan 60 hari ke depan');
    }
    const neededDate = toDateOnly(parseDateParam(dto.neededDate));

    // Di atas batas persen gaji pokok: langsung tercatat ditolak dengan keterangan, tidak masuk antrean
    const overLimit = dto.amount > limit.maxAmount;
    const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;

    // Tenor selalu 1 bulan: dipotong sekaligus di gaji berikutnya
    const created = await this.prisma.$transaction(async (tx) => {
      const request = await tx.employeeRequest.create({
        data: {
          employeeId: profile.id,
          type: RequestType.KASBON,
          status: overLimit ? RequestStatus.REJECTED : RequestStatus.PENDING_STORE_MANAGER,
          reason: dto.reason,
          ...(overLimit && {
            hrNotes: `Ditolak otomatis: melebihi ${limit.percent}% gaji pokok (maksimal ${rupiah(limit.maxAmount)})`,
          }),
        },
      });

      const kasbon = await tx.kasbonLoan.create({
        data: {
          requestId: request.id,
          employeeId: profile.id,
          amount: dto.amount,
          tenorMonths: 1,
          monthlyDeduction: dto.amount,
          neededDate,
          remainingAmount: dto.amount,
          isFullyPaid: false,
        },
      });

      return { request, kasbon };
    });
    if (!overLimit) this.notifications.fire(() => this.notifications.requestCreated(created.request.id));
    return created;
  }

  async createGeneralRequest(userId: string, dto: CreateGeneralRequestDto) {
    const profile = await this.prisma.employeeProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Profil karyawan tidak ditemukan');
    return this.createForProfile(profile, dto);
  }

  /** Buat pengajuan untuk karyawan tertentu; dipakai aplikasi HP dan tablet cabang. */
  async createForProfile(profile: { id: string; leaveBalance: number }, dto: CreateGeneralRequestDto) {
    const { startDate, endDate, totalDays } = this.requestDates(dto);

    const office = await this.prisma.employeeProfile.findUnique({
      where: { id: profile.id },
      select: { user: { select: { role: true } }, outlet: { select: { kind: true, managerId: true } } },
    });
    const isOffice = office?.outlet.kind === OutletKind.KANTOR;
    if (isOffice && dto.type === RequestType.OFF && !worksRestoDays(office.user.role)) {
      throw new BadRequestException('Staf kantor libur otomatis setiap Minggu dan tanggal merah keagamaan; tidak perlu mengajukan off.');
    }

    if (dto.type === RequestType.OFF) {
      const earliest = addDays(businessDateString(), OFF_MIN_NOTICE_DAYS);
      if (parseDateParam(dto.startDate.slice(0, 10)) < earliest) {
        throw new BadRequestException(
          `Pengajuan off paling lambat H-${OFF_MIN_NOTICE_DAYS} (tanggal ${earliest} atau sesudahnya). Bila tetap tidak masuk, dihitung mangkir.`,
        );
      }
    }

    if (dto.type === RequestType.SAKIT && !dto.sickType) {
      throw new BadRequestException('Pilih jenis sakit: rawat inap atau rawat jalan');
    }

    // Jika cuti tahunan, validasi sisa kuota cuti
    if (dto.type === RequestType.CUTI_TAHUNAN) {
      if (profile.leaveBalance < totalDays) {
        throw new BadRequestException(
          `Sisa kuota cuti Anda (${profile.leaveBalance} hari) tidak mencukupi untuk pengajuan ${totalDays} hari`,
        );
      }
    }

    const request = await this.prisma.employeeRequest.create({
      data: {
        employeeId: profile.id,
        type: dto.type,
        // Kantor tanpa kepala kantor: langsung ke HR
        status: isOffice && !office?.outlet.managerId ? RequestStatus.PENDING_HR : RequestStatus.PENDING_STORE_MANAGER,
        startDate,
        endDate,
        totalDays,
        reason: dto.reason,
        attachmentUrl: dto.attachmentUrl,
        targetEmployeeId: dto.targetEmployeeId,
        sickType: dto.type === RequestType.SAKIT ? dto.sickType : null,
      },
    });
    this.notifications.fire(() => this.notifications.requestCreated(request.id));
    return request;
  }

  async getMyRequests(userId: string) {
    const profile = await this.prisma.employeeProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Profil karyawan tidak ditemukan');

    return this.prisma.employeeRequest.findMany({
      where: { employeeId: profile.id },
      include: { kasbonLoan: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getAdminRequests(
    actor: AuthUser,
    outletId?: OutletFilter,
    status?: RequestStatus,
    type?: RequestType,
  ) {
    outletId = scopedOutletId(actor, outletId);

    return this.prisma.employeeRequest.findMany({
      where: {
        ...(status && { status }),
        ...(type && { type }),
        ...(outletId && { employee: { outletId } }),
      },
      include: {
        employee: {
          include: {
            outlet: true,
            position: true,
          },
        },
        kasbonLoan: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async approveOrRejectByStoreManager(requestId: string, reviewer: AuthUser, dto: ApprovalActionDto) {
    const request = await this.prisma.employeeRequest.findUnique({
      where: { id: requestId },
      include: { employee: true },
    });

    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan');
    assertNotOwn(reviewer, request.employee.userId, 'Anda tidak bisa memproses pengajuan Anda sendiri');
    assertOutletAccess(reviewer, request.employee.outletId, 'Anda hanya bisa memproses pengajuan karyawan di outlet Anda');
    this.requireRejectNote(dto);

    // Disetujui Store Manager -> lanjut ke HR/Finance
    const updated = await this.transition(this.prisma, requestId, RequestStatus.PENDING_STORE_MANAGER, {
      status: dto.action === 'REJECT' ? RequestStatus.REJECTED : RequestStatus.PENDING_HR,
      managerNotes: dto.notes,
      approvedBySmId: reviewer.id,
      approvedAtSm: new Date(),
    });
    this.notifications.fire(() => this.notifications.requestReviewed(requestId));
    return updated;
  }

  async approveOrRejectByHr(requestId: string, reviewer: AuthUser, dto: ApprovalActionDto) {
    const hrUserId = reviewer.id;
    const request = await this.prisma.employeeRequest.findUnique({
      where: { id: requestId },
      include: { employee: true },
    });

    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan');
    assertNotOwn(reviewer, request.employee.userId, 'Anda tidak bisa memproses pengajuan Anda sendiri');
    this.requireRejectNote(dto);

    const review = {
      hrNotes: dto.notes,
      approvedByHrId: hrUserId,
      approvedAtHr: new Date(),
    };

    if (dto.action === 'REJECT') {
      const rejected = await this.transition(this.prisma, requestId, RequestStatus.PENDING_HR, {
        status: RequestStatus.REJECTED,
        ...review,
      });
      this.notifications.fire(() => this.notifications.requestReviewed(requestId));
      return rejected;
    }

    const approved = await this.prisma.$transaction(async (tx) => {
      // Status dikunci lebih dulu agar persetujuan ganda tidak memotong cuti dua kali
      const updated = await this.transition(tx, requestId, RequestStatus.PENDING_HR, {
        status: RequestStatus.APPROVED,
        ...review,
      });

      await this.applyLeave(tx, request);
      return updated;
    });
    this.notifications.fire(() => this.notifications.requestReviewed(requestId));
    return approved;
  }

  /** Akibat libur yang disetujui: jadwal hari itu dikosongkan dan kuota cuti tahunan dipotong. */
  private async applyLeave(tx: Prisma.TransactionClient, request: Pick<EmployeeRequest, 'type' | 'employeeId' | 'startDate' | 'endDate' | 'totalDays'>) {
    // Cuti, izin dan sakit yang disetujui menjadikan hari itu libur di jadwal (tidak dihitung bolos);
    // hari yang sudah ada absennya tidak diubah
    if (LEAVE_TYPES.includes(request.type) && request.startDate && request.endDate) {
      const first = toDateOnly(businessDateString(request.startDate));
      const last = toDateOnly(businessDateString(request.endDate));
      await tx.shiftSchedule.deleteMany({
        where: { employeeId: request.employeeId, date: { gte: first, lte: last }, attendances: { none: {} } },
      });
    }

    if (request.type === RequestType.CUTI_TAHUNAN && request.totalDays) {
      const deducted = await tx.employeeProfile.updateMany({
        where: { id: request.employeeId, leaveBalance: { gte: request.totalDays } },
        data: { leaveBalance: { decrement: request.totalDays } },
      });
      if (deducted.count === 0) {
        throw new BadRequestException('Sisa kuota cuti karyawan sudah tidak mencukupi');
      }
    }
  }

  /** Admin mencatat libur yang sudah disepakati: langsung disetujui, boleh tanggal lewat dan tanpa batas H-3. */
  async addLeave(actor: AuthUser, dto: AddLeaveDto) {
    if (!LEAVE_TYPES.includes(dto.type)) throw new BadRequestException('Pilih jenis libur');
    if (dto.type === RequestType.SAKIT && !dto.sickType) throw new BadRequestException('Pilih jenis sakit');
    const employee = await this.prisma.employeeProfile.findUnique({
      where: { id: dto.employeeId },
      select: { id: true, userId: true, outletId: true, joinDate: true, user: { select: { role: true } }, outlet: { select: { kind: true } } },
    });
    if (!employee) throw new NotFoundException('Karyawan tidak ditemukan');
    assertNotOwn(actor, employee.userId, 'Anda tidak bisa menambah libur untuk diri sendiri');
    assertOutletAccess(actor, employee.outletId, 'Anda tidak punya izin untuk cabang ini');
    if (employee.outlet.kind === OutletKind.KANTOR && dto.type === RequestType.OFF && !worksRestoDays(employee.user.role)) {
      throw new BadRequestException('Staf kantor libur otomatis setiap Minggu dan tanggal merah keagamaan.');
    }

    const { startDate, endDate, totalDays } = this.requestDates(dto);
    const first = businessDateString(startDate);
    const last = businessDateString(endDate);
    if (first < businessDateString(employee.joinDate)) throw new BadRequestException('Tanggal libur sebelum karyawan bergabung');
    const autoStart = await attendanceAutoStart(this.prisma);
    if (dto.type === RequestType.OFF && autoStart && first < autoStart) {
      throw new BadRequestException(`Off sebelum ${this.tgl(autoStart)} diisi lewat menu Kehadiran`);
    }
    await this.assertPayrollOpen(employee.id, first, last);

    const date = { gte: toDateOnly(first), lte: toDateOnly(last) };
    const [clash, present, manual] = await Promise.all([
      this.prisma.employeeRequest.findFirst({
        where: {
          employeeId: employee.id,
          type: { in: LEAVE_TYPES },
          status: { in: [RequestStatus.PENDING_STORE_MANAGER, RequestStatus.PENDING_HR, RequestStatus.APPROVED] },
          startDate: { lte: businessDateTime(last, '23:59') },
          OR: [{ endDate: { gte: startDate } }, { endDate: null, startDate: { gte: startDate } }],
        },
      }),
      this.prisma.attendance.findFirst({ where: { employeeId: employee.id, date, clockInTime: { not: null } }, orderBy: { date: 'asc' } }),
      this.prisma.manualAttendanceDay.findFirst({
        where: { employeeId: employee.id, date, kind: { in: [ManualDayKind.HADIR, ManualDayKind.TELAT] }, ...activeManualDays(autoStart) },
        orderBy: { date: 'asc' },
      }),
    ]);
    if (clash) {
      const state = clash.status === RequestStatus.APPROVED ? 'sudah disetujui' : 'masih menunggu persetujuan';
      throw new ConflictException(`Sudah ada pengajuan libur mulai ${this.tgl(businessDateString(clash.startDate!))} yang ${state}`);
    }
    const worked = present ?? manual;
    if (worked) throw new BadRequestException(`Karyawan tercatat hadir tanggal ${this.tgl(worked.date.toISOString().slice(0, 10))}`);

    const created = await this.prisma.$transaction(async (tx) => {
      const request = await tx.employeeRequest.create({
        data: {
          employeeId: employee.id,
          type: dto.type,
          status: RequestStatus.APPROVED,
          startDate,
          endDate,
          totalDays,
          reason: dto.reason,
          sickType: dto.type === RequestType.SAKIT ? dto.sickType : null,
          hrNotes: `Ditambahkan oleh ${actor.username}`,
          approvedByHrId: actor.id,
          approvedAtHr: new Date(),
        },
      });
      await this.applyLeave(tx, request);
      return request;
    });
    this.notifications.fire(() => this.notifications.requestReviewed(created.id));
    return created;
  }

  /** Membatalkan libur yang sudah disetujui: kuota cuti kembali dan karyawan dijadwalkan masuk lagi. */
  async cancelLeave(requestId: string, actor: AuthUser) {
    const request = await this.prisma.employeeRequest.findUnique({
      where: { id: requestId },
      include: { employee: { select: { userId: true, outletId: true, outlet: { select: { kind: true } } } } },
    });
    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan');
    if (!LEAVE_TYPES.includes(request.type) || !request.startDate) throw new BadRequestException('Hanya pengajuan libur yang bisa dibatalkan');
    assertNotOwn(actor, request.employee.userId, 'Anda tidak bisa memproses pengajuan Anda sendiri');
    assertOutletAccess(actor, request.employee.outletId, 'Anda tidak punya izin untuk cabang ini');
    const first = businessDateString(request.startDate);
    const last = businessDateString(request.endDate ?? request.startDate);
    await this.assertPayrollOpen(request.employeeId, first, last);

    const cancelled = await this.prisma.$transaction(async (tx) => {
      const updated = await this.transition(tx, requestId, RequestStatus.APPROVED, {
        status: RequestStatus.CANCELLED,
        hrNotes: [request.hrNotes, `Dibatalkan oleh ${actor.username}`].filter(Boolean).join('. '),
      });
      if (request.type === RequestType.CUTI_TAHUNAN && request.totalDays) {
        await tx.employeeProfile.update({ where: { id: request.employeeId }, data: { leaveBalance: { increment: request.totalDays } } });
      }
      // Besok dan seterusnya diisi jadwal otomatis; hari ini dan yang lewat dikembalikan di sini
      if (request.employee.outlet.kind === OutletKind.RESTO) {
        const today = businessDateString();
        const autoStart = await attendanceAutoStart(this.prisma);
        const data: { employeeId: string; date: Date }[] = [];
        for (let d = autoStart && autoStart > first ? autoStart : first; d <= last && d <= today; d = addDays(d, 1)) {
          data.push({ employeeId: request.employeeId, date: toDateOnly(d) });
        }
        if (data.length) await tx.shiftSchedule.createMany({ data, skipDuplicates: true });
      }
      return updated;
    });
    this.notifications.fire(() => this.notifications.requestReviewed(requestId));
    return cancelled;
  }

  /** Gaji yang sudah final tidak boleh berubah karena libur ditambah atau dibatalkan. */
  private async assertPayrollOpen(employeeId: string, first: string, last: string) {
    const final = await this.prisma.payroll.findFirst({
      where: { employeeId, status: PayrollStatus.FINALIZED, periodStart: { lte: toDateOnly(last) }, periodEnd: { gte: toDateOnly(first) } },
      select: { id: true },
    });
    if (final) throw new BadRequestException('Gaji periode tanggal itu sudah final, jadi liburnya tidak bisa diubah');
  }

  private tgl(ymd: string) {
    return new Date(`${ymd}T00:00:00Z`).toLocaleDateString('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
  }

  private requestDates(dto: CreateGeneralRequestDto) {
    // Tanggal kalender di zona bisnis; jam dari perangkat diabaikan
    const startYmd = parseDateParam(dto.startDate.slice(0, 10));
    const endYmd = dto.endDate ? parseDateParam(dto.endDate.slice(0, 10)) : startYmd;
    const totalDays = daysBetween(startYmd, endYmd) + 1;
    if (totalDays < 1) {
      throw new BadRequestException('Tanggal selesai tidak boleh sebelum tanggal mulai');
    }
    if (totalDays > MAX_REQUEST_DAYS) {
      throw new BadRequestException(`Satu pengajuan maksimal ${MAX_REQUEST_DAYS} hari`);
    }
    return { startDate: businessDateTime(startYmd, '00:00'), endDate: businessDateTime(endYmd, '00:00'), totalDays };
  }

  async disburseKasbon(requestId: string) {
    const request = await this.prisma.employeeRequest.findUnique({
      where: { id: requestId },
      include: { kasbonLoan: true },
    });

    if (!request || !request.kasbonLoan) {
      throw new NotFoundException('Data pengajuan kasbon tidak ditemukan');
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, requestId, RequestStatus.APPROVED, { status: RequestStatus.DISBURSED });
      await tx.kasbonLoan.update({
        where: { id: request.kasbonLoan!.id },
        data: { disbursedAt: now },
      });
    });

    this.notifications.fire(() => this.notifications.requestReviewed(requestId));
    return { message: 'Dana kasbon berhasil dicairkan', disbursedAt: now };
  }

  private requireRejectNote(dto: ApprovalActionDto) {
    if (dto.action === 'REJECT' && !dto.notes?.trim()) {
      throw new BadRequestException('Alasan penolakan wajib diisi');
    }
  }

  /**
   * Mengubah status hanya jika masih di tahap yang diharapkan,
   * sehingga dua admin yang menekan tombol bersamaan tidak saling menimpa.
   */
  private async transition(
    db: Prisma.TransactionClient,
    requestId: string,
    from: RequestStatus,
    data: Prisma.EmployeeRequestUpdateManyMutationInput,
  ) {
    const result = await db.employeeRequest.updateMany({
      where: { id: requestId, status: from },
      data,
    });
    if (result.count === 0) {
      throw new ConflictException('Pengajuan ini sudah diproses atau statusnya berubah. Muat ulang data.');
    }
    return db.employeeRequest.findUniqueOrThrow({ where: { id: requestId } });
  }
}
