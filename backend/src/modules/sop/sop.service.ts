import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserRole } from '@prisma/client';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import { join } from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { PRIVATE_STORAGE_ROOT } from '../../common/utils/attendance-photo.util';

export const MAX_SOP_BYTES = 10 * 1024 * 1024;
const LINK_TTL_SECONDS = 10 * 60;
const MANAGERS: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.HR_ADMIN];

export interface UploadedSopFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

/**
 * SOP perusahaan dalam bentuk PDF: diunggah HR, dibaca kru dari aplikasi HP, dan kru menandai
 * "sudah dibaca" (SopSignature). Berkas di storage/ privat; kru membukanya lewat tautan bertanda
 * tangan yang berlaku 10 menit (aplikasi membuka PDF di browser, tanpa header login).
 */
@Injectable()
export class SopService {
  private secret: string;

  constructor(
    private prisma: PrismaService,
    config: ConfigService,
  ) {
    this.secret = `sop-file:${config.getOrThrow<string>('JWT_SECRET')}`;
  }

  /** Kru yang wajib membaca: akun aktif yang punya data karyawan. */
  private crewWhere() {
    return { user: { isActive: true } };
  }

  /** Daftar untuk HR: semua SOP (aktif dan nonaktif) dengan jumlah kru yang sudah membaca. */
  async adminList() {
    const [docs, total] = await Promise.all([
      this.prisma.sopDocument.findMany({ orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }] }),
      this.prisma.employeeProfile.count({ where: this.crewWhere() }),
    ]);
    const reads = await this.prisma.sopSignature.findMany({
      where: { sopId: { in: docs.map((d) => d.id) }, employee: this.crewWhere() },
      select: { sopId: true, employeeId: true },
      distinct: ['sopId', 'employeeId'],
    });
    const count = new Map<string, number>();
    for (const r of reads) count.set(r.sopId, (count.get(r.sopId) ?? 0) + 1);
    return {
      totalCrew: total,
      rows: docs.map(({ contentUrl, ...d }) => ({ ...d, readCount: count.get(d.id) ?? 0 })),
    };
  }

  /** Siapa yang sudah dan belum membaca satu SOP. */
  async readers(id: string) {
    const doc = await this.getOrThrow(id);
    const [employees, reads] = await Promise.all([
      this.prisma.employeeProfile.findMany({
        where: this.crewWhere(),
        select: { id: true, fullName: true, outlet: { select: { name: true } }, position: { select: { title: true } } },
        orderBy: { fullName: 'asc' },
      }),
      this.prisma.sopSignature.findMany({ where: { sopId: id }, orderBy: { acknowledgedAt: 'asc' } }),
    ]);
    const readAt = new Map<string, Date>();
    for (const r of reads) if (!readAt.has(r.employeeId)) readAt.set(r.employeeId, r.acknowledgedAt);
    return {
      title: doc.title,
      rows: employees.map((e) => ({
        employeeId: e.id,
        fullName: e.fullName,
        outlet: e.outlet.name,
        position: e.position.title,
        readAt: readAt.get(e.id) ?? null,
      })),
    };
  }

  async upload(title: string, category: string, file?: UploadedSopFile) {
    if (!file?.buffer?.length) throw new BadRequestException('Pilih berkas PDF SOP');
    if (file.size > MAX_SOP_BYTES) throw new BadRequestException('Ukuran PDF maksimal 10 MB');
    // Dikenali dari isi berkas, bukan dari nama / tipe kiriman browser
    if (file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') throw new BadRequestException('Berkas harus PDF');
    const relPath = join('sop', `${randomUUID()}.pdf`);
    await mkdir(join(PRIVATE_STORAGE_ROOT, 'sop'), { recursive: true });
    await writeFile(join(PRIVATE_STORAGE_ROOT, relPath), file.buffer);
    const fileName = (file.originalname || 'sop.pdf').replace(/[\\/\r\n"]/g, '_').slice(0, 150);
    try {
      const { contentUrl, ...doc } = await this.prisma.sopDocument.create({
        data: { title, category, contentUrl: relPath, fileName, fileSize: file.size },
      });
      return doc;
    } catch (e) {
      await rm(join(PRIVATE_STORAGE_ROOT, relPath), { force: true });
      throw e;
    }
  }

  async setActive(id: string, isActive: boolean) {
    await this.getOrThrow(id);
    const { contentUrl, ...doc } = await this.prisma.sopDocument.update({ where: { id }, data: { isActive } });
    return doc;
  }

  /** SOP aktif untuk kru, dengan waktu kru itu menandai sudah dibaca. */
  async myList(userId: string) {
    const profile = await this.prisma.employeeProfile.findUnique({ where: { userId }, select: { id: true } });
    const docs = await this.prisma.sopDocument.findMany({
      where: { isActive: true },
      orderBy: [{ category: 'asc' }, { title: 'asc' }],
      include: profile ? { signatures: { where: { employeeId: profile.id }, orderBy: { acknowledgedAt: 'asc' }, take: 1 } } : undefined,
    });
    return docs.map(({ contentUrl, signatures, ...d }) => ({
      ...d,
      readAt: (signatures as { acknowledgedAt: Date }[] | undefined)?.[0]?.acknowledgedAt ?? null,
    }));
  }

  async markRead(userId: string, id: string) {
    const doc = await this.getOrThrow(id);
    if (!doc.isActive) throw new NotFoundException('SOP ini sudah tidak berlaku');
    const profile = await this.prisma.employeeProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) throw new NotFoundException('Akun ini tidak punya data karyawan');
    const existing = await this.prisma.sopSignature.findFirst({ where: { sopId: id, employeeId: profile.id } });
    const sig = existing ?? (await this.prisma.sopSignature.create({ data: { sopId: id, employeeId: profile.id } }));
    return { readAt: sig.acknowledgedAt };
  }

  private sign(id: string, exp: number) {
    return createHmac('sha256', this.secret).update(`${id}.${exp}`).digest('base64url');
  }

  /** Tautan PDF bertanda tangan. SOP nonaktif hanya untuk HR / Super Admin. */
  async fileLink(role: UserRole, id: string) {
    const doc = await this.getOrThrow(id);
    if (!doc.isActive && !MANAGERS.includes(role)) throw new NotFoundException('SOP ini sudah tidak berlaku');
    const exp = Math.floor(Date.now() / 1000) + LINK_TTL_SECONDS;
    return { path: `/sop/${id}/file?exp=${exp}&sig=${this.sign(id, exp)}` };
  }

  async signedFile(id: string, exp: string | undefined, sig: string | undefined) {
    const expNum = Number(exp);
    const given = Buffer.from(sig ?? '');
    const expected = Buffer.from(Number.isInteger(expNum) ? this.sign(id, expNum) : '');
    if (!Number.isInteger(expNum) || expNum < Date.now() / 1000 || given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new ForbiddenException('Tautan SOP sudah kedaluwarsa. Buka lagi dari aplikasi.');
    }
    const doc = await this.getOrThrow(id);
    return { doc, data: await readFile(join(PRIVATE_STORAGE_ROOT, doc.contentUrl)) };
  }

  private async getOrThrow(id: string) {
    const doc = await this.prisma.sopDocument.findUnique({ where: { id } });
    if (!doc) throw new NotFoundException('SOP tidak ditemukan');
    return doc;
  }
}
