import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EmploymentStatus, LegalDocCategory, LegalDocStatus, LegalDocType, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, allowedOutlets, scopedOutletId } from '../../common/utils/outlet-scope.util';
import { businessDateString, parseDateParam, toDateOnly } from '../../common/utils/business-date.util';
import { addMonths } from '../payroll/payroll.calculator';
import { EmployeeDocumentsService, UploadedDocumentFile } from '../employees/employee-documents.service';
import { NotificationsService } from '../notifications/notifications.service';
import { contractApproval, contractContent, isContract } from './contract-approval';
import { CancelLegalDocDto, CreateLegalDocDto, ReplyObjectionDto } from './legal-docs.dto';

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

/** Surat yang diterapkan HR ke data karyawan. Kontrak diterapkan sendiri setelah ditandatangani (applyContract). */
export const APPLICABLE: LegalDocType[] = [
  LegalDocType.SK_MUTASI,
  LegalDocType.SK_PROMOSI,
  LegalDocType.SK_PENGANGKATAN,
];

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

const INCLUDE = {
  targetPosition: { select: { id: true, title: true } },
  targetOutlet: { select: { id: true, name: true } },
  createdBy: { select: { username: true, profile: { select: { fullName: true } } } },
  cancelledBy: { select: { username: true, profile: { select: { fullName: true } } } },
  appliedBy: { select: { username: true, profile: { select: { fullName: true } } } },
  answers: true,
  signedFiles: { select: { id: true, fileName: true, mimeType: true }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.LegalDocumentInclude;

type DocRow = Prisma.LegalDocumentGetPayload<{ include: typeof INCLUDE }>;

/** Bentuk untuk web admin. Bukti dan alasan keberatan hanya untuk HR dan Super Admin. */
function view({ answers, crewSignatureUrl, crewSelfieUrl, signedFiles, ...doc }: DocRow, full = true) {
  if (!isContract(doc.docType)) return { ...doc, approval: null };
  const { objections, ...approval } = contractApproval({ ...doc, crewSignatureUrl, crewSelfieUrl }, answers);
  return {
    ...doc,
    approval: { ...approval, ...(full && { objections, signatureUrl: crewSignatureUrl, selfieUrl: crewSelfieUrl, files: signedFiles }) },
  };
}

const sameName = (a: string, b: string) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();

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
    joinDate: e.joinDate.toISOString().slice(0, 10),
  };
}

@Injectable()
export class LegalDocsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LegalDocsService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private prisma: PrismaService,
    private documents: EmployeeDocumentsService,
    private notifications: NotificationsService,
  ) {}

  onModuleInit() {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), 60 * 60_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Kontrak bertanda tangan yang tanggal berlakunya sudah tiba. */
  async tick() {
    try {
      const due = await this.prisma.legalDocument.findMany({
        where: { signedAt: { not: null }, appliedAt: null, effectiveDate: { lte: toDateOnly(businessDateString()) }, employee: { user: { isActive: true } } },
        select: { id: true },
      });
      for (const d of due) await this.applyContract(d.id);
    } catch (err) {
      this.logger.warn(`Kontrak gagal diterapkan: ${(err as Error).message}`);
    }
  }

  /** Kepala Cabang hanya melihat surat untuk kru cabangnya dan semua surat edaran. */
  async list(actor: AuthUser, category?: string, outletId?: string) {
    const cat = Object.values(LegalDocCategory).includes(category as LegalDocCategory) ? (category as LegalDocCategory) : undefined;
    // Kepala Cabang dan admin yang dibatasi cabangnya tetap melihat surat edaran (berlaku untuk semua)
    const isSm = actor.role === UserRole.STORE_MANAGER || !!allowedOutlets(actor);
    const scoped = scopedOutletId(actor, outletId);
    const where: Prisma.LegalDocumentWhereInput = {
      ...(cat && { category: cat }),
      ...(scoped && (isSm ? { OR: [{ outletId: scoped }, { category: LegalDocCategory.EDARAN }] } : { outletId: scoped })),
    };
    const docs = await this.prisma.legalDocument.findMany({ where, include: INCLUDE, orderBy: { createdAt: 'desc' }, take: 1000 });
    const full = actor.role === UserRole.SUPER_ADMIN || actor.role === UserRole.HR_ADMIN;
    return docs.map((d) => view(d, full));
  }

  async one(id: string) {
    return view(await this.prisma.legalDocument.findUniqueOrThrow({ where: { id: (await this.getOrThrow(id)).id }, include: INCLUDE }));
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
        return view(await this.issue(actor, dto.docType, info, employee, data, year, month));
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
    if (employee && isContract(dto.docType)) this.checkContract(dto, employee, effectiveYmd);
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
      ...(employee && TYPE_INFO[dto.docType].category === LegalDocCategory.PKWT && {
        party: contractParty(employee),
        articleSummaries: dto.articleSummaries ?? [],
      }),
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

  private checkContract(dto: CreateLegalDocDto, e: Prisma.EmployeeProfileGetPayload<object>, effective: string) {
    if (sameName(dto.signatoryName, e.fullName)) throw new BadRequestException('Penanda tangan perusahaan tidak boleh karyawan itu sendiri');
    const permanent = e.status === EmploymentStatus.PERMANENT;
    if (permanent && dto.docType === LegalDocType.PKWT_KRU) {
      throw new BadRequestException('Karyawan ini sudah berstatus Tetap, jadi tidak bisa diberi kontrak waktu tertentu');
    }
    if (dto.docType !== LegalDocType.PKWTT_TETAP || !dto.probationMonths) return;
    const joined = e.joinDate.toISOString().slice(0, 10);
    if (permanent || addMonths(joined, dto.probationMonths) <= effective) {
      throw new BadRequestException('Masa percobaan karyawan ini sudah lewat, dihitung dari tanggal masuknya. Pilih tanpa masa percobaan');
    }
  }

  /** Ubah surat yang belum diterapkan. Nomor, jenis dan karyawannya tetap. */
  async update(id: string, dto: CreateLegalDocDto) {
    const doc = await this.getOrThrow(id);
    await this.assertNotFromTransfer(id);
    this.assertNotSigned(doc);
    if (doc.appliedAt) throw new BadRequestException('Surat yang sudah diterapkan ke data karyawan tidak bisa diubah; terbitkan surat baru');
    if (doc.status !== LegalDocStatus.ISSUED) throw new BadRequestException('Surat yang dibatalkan tidak bisa diubah; terbitkan surat baru');
    const isEdaran = doc.category === LegalDocCategory.EDARAN;
    const { employee, data } = await this.validate({ ...dto, docType: doc.docType, employeeId: doc.employeeId ?? undefined }, isEdaran);
    // Kontrak belum ditandatangani: data karyawannya disalin ulang (HR bisa baru saja membetulkannya)
    const snapshot = isContract(doc.docType) && employee
      ? { employeeName: employee.fullName, employeeNik: employee.nik, positionTitle: employee.position.title, outletName: employee.outlet.name, outletId: employee.outletId }
      : {};
    const { count } = await this.prisma.legalDocument.updateMany({
      where: { id, status: LegalDocStatus.ISSUED, appliedAt: null, signedAt: null },
      data: { ...data, ...snapshot, editedAt: new Date() },
    });
    if (count === 0) throw new BadRequestException('Surat sudah dibatalkan atau diterapkan');
    const after = await this.getOrThrow(id);
    if (doc.sentAt && contractContent(after).code !== contractContent(doc).code) {
      // Isi berubah: tanda tangan di HP gugur, dan pasal yang berubah perlu disetujui lagi
      await this.prisma.legalDocument.update({ where: { id }, data: { crewSignedAt: null, crewSignatureUrl: null, crewSelfieUrl: null } });
      this.tellCrew(doc, 'Kontrak kerja Anda diubah HR', 'Baca lagi bagian yang berubah, lalu pilih setuju atau tidak setuju. Bagian lain yang sudah Anda setujui tidak perlu diulang.');
    }
    return this.one(id);
  }

  /** Hapus permanen. Surat yang sudah diterapkan adalah dasar perubahan data karyawan, jadi tetap disimpan. */
  async remove(id: string) {
    const doc = await this.getOrThrow(id);
    this.assertNotSigned(doc);
    if (doc.appliedAt) throw new BadRequestException('Surat yang sudah diterapkan ke data karyawan tidak bisa dihapus');
    if (doc.status === LegalDocStatus.ISSUED) await this.assertNotFromTransfer(id);
    // Nomor urutnya tidak dipakai lagi (penghitung tidak mundur)
    const { count } = await this.prisma.legalDocument.deleteMany({ where: { id, status: doc.status, appliedAt: null, signedAt: null } });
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
    this.assertNotSigned(doc);
    if (doc.appliedAt) throw new BadRequestException('Surat yang sudah diterapkan ke data karyawan tidak bisa dibatalkan; terbitkan surat baru');
    const { count } = await this.prisma.legalDocument.updateMany({
      where: { id, status: LegalDocStatus.ISSUED, appliedAt: null, signedAt: null },
      data: { status: LegalDocStatus.CANCELLED, cancelReason: dto.reason, cancelledById: actor.id, cancelledAt: new Date() },
    });
    if (count === 0) throw new BadRequestException('Surat sudah dibatalkan atau diterapkan');
    if (doc.sentAt) this.tellCrew(doc, 'Kontrak kerja dibatalkan HR', `Kontrak ${doc.docNumber} tidak perlu dibaca lagi. Alasan: ${dto.reason}`);
    return this.one(id);
  }

  private assertNotSigned(doc: { signedAt: Date | null }) {
    if (doc.signedAt) throw new BadRequestException('Kontrak yang sudah ditandatangani terkunci. Buat kontrak baru untuk mengubahnya');
  }

  // ---------- persetujuan kontrak ----------

  private tellCrew(doc: { employeeId: string | null }, title: string, body: string) {
    this.notifications.fire(async () => {
      const e = doc.employeeId && (await this.prisma.employeeProfile.findUnique({ where: { id: doc.employeeId }, select: { userId: true } }));
      if (e) await this.notifications.crewMessage(e.userId, title, body);
    });
  }

  /** Kirim kontrak ke HP kru untuk dibaca per pasal. */
  async send(id: string) {
    const doc = await this.getOrThrow(id);
    if (!isContract(doc.docType)) throw new BadRequestException('Hanya kontrak kerja yang dikirim ke kru');
    if (doc.status !== LegalDocStatus.ISSUED || doc.appliedAt) throw new BadRequestException('Kontrak ini sudah dibatalkan atau diterapkan');
    if (!contractContent(doc).party?.joinDate) throw new BadRequestException('Kontrak ini dibuat dengan format lama. Buka Edit, susun ulang pasalnya, lalu simpan');
    const other = await this.prisma.legalDocument.findFirst({
      where: { employeeId: doc.employeeId, id: { not: id }, sentAt: { not: null }, signedAt: null, status: LegalDocStatus.ISSUED },
      select: { docNumber: true },
    });
    if (other) throw new BadRequestException(`Karyawan ini masih membaca kontrak ${other.docNumber}. Selesaikan atau batalkan dulu`);
    const { count } = await this.prisma.legalDocument.updateMany({ where: { id, sentAt: null, status: LegalDocStatus.ISSUED }, data: { sentAt: new Date() } });
    if (count === 0) throw new BadRequestException('Kontrak ini sudah dikirim');
    this.tellCrew(doc, 'Kontrak kerja Anda sudah siap', 'Buka beranda aplikasi, pilih Baca kontrak. Baca setiap pasal, lalu pilih setuju atau tidak setuju. Boleh berhenti dan dilanjutkan nanti.');
    return this.one(id);
  }

  private async inApproval(id: string) {
    const doc = await this.prisma.legalDocument.findUnique({ where: { id }, include: { answers: true } });
    if (!doc) throw new NotFoundException('Kontrak tidak ditemukan');
    if (!doc.sentAt || doc.status !== LegalDocStatus.ISSUED || doc.signedAt) throw new BadRequestException('Kontrak ini tidak sedang menunggu persetujuan kru');
    return doc;
  }

  async remind(id: string) {
    const doc = await this.inApproval(id);
    if (doc.crewSignedAt) throw new BadRequestException('Kru sudah menandatangani di HP');
    const a = contractApproval(doc, doc.answers);
    this.tellCrew(doc, 'Kontrak kerja menunggu Anda', `Anda sudah menyetujui ${a.agreed} dari ${a.total} pasal. Buka beranda aplikasi, lalu lanjutkan membaca.`);
    return { ok: true };
  }

  /** Jawaban HR atas keberatan. Kru membacanya, lalu memilih lagi. */
  async reply(id: string, dto: ReplyObjectionDto) {
    const doc = await this.inApproval(id);
    const objection = contractApproval(doc, doc.answers).objections.find((o) => o.hash === dto.hash);
    if (!objection) throw new BadRequestException('Keberatan ini sudah tidak ada. Muat ulang halaman');
    await this.prisma.contractAnswer.updateMany({ where: { docId: id, hash: dto.hash, agreed: false }, data: { reply: dto.reply, repliedAt: new Date() } });
    this.tellCrew(doc, `HR menjawab keberatan Anda: ${objection.title}`, dto.reply);
    return this.one(id);
  }

  /** Unggah kontrak bertanda tangan basah: kontrak selesai, terkunci, dan diterapkan pada tanggal berlakunya. */
  async uploadSigned(actor: AuthUser, id: string, files: UploadedDocumentFile[]) {
    const doc = await this.inApproval(id);
    if (!doc.crewSignedAt) throw new BadRequestException('Kru belum menyetujui semua pasal dan menandatangani di HP');
    if (!files.length) throw new BadRequestException('Pilih foto atau PDF kontrak yang sudah ditandatangani');
    if (!doc.employeeId) throw new BadRequestException('Karyawan pada surat ini sudah tidak ada');
    const saved: string[] = [];
    try {
      for (const f of files) saved.push((await this.documents.upload(actor, doc.employeeId, 'CONTRACT', `Kontrak ${doc.docNumber}`, f)).id);
      await this.prisma.$transaction(async (tx) => {
        // Klaim bersyarat: isi yang diubah atau unggahan kedua di saat yang sama ditolak
        const { count } = await tx.legalDocument.updateMany({
          where: { id, status: LegalDocStatus.ISSUED, signedAt: null, crewSignedAt: doc.crewSignedAt },
          data: { signedAt: new Date() },
        });
        if (count === 0) throw new ConflictException('Kontrak baru saja berubah. Muat ulang halaman');
        await tx.employeeDocument.updateMany({ where: { id: { in: saved } }, data: { legalDocId: id } });
      });
    } catch (e) {
      for (const docId of saved) await this.documents.remove(actor, doc.employeeId, docId);
      throw e;
    }
    await this.applyContract(id);
    this.tellCrew(doc, 'Kontrak kerja Anda selesai', 'Salinan kontrak yang sudah ditandatangani ada di Profil, bagian Kontrak kerja.');
    return this.one(id);
  }

  /** Status kerja mengikuti kontrak mulai tanggal berlaku. Aman dipanggil berulang. */
  private async applyContract(id: string) {
    const doc = await this.prisma.legalDocument.findUnique({ where: { id }, include: { employee: true } });
    if (!doc?.employee || !doc.signedAt || doc.appliedAt) return;
    const today = businessDateString();
    if (doc.effectiveDate.toISOString().slice(0, 10) > today) return;
    const onProbation = !!doc.probationMonths && today < addMonths(doc.employee.joinDate.toISOString().slice(0, 10), doc.probationMonths);
    const status =
      doc.employee.status === EmploymentStatus.PERMANENT
        ? EmploymentStatus.PERMANENT // yang sudah Tetap tidak pernah turun
        : doc.docType === LegalDocType.PKWT_KRU
          ? EmploymentStatus.CONTRACT
          : onProbation
            ? EmploymentStatus.PROBATION
            : EmploymentStatus.PERMANENT;
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.legalDocument.updateMany({ where: { id, appliedAt: null }, data: { appliedAt: new Date() } });
      if (count) await tx.employeeProfile.update({ where: { id: doc.employeeId! }, data: { status } });
    });
  }

  /** Terapkan SK ke data karyawan: sekali saja, dan hanya mulai tanggal berlaku. */
  async apply(actor: AuthUser, id: string) {
    const doc = await this.getOrThrow(id);
    if (isContract(doc.docType)) throw new BadRequestException('Kontrak diterapkan sendiri setelah ditandatangani dan diunggah');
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
    if (doc.docType === LegalDocType.SK_PENGANGKATAN) data.status = EmploymentStatus.PERMANENT;

    return this.prisma.$transaction(async (tx) => {
      // Klaim bersyarat: dua klik bersamaan tidak menerapkan dua kali
      const { count } = await tx.legalDocument.updateMany({
        where: { id, status: LegalDocStatus.ISSUED, appliedAt: null },
        data: { appliedAt: new Date(), appliedById: actor.id },
      });
      if (count === 0) throw new BadRequestException('Surat ini sudah diterapkan atau dibatalkan');
      await tx.employeeProfile.update({ where: { id: employee.id }, data });
      return view(await tx.legalDocument.findUniqueOrThrow({ where: { id }, include: INCLUDE }));
    });
  }

  private async getOrThrow(id: string) {
    const doc = await this.prisma.legalDocument.findUnique({ where: { id } });
    if (!doc) throw new NotFoundException('Surat tidak ditemukan');
    return doc;
  }
}
