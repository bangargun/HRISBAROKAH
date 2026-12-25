import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { LegalDocStatus, LegalDocType, Prisma, UserRole } from '@prisma/client';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { PRIVATE_STORAGE_ROOT, decodePhoto, savePublicPhoto } from '../../common/utils/attendance-photo.util';
import { businessDateString } from '../../common/utils/business-date.util';
import { signShortPath, verifyUpload } from '../../common/utils/signed-upload.util';
import { FaceEnrollmentService } from '../face/face-enrollment.service';
import { NotificationsService } from '../notifications/notifications.service';
import { contractApproval, contractContent, monthsWorked, probationEnd } from './contract-approval';
import { AnswerContractDto, SignContractDto } from './legal-docs.dto';

const INCLUDE = { answers: true, signedFiles: { select: { id: true, fileName: true }, orderBy: { createdAt: 'asc' } } } satisfies Prisma.LegalDocumentInclude;
type Row = Prisma.LegalDocumentGetPayload<{ include: typeof INCLUDE }>;
const filePath = (id: string) => `/contract-files/${id}`;

/** Kontrak milik kru yang login: dibaca per pasal, disetujui atau ditolak, lalu ditandatangani di HP. */
@Injectable()
export class MyContractService {
  constructor(
    private prisma: PrismaService,
    private faces: FaceEnrollmentService,
    private notifications: NotificationsService,
  ) {}

  /** `pending`: menunggu kru atau HR. `signed`: kontrak terakhir yang sudah selesai. */
  async mine(userId: string) {
    const where = { employee: { userId }, sentAt: { not: null }, status: LegalDocStatus.ISSUED };
    const [pending, signed] = await Promise.all([
      this.prisma.legalDocument.findFirst({ where: { ...where, signedAt: null }, orderBy: { sentAt: 'desc' }, include: INCLUDE }),
      this.prisma.legalDocument.findFirst({ where: { ...where, signedAt: { not: null } }, orderBy: { signedAt: 'desc' }, include: INCLUDE }),
    ]);
    return { pending: pending && this.view(pending), signed: signed && this.view(signed) };
  }

  private view(d: Row) {
    const { party, articles, dataHash, code } = contractContent(d);
    const { complete, stage } = contractApproval(d, d.answers);
    const answers = new Map(d.answers.map((a) => [a.hash, { agreed: a.agreed, reason: a.reason, reply: a.reply }]));
    const join = party?.joinDate ?? d.effectiveDate.toISOString().slice(0, 10);
    // Ada jawaban untuk isi lama: bagian tanpa jawaban adalah yang diubah HR setelah dikirim
    const known = new Set([dataHash, ...articles.map((a) => a.hash)]);
    const edited = d.answers.some((a) => !known.has(a.hash));
    const wage = articles.findIndex((a) => a.title === 'Upah dan Tunjangan');
    return {
      id: d.id,
      docNumber: d.docNumber,
      code,
      stage,
      complete,
      edited,
      sentAt: d.sentAt,
      crewSignedAt: d.crewSignedAt,
      signedAt: d.signedAt,
      permanent: d.docType === LegalDocType.PKWTT_TETAP,
      effectiveDate: d.effectiveDate.toISOString().slice(0, 10),
      expiredDate: d.expiredDate?.toISOString().slice(0, 10) ?? null,
      probationEnd: probationEnd(join, d.probationMonths),
      wage: d.articleSummaries[wage] || null,
      signatory: `${d.signatoryName}, ${d.signatoryRole}`,
      data: {
        hash: dataHash,
        answer: answers.get(dataHash) ?? null,
        name: d.employeeName,
        birthDate: party?.birthDate ?? null,
        address: party?.address ?? null,
        position: d.positionTitle,
        outlet: d.outletName,
        joinDate: join,
        monthsWorked: monthsWorked(join, businessDateString()),
      },
      articles: articles.map((a, i) => ({ ...a, summary: d.articleSummaries[i] || null, answer: answers.get(a.hash) ?? null })),
      files: d.signedFiles,
    };
  }

  private async open(userId: string, id: string) {
    const doc = await this.prisma.legalDocument.findFirst({
      where: { id, employee: { userId }, sentAt: { not: null }, status: LegalDocStatus.ISSUED },
      include: { ...INCLUDE, employee: { select: { fullName: true, outletId: true, outlet: { select: { name: true } } } } },
    });
    if (!doc) throw new NotFoundException('Kontrak tidak ditemukan atau sudah dibatalkan HR');
    if (doc.crewSignedAt) throw new BadRequestException('Kontrak ini sudah Anda tanda tangani');
    return doc;
  }

  private tellHr(doc: { outletId: string | null; employeeName: string | null; outletName: string | null }, text: string) {
    this.notifications.fire(async () =>
      this.notifications.notify(
        await this.notifications.admins([UserRole.HR_ADMIN], doc.outletId ?? undefined),
        `${text}\n${doc.employeeName} (${doc.outletName})`,
        this.notifications.adminLink('outlets', 'contracts'),
      ),
    );
  }

  async answer(userId: string, id: string, dto: AnswerContractDto) {
    const doc = await this.open(userId, id);
    const { articles, dataHash } = contractContent(doc);
    const article = articles.find((a) => a.hash === dto.hash);
    if (!article && dto.hash !== dataHash) throw new ConflictException('Isi kontrak baru saja diubah HR. Baca lagi bagian ini');
    if (!dto.agreed && !dto.reason) throw new BadRequestException('Tulis alasan tidak setuju');
    const data = dto.agreed ? { agreed: true } : { agreed: false, reason: dto.reason, reply: null, repliedAt: null };
    await this.prisma.contractAnswer.upsert({
      where: { docId_hash: { docId: id, hash: dto.hash } },
      create: { docId: id, hash: dto.hash, ...data },
      update: data,
    });
    if (!dto.agreed) this.tellHr(doc, `📄 Keberatan kontrak: ${article ? `Pasal ${article.n}, ${article.title}` : 'data diri'}\n"${dto.reason}"`);
    return this.mine(userId);
  }

  async sign(userId: string, id: string, dto: SignContractDto) {
    const doc = await this.open(userId, id);
    const { complete, code } = contractApproval(doc, doc.answers);
    if (dto.code !== code) throw new ConflictException('Isi kontrak baru saja diubah HR. Baca lagi sebelum tanda tangan');
    if (!complete) throw new BadRequestException('Masih ada bagian yang belum Anda setujui');
    const signature = decodePhoto(dto.signatureBase64, 'Tanda tangan', 200);
    const selfie = decodePhoto(dto.selfieBase64, 'Selfie');
    const problem = await this.faces.faceProblem(selfie.buffer);
    if (problem) throw new BadRequestException(`Selfie ditolak: ${problem}`);
    const [crewSignatureUrl, crewSelfieUrl] = await Promise.all([savePublicPhoto('contracts', signature), savePublicPhoto('contracts', selfie)]);
    const { count } = await this.prisma.legalDocument.updateMany({
      // editedAt sama: HR tidak mengubah isi di antara pemeriksaan dan tanda tangan
      where: { id, status: LegalDocStatus.ISSUED, crewSignedAt: null, editedAt: doc.editedAt },
      data: { crewSignedAt: new Date(), crewSignatureUrl, crewSelfieUrl },
    });
    if (count === 0) throw new ConflictException('Kontrak baru saja berubah. Buka lagi dari beranda');
    this.tellHr(doc, '✍️ Kontrak disetujui di HP dan siap dicetak');
    return this.mine(userId);
  }

  async fileLink(userId: string, fileId: string) {
    const file = await this.prisma.employeeDocument.findFirst({ where: { id: fileId, legalDocId: { not: null }, employee: { userId } }, select: { id: true } });
    if (!file) throw new NotFoundException('Berkas tidak ditemukan');
    return { path: signShortPath(filePath(file.id)) };
  }

  async signedFile(fileId: string, e: unknown, s: unknown) {
    if (!verifyUpload(filePath(fileId), e, s)) throw new ForbiddenException('Tautan kontrak sudah kedaluwarsa. Buka lagi dari aplikasi.');
    const file = await this.prisma.employeeDocument.findUnique({ where: { id: fileId } });
    if (!file) throw new NotFoundException('Berkas tidak ditemukan');
    return { file, data: await readFile(join(PRIVATE_STORAGE_ROOT, file.storagePath)) };
  }
}
