import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, SanctionType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, assertOutletAccess, scopedOutletId, type OutletFilter } from '../../common/utils/outlet-scope.util';
import { addDays, businessDateString, businessToday, parseDateParam, toDateOnly } from '../../common/utils/business-date.util';
import { manualDaysFor } from '../../common/utils/manual-attendance.util';
import { isSevereLate } from '../kiosk/kiosk.rules';

const ymd = (d: Date) => d.toISOString().slice(0, 10);
import { CreateSanctionDto } from './sanctions.dto';

const PREFIX: Record<SanctionType, string> = {
  TEGURAN_LISAN: 'TL',
  SP_1: 'SP1',
  SP_2: 'SP2',
  SP_3: 'SP3',
  SUSPENSION: 'SKORS',
};
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
// Surat peringatan berlaku paling lama 6 bulan (UU Ketenagakerjaan)
const MAX_VALID_MONTHS = 6;

const INCLUDE = {
  employee: {
    select: {
      id: true,
      fullName: true,
      nik: true,
      outlet: { select: { id: true, name: true } },
      position: { select: { title: true } },
    },
  },
  issuedBy: { select: { username: true, profile: { select: { fullName: true } } } },
} satisfies Prisma.SanctionInclude;

@Injectable()
export class SanctionsService {
  constructor(private prisma: PrismaService) {}

  list(actor: AuthUser, outletId?: OutletFilter, employeeId?: string) {
    outletId = scopedOutletId(actor, outletId);
    return this.prisma.sanction.findMany({
      where: { ...(outletId && { employee: { outletId } }), ...(employeeId && { employeeId }) },
      include: INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
  }

  async needsWarning(actor: AuthUser) {
    const outletId = scopedOutletId(actor);
    const since = toDateOnly(addDays(businessDateString(), -60));
    const rows = await this.prisma.attendance.findMany({
      where: { ...(outletId && { outletId }), date: { gte: since }, lateMinutes: { gt: 0 }, clockInTime: { not: null }, employee: { user: { isActive: true } } },
      select: {
        employeeId: true,
        outletId: true,
        date: true,
        clockInTime: true,
        lateMinutes: true,
        outlet: { select: { name: true, severeLateAfter: true } },
        employee: { select: { fullName: true } },
      },
      orderBy: { date: 'desc' },
    });
    // Hari yang sudah diganti isian manual HR tidak lagi memakai jam absennya
    const manual = await manualDaysFor(this.prisma, [...new Set(rows.map((r) => r.employeeId))], ymd(since), businessDateString());
    const replaced = (r: (typeof rows)[number]) => (manual.byEmployee.get(r.employeeId) ?? []).some((m) => m.date === ymd(r.date));
    const severe = rows.filter((r) => !replaced(r) && isSevereLate(r.clockInTime!, r.lateMinutes, ymd(r.date), r.outlet.severeLateAfter));
    if (!severe.length) return [];
    const issued = await this.prisma.sanction.findMany({
      where: { employeeId: { in: [...new Set(severe.map((r) => r.employeeId))] }, incidentDate: { gte: since } },
      select: { employeeId: true, incidentDate: true },
    });
    const done = new Set(issued.map((s) => `${s.employeeId}|${ymd(s.incidentDate)}`));
    return severe
      .filter((r) => !done.has(`${r.employeeId}|${ymd(r.date)}`))
      .map((r) => ({
        employeeId: r.employeeId,
        fullName: r.employee.fullName,
        outletId: r.outletId,
        outletName: r.outlet.name,
        date: ymd(r.date),
        clockIn: r.clockInTime!.toISOString(),
        cutoff: r.outlet.severeLateAfter,
      }));
  }

  /** Surat teguran / SP milik karyawan yang login (aplikasi HP), dengan status masih berlaku. */
  async mine(userId: string) {
    const profile = await this.prisma.employeeProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) throw new NotFoundException('Profil karyawan tidak ditemukan');
    const today = businessToday();
    const rows = await this.prisma.sanction.findMany({
      where: { employeeId: profile.id },
      select: {
        id: true,
        type: true,
        letterNumber: true,
        incidentDate: true,
        category: true,
        violationDesc: true,
        actionTaken: true,
        validUntil: true,
        createdAt: true,
      },
      orderBy: { incidentDate: 'desc' },
    });
    return rows.map((r) => ({
      ...r,
      incidentDate: r.incidentDate.toISOString().slice(0, 10),
      validUntil: r.validUntil.toISOString().slice(0, 10),
      active: r.validUntil >= today,
    }));
  }

  async create(actor: AuthUser, dto: CreateSanctionDto) {
    const employee = await this.prisma.employeeProfile.findUnique({
      where: { id: dto.employeeId },
      include: { outlet: true },
    });
    if (!employee) throw new NotFoundException('Karyawan tidak ditemukan');
    assertOutletAccess(actor, employee.outletId, 'Anda hanya bisa menerbitkan surat untuk karyawan di cabang Anda');

    const today = businessToday();
    const incidentDate = toDateOnly(parseDateParam(dto.incidentDate));
    const validUntil = toDateOnly(parseDateParam(dto.validUntil));
    if (incidentDate > today) throw new BadRequestException('Tanggal kejadian tidak boleh di masa depan');
    if (validUntil <= today) throw new BadRequestException('Masa berlaku harus setelah hari ini');
    const maxValid = new Date(today);
    maxValid.setUTCMonth(maxValid.getUTCMonth() + MAX_VALID_MONTHS);
    if (validUntil > maxValid) throw new BadRequestException(`Masa berlaku paling lama ${MAX_VALID_MONTHS} bulan`);

    // Nomor urut per tahun; bila bentrok karena dua surat dibuat bersamaan, coba nomor berikutnya
    const year = today.getUTCFullYear();
    for (let attempt = 0; attempt < 5; attempt++) {
      const count = await this.prisma.sanction.count({
        where: { createdAt: { gte: new Date(Date.UTC(year, 0, 1)) } },
      });
      const seq = String(count + 1 + attempt).padStart(3, '0');
      const letterNumber = `${PREFIX[dto.type]}/${employee.outlet.code}/${ROMAN[today.getUTCMonth()]}/${year}/${seq}`;
      try {
        return await this.prisma.sanction.create({
          data: {
            employeeId: employee.id,
            type: dto.type,
            letterNumber,
            incidentDate,
            validUntil,
            category: dto.category || null,
            violationDesc: dto.violationDesc,
            actionTaken: dto.actionTaken || null,
            witness: dto.witness || null,
            issuedById: actor.id,
          },
          include: INCLUDE,
        });
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
      }
    }
    throw new ConflictException('Gagal membuat nomor surat, coba lagi');
  }

  /** Untuk membatalkan surat yang salah terbit. */
  async remove(id: string) {
    const existing = await this.prisma.sanction.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Surat tidak ditemukan');
    await this.prisma.sanction.delete({ where: { id } });
    return { id };
  }
}
