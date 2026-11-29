import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { decodePhoto, savePublicPhoto } from '../../common/utils/attendance-photo.util';
import { SaveKnowledgeDto } from './knowledge.dto';

const SUMMARY = { id: true, title: true, category: true, coverUrl: true, isPublished: true, createdAt: true, updatedAt: true } as const;

/** Artikel Knowledge: ditulis HR di web admin, dibaca kru di aplikasi HP. */
@Injectable()
export class KnowledgeService {
  constructor(private prisma: PrismaService) {}

  adminList() {
    return this.prisma.knowledgeArticle.findMany({
      select: { ...SUMMARY, body: true, createdBy: { select: { username: true } } },
      orderBy: { updatedAt: 'desc' },
    });
  }

  /** Untuk kru: hanya artikel yang tampil, tanpa isi (isi diambil saat dibuka). */
  list() {
    return this.prisma.knowledgeArticle.findMany({
      where: { isPublished: true },
      select: SUMMARY,
      orderBy: [{ category: 'asc' }, { updatedAt: 'desc' }],
    });
  }

  async read(id: string) {
    const a = await this.prisma.knowledgeArticle.findFirst({ where: { id, isPublished: true }, select: { ...SUMMARY, body: true } });
    if (!a) throw new NotFoundException('Artikel tidak ditemukan');
    return a;
  }

  private async coverOf(cover: string | null | undefined) {
    if (cover === undefined) return undefined;
    if (cover === null || cover === '') return null;
    return savePublicPhoto('knowledge', decodePhoto(cover, 'Gambar sampul'));
  }

  async create(actorId: string, dto: SaveKnowledgeDto) {
    const coverUrl = await this.coverOf(dto.cover);
    return this.prisma.knowledgeArticle.create({
      data: { title: dto.title, category: dto.category, body: dto.body, isPublished: dto.isPublished, coverUrl, createdById: actorId },
      select: SUMMARY,
    });
  }

  async update(id: string, dto: SaveKnowledgeDto) {
    if (!(await this.prisma.knowledgeArticle.findUnique({ where: { id }, select: { id: true } }))) {
      throw new NotFoundException('Artikel tidak ditemukan');
    }
    const coverUrl = await this.coverOf(dto.cover);
    return this.prisma.knowledgeArticle.update({
      where: { id },
      data: { title: dto.title, category: dto.category, body: dto.body, isPublished: dto.isPublished, coverUrl },
      select: SUMMARY,
    });
  }

  async remove(id: string) {
    const deleted = await this.prisma.knowledgeArticle.deleteMany({ where: { id } });
    if (!deleted.count) throw new NotFoundException('Artikel tidak ditemukan');
    return { id };
  }
}
