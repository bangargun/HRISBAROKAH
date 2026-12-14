import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { LegalDocStatus, LegalDocType, TransferStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, assertOutletAccess } from '../../common/utils/outlet-scope.util';
import { businessDateString, parseDateParam, toDateOnly } from '../../common/utils/business-date.util';
import { LegalDocsService } from '../legal-docs/legal-docs.service';
import { ScheduleFillService } from '../schedules/schedule-fill.service';
import { CreateTransferDto } from './transfers.dto';

const INCLUDE = {
  fromOutlet: { select: { id: true, name: true } },
  toOutlet: { select: { id: true, name: true } },
  fromPosition: { select: { id: true, title: true } },
  toPosition: { select: { id: true, title: true } },
  legalDoc: { select: { id: true, docNumber: true, status: true } },
  createdBy: { select: { username: true, profile: { select: { fullName: true } } } },
} as const;

/**
 * Mutasi karyawan antar cabang. Saat diterapkan: cabang (dan jabatan) karyawan diganti, jadwal di
 * cabang lama mulai tanggal berlaku dihapus (kecuali yang sudah ada absennya), jabatan kepala cabang
 * lama dilepas, dan jadwal bawaan cabang baru langsung diisi.
 */
@Injectable()
export class TransfersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TransfersService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private prisma: PrismaService,
    private legalDocs: LegalDocsService,
    private scheduleFill: ScheduleFillService,
  ) {}

  onModuleInit() {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), 60 * 60_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Terapkan mutasi terjadwal yang tanggal berlakunya sudah tiba. */
  async tick() {
    try {
      const due = await this.prisma.employeeTransfer.findMany({
        where: { status: TransferStatus.PENDING, effectiveDate: { lte: toDateOnly(businessDateString()) } },
        select: { id: true },
      });
      for (const t of due) await this.apply(t.id);
    } catch (err) {
      this.logger.warn(`Mutasi terjadwal gagal diterapkan: ${(err as Error).message}`);
    }
  }

  async list(actor: AuthUser, employeeId: string) {
    const employee = await this.prisma.employeeProfile.findUnique({ where: { id: employeeId }, select: { outletId: true } });
    if (!employee) throw new NotFoundException('Karyawan tidak ditemukan');
    assertOutletAccess(actor, employee.outletId, 'Anda tidak punya izin untuk cabang karyawan ini');
    return this.prisma.employeeTransfer.findMany({ where: { employeeId }, include: INCLUDE, orderBy: { createdAt: 'desc' } });
  }

  async create(actor: AuthUser, employeeId: string, dto: CreateTransferDto) {
    const employee = await this.prisma.employeeProfile.findUnique({ where: { id: employeeId }, include: { user: true } });
    if (!employee || !employee.user.isActive) throw new NotFoundException('Karyawan tidak ditemukan atau sudah nonaktif');
    assertOutletAccess(actor, employee.outletId, 'Anda tidak punya izin untuk cabang karyawan ini');
    if (employee.user.role !== UserRole.EMPLOYEE && actor.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Hanya Super Admin yang boleh memutasi akun admin');
    }
    const effective = parseDateParam(dto.effectiveDate);
    if (effective < businessDateString()) throw new BadRequestException('Tanggal berlaku tidak boleh sebelum hari ini');
    const outlet = await this.prisma.outlet.findUnique({ where: { id: dto.toOutletId } });
    if (!outlet?.isActive) throw new BadRequestException('Cabang tujuan tidak ditemukan atau nonaktif');
    if (outlet.id === employee.outletId) throw new BadRequestException('Cabang tujuan sama dengan cabang sekarang');
    const toPositionId = dto.toPositionId ?? employee.positionId;
    if (!(await this.prisma.position.findUnique({ where: { id: toPositionId } }))) throw new BadRequestException('Jabatan tidak ditemukan');
    const pending = await this.prisma.employeeTransfer.findFirst({ where: { employeeId, status: TransferStatus.PENDING } });
    if (pending) throw new ConflictException('Karyawan ini masih punya mutasi yang menunggu; batalkan dulu bila ingin mengganti');

    const doc = dto.createDoc
      ? await this.legalDocs.create(actor, {
          docType: LegalDocType.SK_MUTASI,
          employeeId,
          targetOutletId: outlet.id,
          targetPositionId: toPositionId === employee.positionId ? undefined : toPositionId,
          title: 'Mutasi Cabang',
          effectiveDate: effective,
          signatoryName: dto.signatoryName!,
          signatoryRole: dto.signatoryRole!,
          considerations: [dto.reason],
          contentBody:
            'Keputusan ini berlaku sejak tanggal yang ditetapkan. Apabila di kemudian hari terdapat kekeliruan, akan diadakan perbaikan sebagaimana mestinya.',
        })
      : null;

    const transfer = await this.prisma.employeeTransfer.create({
      data: {
        employeeId,
        fromOutletId: employee.outletId,
        toOutletId: outlet.id,
        fromPositionId: employee.positionId,
        toPositionId,
        effectiveDate: toDateOnly(effective),
        reason: dto.reason,
        legalDocId: doc?.id,
        createdById: actor.id,
      },
    });
    if (effective <= businessDateString()) await this.apply(transfer.id);
    return this.prisma.employeeTransfer.findUnique({ where: { id: transfer.id }, include: INCLUDE });
  }

  async cancel(actor: AuthUser, id: string) {
    const t = await this.prisma.employeeTransfer.findUnique({ where: { id }, include: { employee: { select: { outletId: true } } } });
    if (!t) throw new NotFoundException('Mutasi tidak ditemukan');
    assertOutletAccess(actor, t.employee.outletId, 'Anda tidak punya izin untuk cabang karyawan ini');
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.employeeTransfer.updateMany({
        where: { id, status: TransferStatus.PENDING },
        data: { status: TransferStatus.CANCELLED, cancelledAt: now },
      });
      if (count === 0) throw new BadRequestException('Mutasi ini sudah diterapkan atau dibatalkan');
      if (t.legalDocId) {
        await tx.legalDocument.updateMany({
          where: { id: t.legalDocId, status: LegalDocStatus.ISSUED, appliedAt: null },
          data: { status: LegalDocStatus.CANCELLED, cancelReason: 'Mutasi dibatalkan', cancelledById: actor.id, cancelledAt: now },
        });
      }
    });
    return this.prisma.employeeTransfer.findUnique({ where: { id }, include: INCLUDE });
  }

  /** Terapkan satu mutasi. Aman dipanggil berulang: hanya mutasi PENDING yang diproses. */
  async apply(id: string) {
    const t = await this.prisma.employeeTransfer.findUnique({ where: { id }, include: { employee: { include: { user: true } } } });
    if (!t || t.status !== TransferStatus.PENDING) return;
    const now = new Date();
    if (!t.employee.user.isActive) {
      await this.prisma.employeeTransfer.updateMany({ where: { id, status: TransferStatus.PENDING }, data: { status: TransferStatus.CANCELLED, cancelledAt: now } });
      return;
    }
    const toOutlet = await this.prisma.outlet.findUnique({ where: { id: t.toOutletId } });
    if (!toOutlet?.isActive) {
      this.logger.warn(`Mutasi ${id} tertahan: cabang tujuan nonaktif`);
      return;
    }
    // Cabang asal = cabang saat diterapkan (bisa sudah diubah lewat Ubah data sejak mutasi dicatat)
    const fromOutletId = t.employee.outletId;
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.employeeTransfer.updateMany({
        where: { id, status: TransferStatus.PENDING },
        data: { status: TransferStatus.DONE, appliedAt: now, fromOutletId, fromPositionId: t.employee.positionId },
      });
      if (count === 0) return;
      if (fromOutletId !== t.toOutletId) {
        await tx.outlet.updateMany({ where: { managerId: t.employeeId }, data: { managerId: null } });
        await tx.shiftSchedule.deleteMany({
          where: {
            employeeId: t.employeeId,
            date: { gte: t.effectiveDate },
            OR: [{ outletId: fromOutletId }, { outletId: null }],
            attendances: { none: {} },
          },
        });
      }
      await tx.employeeProfile.update({ where: { id: t.employeeId }, data: { outletId: t.toOutletId, positionId: t.toPositionId } });
      if (t.legalDocId) {
        await tx.legalDocument.updateMany({
          where: { id: t.legalDocId, status: LegalDocStatus.ISSUED, appliedAt: null },
          data: { appliedAt: now, appliedById: t.createdById },
        });
      }
    });
    await this.scheduleFill.fill(t.toOutletId);
  }
}
