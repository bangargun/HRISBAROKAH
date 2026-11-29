import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InboxKind, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SaveAnnouncementDto } from './inbox.dto';
import { liveAnnouncementWhere } from './inbox.where';

const INBOX_LIMIT = 100;

/**
 * Kotak masuk aplikasi kru: pengumuman HR (sasaran cabang, masa tayang, teks berjalan) dan pesan
 * pribadi dari sistem (hasil pengajuan, rekening). Pesan pribadi ditulis NotificationsService.
 */
@Injectable()
export class InboxService {
  constructor(private prisma: PrismaService) {}

  private async outletOf(userId: string) {
    const p = await this.prisma.employeeProfile.findUnique({ where: { userId }, select: { outletId: true } });
    return p?.outletId ?? null;
  }

  private visibleWhere(userId: string, outletId: string | null): Prisma.InboxMessageWhereInput {
    return { OR: [{ kind: InboxKind.PERSONAL, userId }, liveAnnouncementWhere(outletId)] };
  }

  async myList(userId: string) {
    const outletId = await this.outletOf(userId);
    const rows = await this.prisma.inboxMessage.findMany({
      where: this.visibleWhere(userId, outletId),
      select: { id: true, kind: true, title: true, body: true, startsAt: true, createdAt: true, reads: { where: { userId }, select: { readAt: true } } },
      orderBy: { startsAt: 'desc' },
      take: INBOX_LIMIT,
    });
    return rows.map(({ reads, ...r }) => ({ ...r, readAt: reads[0]?.readAt ?? null }));
  }

  /** Angka belum dibaca dan judul teks berjalan, untuk beranda aplikasi kru. */
  async mySummary(userId: string) {
    const outletId = await this.outletOf(userId);
    const [unread, ticker] = await Promise.all([
      this.prisma.inboxMessage.count({ where: { AND: [this.visibleWhere(userId, outletId), { reads: { none: { userId } } }] } }),
      this.prisma.inboxMessage.findMany({
        where: { ...liveAnnouncementWhere(outletId), ticker: true },
        select: { id: true, title: true },
        orderBy: { startsAt: 'desc' },
        take: 10,
      }),
    ]);
    return { unread, ticker };
  }

  async markRead(userId: string, id: string) {
    const outletId = await this.outletOf(userId);
    const msg = await this.prisma.inboxMessage.findFirst({ where: { AND: [{ id }, this.visibleWhere(userId, outletId)] }, select: { id: true } });
    if (!msg) throw new NotFoundException('Pesan tidak ditemukan');
    await this.prisma.inboxRead.upsert({ where: { messageId_userId: { messageId: id, userId } }, create: { messageId: id, userId }, update: {} });
    return { ok: true };
  }

  // ---------- Pengumuman (web admin) ----------

  async announcements() {
    const [rows, outlets, staff] = await Promise.all([
      this.prisma.inboxMessage.findMany({
        where: { kind: InboxKind.ANNOUNCEMENT },
        include: { createdBy: { select: { username: true } }, _count: { select: { reads: true } } },
        orderBy: { startsAt: 'desc' },
        take: 200,
      }),
      this.prisma.outlet.findMany({ select: { id: true, name: true } }),
      // Penerima: kru aktif per cabang
      this.prisma.employeeProfile.groupBy({ by: ['outletId'], where: { user: { isActive: true } }, _count: { _all: true } }),
    ]);
    const outletName = new Map(outlets.map((o) => [o.id, o.name]));
    const staffOf = new Map(staff.map((s) => [s.outletId, s._count._all]));
    const allStaff = staff.reduce((n, s) => n + s._count._all, 0);
    return rows.map(({ _count, userId, kind, ...r }) => ({
      ...r,
      outlets: r.outletIds.map((id) => ({ id, name: outletName.get(id) ?? '(cabang dihapus)' })),
      readCount: _count.reads,
      targetCount: r.outletIds.length ? r.outletIds.reduce((n, id) => n + (staffOf.get(id) ?? 0), 0) : allStaff,
    }));
  }

  private window(dto: SaveAnnouncementDto) {
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : new Date();
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : null;
    if (Number.isNaN(startsAt.getTime()) || (endsAt && Number.isNaN(endsAt.getTime()))) throw new BadRequestException('Waktu tidak valid');
    if (endsAt && endsAt <= startsAt) throw new BadRequestException('Waktu selesai harus setelah waktu mulai');
    return { startsAt, endsAt };
  }

  private async assertOutlets(ids: string[]) {
    if (!ids.length) return;
    const found = await this.prisma.outlet.count({ where: { id: { in: ids } } });
    if (found !== new Set(ids).size) throw new BadRequestException('Ada cabang yang tidak ditemukan');
  }

  async createAnnouncement(actorId: string, dto: SaveAnnouncementDto) {
    await this.assertOutlets(dto.outletIds);
    return this.prisma.inboxMessage.create({
      data: {
        kind: InboxKind.ANNOUNCEMENT,
        title: dto.title,
        body: dto.body,
        outletIds: [...new Set(dto.outletIds)],
        ticker: dto.ticker,
        ...this.window(dto),
        createdById: actorId,
      },
    });
  }

  async updateAnnouncement(id: string, dto: SaveAnnouncementDto) {
    await this.announcementOrThrow(id);
    await this.assertOutlets(dto.outletIds);
    return this.prisma.inboxMessage.update({
      where: { id },
      data: { title: dto.title, body: dto.body, outletIds: [...new Set(dto.outletIds)], ticker: dto.ticker, ...this.window(dto) },
    });
  }

  async removeAnnouncement(id: string) {
    await this.announcementOrThrow(id);
    await this.prisma.inboxMessage.delete({ where: { id } });
    return { id };
  }

  private async announcementOrThrow(id: string) {
    const m = await this.prisma.inboxMessage.findFirst({ where: { id, kind: InboxKind.ANNOUNCEMENT }, select: { id: true } });
    if (!m) throw new NotFoundException('Pengumuman tidak ditemukan');
  }
}
