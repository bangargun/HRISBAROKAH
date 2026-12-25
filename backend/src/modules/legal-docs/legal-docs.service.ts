import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EmploymentStatus, LegalDocCategory, LegalDocStatus, LegalDocType, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, allowedOutlets, scopedOutletId } from '../../common/utils/outlet-scope.util';
import { businessDateString, parseDateParam, toDateOnly } from '../../common/utils/business-date.util';
import { addMonths } from '../payroll/payroll.calculator';
import { CancelLegalDocDto, CreateLegalDocDto } from './legal-docs.dto';

/** Kategori dan kode nomor per jenis surat. */
const TYPE_INFO: Record<LegalDocType, { category: LegalDocCategory; code: string }> = {
  SK_PENGANGKATAN: { category: LegalDocCategory.SK, code: 'SK-ANGKAT' },
  SK_PROMOSI: { category: LegalDocCategory.SK, code: 'SK-PROMO' },
  SK_MUTASI: { category: LegalDocCategory.SK, code: 'SK-MUT' },
  SK_PENYESUAIAN_GAJI: { category: LegalDocCategory.SK, code: 'SK-GAJI' },
  PKWT_KRU: { category: LegalDocCategory.PKWT, code: 'PKWT' },
  PKWTT_TETAP: { category: LegalDocCategory.PKWT, code: 'PKWTT' },
  SE_LIBUR_OPERASIONAL: { category: LegalDocCategory.EDARAN, code: 'SE' },
  SE_KUOTA_LIBUR: { category: LegalDocCategory.EDARAN, code: 'SE' },
  SE_CUTI_TAHUNAN: { category: LegalDocCategory.EDARAN, code: 'SE' },
  SE_CUSTOM: { category: LegalDocCategory.EDARAN, code: 'SE' },
};

/** Jenis surat yang bisa diterapkan ke data karyawan. */
export const APPLICABLE: LegalDocType[] = [
  LegalDocType.SK_MUTASI,
  LegalDocType.SK_PROMOSI,
  LegalDocType.SK_PENGANGKATAN,
  LegalDocType.PKWTT_TETAP,
  LegalDocType.PKWT_KRU,
];

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

const INCLUDE = {
  targetPosition: { select: { id: true, title: true } },
  targetOutlet: { select: { id: true, name: true } },
  createdBy: { select: { username: true, profile: { select: { fullName: true } } } },
  cancelledBy: { select: { username: true, profile: { select: { fullName: true } } } },
  appliedBy: { select: { username: true, profile: { select: { fullName: true } } } },
} satisfies Prisma.LegalDocumentInclude;

/** Data para pihak yang wajib ada di kontrak (Pasal 77 UU 27/2026), disalin saat terbit. */
function contractParty(e: Prisma.EmployeeProfileGetPayload<{ include: { outlet: true } }>) {
  const missing = [
    !e.birthDate && 'tanggal lahir',
    !e.gender && 'jenis kelamin',
    !e.address?.trim() && 'alamat KTP',
  ].filter(Boolean);
  if (missing.length) throw new BadRequestException(`Data karyawan belum lengkap: ${missing.join(', ')}. Lengkapi di Data Karyawan dulu`);
  return {
    birthPlace: e.birthPlace,
    birthDate: e.birthDate!.toISOString().slice(0, 10),
    gender: e.gender,
    address: e.address,
    outletAddress: e.outlet.address,
    outletCity: e.outlet.city,
  };
}

@Injectable()
export class LegalDocsService {
  constructor(private prisma: PrismaService) {}

  /** Kepala Cabang hanya melihat surat untuk kru cabangnya dan semua surat edaran. */
  list(actor: AuthUser, category?: string, outletId?: string) {
    const cat = Object.values(LegalDocCategory).includes(category as LegalDocCategory) ? (category as LegalDocCategory) : undefined;
    // Kepala Cabang dan admin yang dibatasi cabangnya tetap melihat surat edaran (berlaku untuk semua)
    const isSm = actor.role === UserRole.STORE_MANAGER || !!allowedOutlets(actor);
    const scoped = scopedOutletId(actor, outletId);
    const where: Prisma.LegalDocumentWhereInput = {
      ...(cat && { category: cat }),
      ...(scoped && (isSm ? { OR: [{ outletId: scoped }, { category: LegalDocCategory.EDARAN }] } : { outletId: scoped })),
    };
    return this.prisma.legalDocument.findMany({ where, include: INCLUDE, orderBy: { createdAt: 'desc' }, take: 1000 });
  }

  async create(actor: AuthUser, dto: CreateLegalDocDto) {
    const info = TYPE_INFO[dto.docType];
    const isEdaran = info.category === LegalDocCategory.EDARAN;
    const { employee, data } = await this.validate(dto, isEdaran);

    // Nomor mengikuti bulan dan tahun surat diterbitkan
    const issued = businessDateString();
    const year = Number(issued.slice(0, 4));
    const month = Number(issued.slice(5, 7));
    // Penghitung baru yang dibuat dua permintaan sekaligus bisa bentrok (P2002): cukup ulangi
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.issue(actor, dto.docType, info, employee, data, year, month);
      } catch (e) {
        if (attempt >= 3 || !(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
      }
    }
  }

  /** Aturan isi surat, dipakai saat menerbitkan dan mengubah. */
  private async validate(dto: CreateLegalDocDto, isEdaran: boolean) {
    const effectiveYmd = parseDateParam(dto.effectiveDate);
    const expiredYmd = dto.expiredDate ? parseDateParam(dto.expiredDate) : undefined;

    if (dto.docType === LegalDocType.PKWT_KRU && !expiredYmd) {
      throw new BadRequestException('Kontrak PKWT wajib punya tanggal berakhir');
    }
    if (dto.docType === LegalDocType.PKWT_KRU && expiredYmd! >= addMonths(effectiveYmd, 24)) {
      throw new BadRequestException('Kontrak waktu tertentu paling lama 2 tahun');
    }
    if (dto.docType === LegalDocType.PKWT_KRU && !dto.subject) {
      throw new BadRequestException('Isi alasan pekerjaan ini untuk waktu tertentu');
    }
    if (expiredYmd && expiredYmd <= effectiveYmd) throw new BadRequestException('Tanggal berakhir harus setelah tanggal berlaku');
    if (dto.docType === LegalDocType.SK_MUTASI && !dto.targetOutletId) throw new BadRequestException('Pilih cabang tujuan mutasi');
    if (dto.docType === LegalDocType.SK_PROMOSI && !dto.targetPositionId) throw new BadRequestException('Pilih jabatan baru');

    let employee: Prisma.EmployeeProfileGetPayload<{ include: { outlet: true; position: true; user: true } }> | null = null;
    if (!isEdaran) {
      if (!dto.employeeId) throw new BadRequestException('Pilih karyawan untuk surat ini');
      employee = await this.prisma.employeeProfile.findUnique({
        where: { id: dto.employeeId },
        include: { outlet: true, position: true, user: true },
      });
      if (!employee || !employee.user.isActive) throw new NotFoundException('Karyawan tidak ditemukan atau sudah nonaktif');
    }
    if (dto.targetOutletId) {
      const o = await this.prisma.outlet.findUnique({ where: { id: dto.targetOutletId } });
      if (!o || !o.isActive) throw new BadRequestException('Cabang tujuan tidak ditemukan atau nonaktif');
      if (employee && o.id === employee.outletId && dto.docType === LegalDocType.SK_MUTASI) {
        throw new BadRequestException('Cabang tujuan sama dengan cabang sekarang');
      }
    }
    if (dto.targetPositionId) {
      const p = await this.prisma.position.findUnique({ where: { id: dto.targetPositionId } });
      if (!p) throw new BadRequestException('Jabatan tujuan tidak ditemukan');
    }

    const data = {
      targetPositionId: isEdaran ? null : dto.targetPositionId ?? null,
      targetOutletId: isEdaran ? null : dto.targetOutletId ?? null,
      salaryAmount: isEdaran ? null : dto.salaryAmount ?? null,
      audience: isEdaran ? dto.audience ?? null : null,
      // Pada kontrak waktu tertentu: alasan pekerjaannya sementara
      subject: isEdaran || dto.docType === LegalDocType.PKWT_KRU ? dto.subject ?? null : null,
      probationMonths: dto.docType === LegalDocType.PKWTT_TETAP ? dto.probationMonths ?? 0 : null,
      ...(employee && TYPE_INFO[dto.docType].category === LegalDocCategory.PKWT && { party: contractParty(employee) }),
      title: dto.title,
      effectiveDate: toDateOnly(effectiveYmd),
      expiredDate: expiredYmd ? toDateOnly(expiredYmd) : null,
      signatoryName: dto.signatoryName,
      signatoryRole: dto.signatoryRole,
      contentBody: dto.contentBody,
      considerations: (dto.considerations ?? []).map((c) => c.trim()).filter(Boolean),
      decisions: (dto.decisions ?? []).map((c) => c.trim()).filter(Boolean),
    };
    return { employee, data };
  }

  /** Ubah surat yang belum diterapkan. Nomor, jenis dan karyawannya tetap. */
  async update(id: string, dto: CreateLegalDocDto) {
    const doc = await this.getOrThrow(id);
    await this.assertNotFromTransfer(id);
    if (doc.appliedAt) throw new BadRequestException('Surat yang sudah diterapkan ke data karyawan tidak bisa diubah; terbitkan surat baru');
    if (doc.status !== LegalDocStatus.ISSUED) throw new BadRequestException('Surat yang dibatalkan tidak bisa diubah; terbitkan surat baru');
    const isEdaran = doc.category === LegalDocCategory.EDARAN;
    const { data } = await this.validate({ ...dto, docType: doc.docType, employeeId: doc.employeeId ?? undefined }, isEdaran);
    const { count } = await this.prisma.legalDocument.updateMany({
      where: { id, status: LegalDocStatus.ISSUED, appliedAt: null },
      data: { ...data, editedAt: new Date() },
    });
    if (count === 0) throw new BadRequestException('Surat sudah dibatalkan atau diterapkan');
    return this.prisma.legalDocument.findUnique({ where: { id }, include: INCLUDE });
  }

  /** Hapus permanen. Surat yang sudah diterapkan adalah dasar perubahan data karyawan, jadi tetap disimpan. */
  async remove(id: string) {
    const doc = await this.getOrThrow(id);
    if (doc.appliedAt) throw new BadRequestException('Surat yang sudah diterapkan ke data karyawan tidak bisa dihapus');
    if (doc.status === LegalDocStatus.ISSUED) await this.assertNotFromTransfer(id);
    // Nomor urutnya tidak dipakai lagi (penghitung tidak mundur)
    const { count } = await this.prisma.legalDocument.deleteMany({ where: { id, status: doc.status, appliedAt: null } });
    if (count === 0) throw new BadRequestException('Surat baru saja berubah; muat ulang lalu coba lagi');
    return { id };
  }

  private issue(
    actor: AuthUser,
    docType: LegalDocType,
    info: { category: LegalDocCategory; code: string },
    employee: Prisma.EmployeeProfileGetPayload<{ include: { outlet: true; position: true; user: true } }> | null,
    data: Awaited<ReturnType<LegalDocsService['validate']>>['data'],
    year: number,
    month: number,
  ) {
    return this.prisma.$transaction(async (tx) => {
      // Nomor urut: upsert + increment dalam transaksi, jadi dua penerbitan serentak tidak dapat nomor sama
      const counter = await tx.legalDocumentCounter.upsert({
        where: { code_year: { code: info.code, year } },
        create: { code: info.code, year, last: 1 },
        update: { last: { increment: 1 } },
      });
      const docNumber = `${String(counter.last).padStart(3, '0')}/${info.code}/HR-BKN/${ROMAN[month - 1]}/${year}`;
      return tx.legalDocument.create({
        data: {
          ...data,
          docNumber,
          docType,
          category: info.category,
          employeeId: employee?.id,
          employeeName: employee?.fullName,
          employeeNik: employee?.nik,
          positionTitle: employee?.position.title,
          outletName: employee?.outlet.name,
          outletId: employee?.outletId,
          createdById: actor.id,
        },
        include: INCLUDE,
      });
    });
  }

  /** SK yang dibuat dari Mutasi mengikuti mutasinya: diterapkan otomatis, dibatalkan lewat Mutasi. */
  private async assertNotFromTransfer(id: string) {
    if (await this.prisma.employeeTransfer.findUnique({ where: { legalDocId: id }, select: { id: true } })) {
      throw new BadRequestException('Surat ini dibuat dari Mutasi: diterapkan otomatis pada tanggal berlaku, dan dibatalkan lewat Mutasi di Data Karyawan');
    }
  }

  async cancel(actor: AuthUser, id: string, dto: CancelLegalDocDto) {
    const doc = await this.getOrThrow(id);
    await this.assertNotFromTransfer(id);
    if (doc.appliedAt) throw new BadRequestException('Surat yang sudah diterapkan ke data karyawan tidak bisa dibatalkan; terbitkan surat baru');
    const { count } = await this.prisma.legalDocument.updateMany({
      where: { id, status: LegalDocStatus.ISSUED, appliedAt: null },
      data: { status: LegalDocStatus.CANCELLED, cancelReason: dto.reason, cancelledById: actor.id, cancelledAt: new Date() },
    });
    if (count === 0) throw new BadRequestException('Surat sudah dibatalkan atau diterapkan');
    return this.prisma.legalDocument.findUnique({ where: { id }, include: INCLUDE });
  }

  /** Terapkan SK/kontrak ke data karyawan: sekali saja, dan hanya mulai tanggal berlaku. */
  async apply(actor: AuthUser, id: string) {
    const doc = await this.getOrThrow(id);
    if (!APPLICABLE.includes(doc.docType)) throw new BadRequestException('Jenis surat ini tidak mengubah data karyawan');
    if (doc.status !== LegalDocStatus.ISSUED) throw new BadRequestException('Surat yang dibatalkan tidak bisa diterapkan');
    if (doc.appliedAt) throw new BadRequestException('Surat ini sudah diterapkan');
    await this.assertNotFromTransfer(id);
    const effective = doc.effectiveDate.toISOString().slice(0, 10);
    if (effective > businessDateString()) throw new BadRequestException(`Surat ini baru bisa diterapkan mulai ${effective}`);
    if (!doc.employeeId) throw new BadRequestException('Karyawan pada surat ini sudah tidak ada');

    const employee = await this.prisma.employeeProfile.findUnique({ where: { id: doc.employeeId }, include: { user: true } });
    if (!employee || !employee.user.isActive) throw new BadRequestException('Karyawan sudah nonaktif');
    if (employee.user.role !== UserRole.EMPLOYEE && actor.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Hanya Super Admin yang boleh mengubah data akun admin');
    }

    const data: Prisma.EmployeeProfileUncheckedUpdateInput = {};
    if (doc.targetOutletId) {
      const o = await this.prisma.outlet.findUnique({ where: { id: doc.targetOutletId } });
      if (!o?.isActive) throw new BadRequestException('Cabang tujuan sudah nonaktif');
      data.outletId = o.id;
    }
    if (doc.targetPositionId) data.positionId = doc.targetPositionId;
    if (doc.docType === LegalDocType.SK_PENGANGKATAN || doc.docType === LegalDocType.PKWTT_TETAP) {
      // Kontrak tetap yang masih masa percobaan: baru Tetap setelah SK Pengangkatan
      const onProbation = doc.docType === LegalDocType.PKWTT_TETAP && businessDateString() < addMonths(effective, doc.probationMonths ?? 0);
      data.status = onProbation ? EmploymentStatus.PROBATION : EmploymentStatus.PERMANENT;
    }
    if (doc.docType === LegalDocType.PKWT_KRU) data.status = EmploymentStatus.CONTRACT;

    return this.prisma.$transaction(async (tx) => {
      // Klaim bersyarat: dua klik bersamaan tidak menerapkan dua kali
      const { count } = await tx.legalDocument.updateMany({
        where: { id, status: LegalDocStatus.ISSUED, appliedAt: null },
        data: { appliedAt: new Date(), appliedById: actor.id },
      });
      if (count === 0) throw new BadRequestException('Surat ini sudah diterapkan atau dibatalkan');
      await tx.employeeProfile.update({ where: { id: employee.id }, data });
      return tx.legalDocument.findUnique({ where: { id }, include: INCLUDE });
    });
  }

  private async getOrThrow(id: string) {
    const doc = await this.prisma.legalDocument.findUnique({ where: { id } });
    if (!doc) throw new NotFoundException('Surat tidak ditemukan');
    return doc;
  }
}
