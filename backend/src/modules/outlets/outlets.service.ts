import { PrayerScheduleService } from '../religion/prayer-schedule.service';
import { BadRequestException, Injectable, NotFoundException, ConflictException, ForbiddenException } from '@nestjs/common';
import { OutletKind, Prisma, UserRole } from '@prisma/client';
import { AuthUser, assertOutletAccess, scopedOutletId } from '../../common/utils/outlet-scope.util';
import { PrismaService } from '../../prisma/prisma.service';
import { BreakSessionDto, CreateOutletDto, SavePositionTargetsDto, UpdateOutletDto } from './outlets.dto';
import { assertBreakWindow } from '../breaks/break-roster.util';
import { AttendanceService } from '../attendance/attendance.service';

@Injectable()
export class OutletsService {
  constructor(
    private prisma: PrismaService,
    private attendance: AttendanceService,
    private prayer: PrayerScheduleService,
  ) {}

  /** Nama wilayah sholat diambil dari daftar Kemenag, bukan dari klien. */
  private async prayerCityRules(prayerCityId: string | null | undefined) {
    if (prayerCityId === undefined) return {};
    if (prayerCityId === null) return { prayerCityId: null, prayerCityName: null };
    const city = await this.prayer.resolveCity(prayerCityId);
    return { prayerCityId: city.id, prayerCityName: city.name };
  }

  async findAll(actor: AuthUser, onlyActive = true) {
    const ownOutlet = scopedOutletId(actor);
    return this.prisma.outlet.findMany({
      where: {
        ...(onlyActive && { isActive: true }),
        ...(ownOutlet && { id: ownOutlet }),
      },
      include: {
        manager: { select: { id: true, fullName: true } },
        _count: { select: { employees: { where: { user: { isActive: true } } } } },
      },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(actor: AuthUser, id: string) {
    const outlet = await this.getOrThrow(id);
    assertOutletAccess(actor, outlet.id, 'Anda hanya bisa melihat outlet Anda sendiri');
    return outlet;
  }

  /** Semua jabatan dengan jumlah ideal di cabang ini dan jumlah karyawan aktif saat ini. */
  async positionTargets(actor: AuthUser, id: string) {
    const outlet = await this.getOrThrow(id);
    assertOutletAccess(actor, outlet.id, 'Anda hanya bisa melihat outlet Anda sendiri');
    const [positions, targets, counts] = await Promise.all([
      this.prisma.position.findMany({ select: { id: true, title: true, department: { select: { name: true } } }, orderBy: { title: 'asc' } }),
      this.prisma.outletPositionTarget.findMany({ where: { outletId: id } }),
      this.prisma.employeeProfile.groupBy({ by: ['positionId'], where: { outletId: id, user: { isActive: true } }, _count: { _all: true } }),
    ]);
    const targetOf = new Map(targets.map((t) => [t.positionId, t.target]));
    const actualOf = new Map(counts.map((c) => [c.positionId, c._count._all]));
    return positions.map((p) => ({
      positionId: p.id,
      title: p.title,
      department: p.department.name,
      target: targetOf.get(p.id) ?? 0,
      actual: actualOf.get(p.id) ?? 0,
    }));
  }

  /** Simpan jumlah ideal; 0 menghapus target jabatan itu. */
  async savePositionTargets(id: string, dto: SavePositionTargetsDto) {
    await this.getOrThrow(id);
    await this.prisma.$transaction(
      dto.targets.map((t) =>
        t.target === 0
          ? this.prisma.outletPositionTarget.deleteMany({ where: { outletId: id, positionId: t.positionId } })
          : this.prisma.outletPositionTarget.upsert({
              where: { outletId_positionId: { outletId: id, positionId: t.positionId } },
              create: { outletId: id, positionId: t.positionId, target: t.target },
              update: { target: t.target },
            }),
      ),
    );
    return { saved: dto.targets.length };
  }

  private async getOrThrow(id: string) {
    const outlet = await this.prisma.outlet.findUnique({
      where: { id },
      include: {
        manager: { select: { id: true, fullName: true } },
        employees: {
          include: {
            user: { select: { id: true, username: true, role: true } },
            position: { include: { department: true } },
          },
        },
      },
    });

    if (!outlet) {
      throw new NotFoundException(`Outlet dengan ID ${id} tidak ditemukan`);
    }
    return outlet;
  }

  async create(dto: CreateOutletDto) {
    // DTO sudah menyeragamkan kode ke huruf besar, jadi cek dan simpan memakai nilai yang sama
    const existing = await this.prisma.outlet.findUnique({
      where: { code: dto.code },
    });
    if (existing) {
      throw new ConflictException(`Kode cabang ${dto.code} sudah digunakan`);
    }

    const { breakSessions: createSessions, ...createFields } = dto;
    const createData = { ...createFields, ...this.kindRules(dto.kind), ...this.sessionRules(createSessions), ...(await this.prayerCityRules(dto.prayerCityId)) };
    dto = createData as CreateOutletDto;
    this.assertHours(dto);
    assertBreakWindow({ breakLimitMins: 60, ...createData, breakSessions: createSessions });
    // Cabang baru belum punya karyawan, jadi Kepala Cabang dipilih setelah karyawannya didaftarkan
    if (dto.managerId) throw new BadRequestException('Pilih Kepala Cabang setelah karyawannya terdaftar di cabang ini');

    return this.prisma.outlet.create({
      data: { ...createData, managerId: undefined },
      include: { manager: { select: { id: true, fullName: true } }, _count: { select: { employees: { where: { user: { isActive: true } } } } } },
    });
  }

  async update(actor: AuthUser, id: string, dto: UpdateOutletDto) {
    const current = await this.getOrThrow(id);
    const { breakSessions, ...fields } = dto;
    const data = { ...fields, ...this.kindRules(dto.kind ?? current.kind), ...this.sessionRules(breakSessions), ...(await this.prayerCityRules(dto.prayerCityId)) };
    dto = data as UpdateOutletDto;
    this.assertHours({ ...current, ...dto });
    assertBreakWindow({ ...current, ...data, breakSessions: breakSessions === undefined ? current.breakSessions : breakSessions });
    if (dto.managerId) await this.assertManager(id, dto.managerId);
    // Status aktif mengikuti aturan hapus (DELETE): hanya Super Admin dan HR
    if (dto.isActive !== undefined && actor.role !== UserRole.SUPER_ADMIN && actor.role !== UserRole.HR_ADMIN) {
      throw new ForbiddenException('Hanya Super Admin atau HR yang bisa mengaktifkan atau menonaktifkan cabang');
    }
    if (dto.isActive === false) await this.assertNoActiveStaff(id);
    const updated = await this.prisma.outlet.update({
      where: { id },
      data,
      include: { manager: { select: { id: true, fullName: true } }, _count: { select: { employees: { where: { user: { isActive: true } } } } } },
    });
    // Simpan ulang jam yang sama juga menghitung ulang: memperbaiki absen hari ini yang tercatat dengan jam lama
    const hoursSaved = (['weekdayWorkStart', 'weekendWorkStart', 'holidayWorkStart'] as const).some((k) => dto[k] !== undefined);
    if (hoursSaved) await this.attendance.recomputeLatenessToday(id);
    return updated;
  }

  /** Cabang Kantor tidak memakai giliran istirahat. */
  private kindRules(kind: OutletKind | undefined) {
    return kind === OutletKind.KANTOR ? { breakRosterEnabled: false } : {};
  }

  /** Sesi manual menentukan jendela istirahat (sesi paling awal s.d. paling akhir). */
  private sessionRules(sessions: BreakSessionDto[] | null | undefined) {
    if (sessions === undefined) return {};
    if (!sessions?.length) return { breakSessions: Prisma.DbNull };
    return {
      breakSessions: sessions.map((s) => ({ start: s.start, end: s.end, capacity: s.capacity })),
      breakWindowStart: sessions.map((s) => s.start).sort()[0],
      breakWindowEnd: sessions.map((s) => s.end).sort().at(-1)!,
    };
  }

  async remove(id: string) {
    await this.getOrThrow(id);
    await this.assertNoActiveStaff(id);
    // Soft delete: riwayat absensi dan gaji tetap merujuk ke cabang ini
    return this.prisma.outlet.update({
      where: { id },
      data: { isActive: false },
    });
  }

  private async assertNoActiveStaff(id: string) {
    const activeStaff = await this.prisma.employeeProfile.count({
      where: { outletId: id, user: { isActive: true } },
    });
    if (activeStaff > 0) {
      throw new ConflictException(
        `Cabang ini masih punya ${activeStaff} karyawan aktif. Pindahkan atau nonaktifkan karyawannya lebih dulu.`,
      );
    }
  }

  /** Jam selesai lebih kecil dari jam mulai berarti lewat tengah malam (sah); yang tidak boleh: sama persis. */
  private assertHours(fields: object) {
    const o = fields as Record<string, unknown>;
    const labels = { weekday: 'weekday', weekend: 'weekend', holiday: 'libur nasional' } as const;
    for (const [key, label] of Object.entries(labels)) {
      const start = o[`${key}WorkStart`];
      const end = o[`${key}WorkEnd`];
      if (start && end && start === end) {
        throw new BadRequestException(`Jam mulai dan selesai kerja ${label} tidak boleh sama`);
      }
      const open = o[`${key}Open`];
      const close = o[`${key}Close`];
      if (!!open !== !!close) {
        throw new BadRequestException(`Isi jam buka dan jam tutup ${label} keduanya, atau kosongkan keduanya`);
      }
      if (open && open === close) {
        throw new BadRequestException(`Jam buka dan tutup ${label} tidak boleh sama`);
      }
    }
  }

  /** Kepala Cabang harus karyawan aktif cabang ini yang berperan Store Manager. */
  private async assertManager(outletId: string, managerId: string) {
    const employee = await this.prisma.employeeProfile.findUnique({
      where: { id: managerId },
      include: { user: { select: { role: true, isActive: true } } },
    });
    if (!employee || employee.outletId !== outletId) {
      throw new BadRequestException('Kepala Cabang harus karyawan dari cabang ini');
    }
    if (employee.user.role !== UserRole.STORE_MANAGER || !employee.user.isActive) {
      throw new BadRequestException(`${employee.fullName} bukan Kepala Cabang (Store Manager) yang aktif`);
    }
  }
}
