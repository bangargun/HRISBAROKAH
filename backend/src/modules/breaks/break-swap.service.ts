import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { BreakSwapStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { BUSINESS_TIMEZONE, addDays, businessDateString, toDateOnly } from '../../common/utils/business-date.util';
import { NotificationsService } from '../notifications/notifications.service';
import { BreakRosterService } from './break-roster.service';

const hhmm = (d: Date) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: BUSINESS_TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const dayWord = (date: string) => (date === businessDateString() ? 'hari ini' : 'besok');

/**
 * Tukar giliran istirahat antar kru: kru A mengajak kru B (sesi lain, hari ini atau besok), B setuju
 * atau menolak. Setuju = sesi keduanya bertukar tanpa persetujuan Kepala Cabang (yang diberi tahu).
 * Hanya sebelum sesi keduanya dimulai; ajakan yang belum dijawab kedaluwarsa saat itu.
 */
@Injectable()
export class BreakSwapService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private roster: BreakRosterService,
  ) {}

  private async me(userId: string) {
    const p = await this.prisma.employeeProfile.findUnique({ where: { userId }, select: { id: true, fullName: true, outletId: true } });
    if (!p) throw new NotFoundException('Profil karyawan tidak ditemukan');
    return p;
  }

  private dates() {
    const today = businessDateString();
    return [today, addDays(today, 1)];
  }

  /** Ajakan PENDING yang salah satu sesinya sudah dimulai menjadi EXPIRED. */
  private async expireStale() {
    const pending = await this.prisma.breakSwapRequest.findMany({ where: { status: BreakSwapStatus.PENDING } });
    const now = Date.now();
    for (const r of pending) {
      const rows = await this.prisma.breakRoster.findMany({
        where: { date: r.date, employeeId: { in: [r.requesterId, r.targetId] } },
        select: { startAt: true },
      });
      if (rows.length < 2 || rows.some((x) => x.startAt.getTime() <= now)) {
        await this.prisma.breakSwapRequest.updateMany({
          where: { id: r.id, status: BreakSwapStatus.PENDING },
          data: { status: BreakSwapStatus.EXPIRED, respondedAt: new Date() },
        });
      }
    }
  }

  /** Giliran sendiri hari ini/besok, rekan yang bisa diajak tukar, dan ajakan masuk/keluar. */
  async options(userId: string) {
    const me = await this.me(userId);
    // Pastikan giliran hari ini dan besok sudah dibagi dari jadwal
    for (const d of this.dates()) await this.roster.syncFor(me.outletId, d);
    await this.expireStale();
    const now = Date.now();
    const days = [];
    for (const d of this.dates()) {
      const rows = await this.prisma.breakRoster.findMany({
        where: { outletId: me.outletId, date: toDateOnly(d) },
        include: { employee: { select: { fullName: true, position: { select: { title: true } } } } },
        orderBy: { startAt: 'asc' },
      });
      const mine = rows.find((r) => r.employeeId === me.id);
      days.push({
        date: d,
        mySlot: mine ? { start: hhmm(mine.startAt), end: hhmm(mine.endAt), started: mine.startAt.getTime() <= now } : null,
        colleagues:
          mine && mine.startAt.getTime() > now
            ? rows
                .filter((r) => r.employeeId !== me.id && r.startAt.getTime() !== mine.startAt.getTime() && r.startAt.getTime() > now)
                .map((r) => ({ employeeId: r.employeeId, fullName: r.employee.fullName, position: r.employee.position?.title ?? '-', start: hhmm(r.startAt), end: hhmm(r.endAt) }))
            : [],
      });
    }
    const include = {
      requester: { select: { fullName: true } },
      target: { select: { fullName: true } },
    };
    const [incoming, outgoing] = await Promise.all([
      this.prisma.breakSwapRequest.findMany({ where: { targetId: me.id, status: BreakSwapStatus.PENDING }, include, orderBy: { createdAt: 'asc' } }),
      this.prisma.breakSwapRequest.findMany({
        where: { requesterId: me.id, date: { gte: toDateOnly(this.dates()[0]) } },
        include,
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
    ]);
    const shape = (r: (typeof incoming)[number]) => ({
      id: r.id,
      date: ymd(r.date),
      status: r.status,
      requester: r.requester.fullName,
      target: r.target.fullName,
    });
    return { days, incoming: incoming.map(shape), outgoing: outgoing.map(shape) };
  }

  /** Kru mengajak rekan bertukar giliran pada tanggal itu. */
  async request(userId: string, date: string, targetEmployeeId: string) {
    const me = await this.me(userId);
    if (!this.dates().includes(date)) throw new BadRequestException('Tukar giliran hanya untuk hari ini atau besok');
    if (targetEmployeeId === me.id) throw new BadRequestException('Pilih rekan lain');
    const day = toDateOnly(date);
    const [mine, theirs] = await Promise.all([
      this.prisma.breakRoster.findUnique({ where: { employeeId_date: { employeeId: me.id, date: day } } }),
      this.prisma.breakRoster.findUnique({ where: { employeeId_date: { employeeId: targetEmployeeId, date: day } } }),
    ]);
    if (!mine || !theirs || mine.outletId !== theirs.outletId) throw new BadRequestException('Anda dan rekan harus punya giliran istirahat di cabang yang sama pada tanggal itu');
    if (mine.startAt.getTime() === theirs.startAt.getTime()) throw new BadRequestException('Rekan ini sudah di sesi yang sama dengan Anda');
    if (Math.min(mine.startAt.getTime(), theirs.startAt.getTime()) <= Date.now()) throw new BadRequestException('Salah satu sesi sudah dimulai, tidak bisa ditukar');
    const open = await this.prisma.breakSwapRequest.count({ where: { requesterId: me.id, date: day, status: BreakSwapStatus.PENDING } });
    if (open) throw new ConflictException('Masih ada ajakan tukar yang menunggu jawaban. Batalkan dulu bila ingin mengajak rekan lain.');
    const created = await this.prisma.breakSwapRequest.create({
      data: { outletId: mine.outletId, date: day, requesterId: me.id, targetId: targetEmployeeId },
    });
    const target = await this.prisma.employeeProfile.findUnique({ where: { id: targetEmployeeId }, select: { userId: true } });
    if (target) {
      this.notifications.fire(() =>
        this.notifications.crewMessage(
          target.userId,
          '🔁 Ajakan tukar giliran istirahat',
          `${me.fullName} mengajak tukar giliran istirahat ${dayWord(date)}: Anda ${hhmm(theirs.startAt)}–${hhmm(theirs.endAt)} ↔ ${hhmm(mine.startAt)}–${hhmm(mine.endAt)}. Buka aplikasi (Hari Ini → Tukar giliran) untuk setuju atau menolak.`,
        ),
      );
    }
    return this.options(userId);
  }

  /** Rekan menjawab ajakan. Setuju = sesi keduanya bertukar. */
  async respond(userId: string, id: string, accept: boolean) {
    const me = await this.me(userId);
    await this.expireStale();
    const r = await this.prisma.breakSwapRequest.findUnique({ where: { id }, include: { requester: { select: { fullName: true, userId: true } } } });
    if (!r || r.targetId !== me.id) throw new NotFoundException('Ajakan tidak ditemukan');
    if (r.status !== BreakSwapStatus.PENDING) throw new ConflictException('Ajakan ini sudah tidak berlaku');
    const date = ymd(r.date);
    if (!accept) {
      await this.prisma.breakSwapRequest.updateMany({ where: { id, status: BreakSwapStatus.PENDING }, data: { status: BreakSwapStatus.REJECTED, respondedAt: new Date() } });
      this.notifications.fire(() =>
        this.notifications.crewMessage(r.requester.userId, '🔁 Tukar giliran ditolak', `${me.fullName} menolak tukar giliran istirahat ${dayWord(date)}.`),
      );
      return this.options(userId);
    }
    const swapped = await this.swapSlots(r.requesterId, r.targetId, r.date, async (tx) => {
      const locked = await tx.breakSwapRequest.updateMany({
        where: { id, status: BreakSwapStatus.PENDING },
        data: { status: BreakSwapStatus.ACCEPTED, respondedAt: new Date() },
      });
      if (!locked.count) throw new ConflictException('Ajakan ini sudah tidak berlaku');
    });
    this.notifications.fire(async () => {
      await this.notifications.crewMessage(
        r.requester.userId,
        '🔁 Tukar giliran disetujui',
        `${me.fullName} setuju. Istirahat Anda ${dayWord(date)} sekarang ${swapped.requesterNow}.`,
      );
      const managers = await this.notifications.storeManagers(r.outletId);
      await this.notifications.notify(
        managers,
        `🔁 Tukar giliran istirahat ${dayWord(date)}: ${r.requester.fullName} → ${swapped.requesterNow}, ${me.fullName} → ${swapped.targetNow}.`,
      );
    });
    return this.options(userId);
  }

  /**
   * Tukar sesi dua kru pada tanggal itu (keduanya sudah dipastikan pemanggil). Ditolak bila salah satu
   * sesi sudah dimulai. Ajakan lain yang melibatkan keduanya pada tanggal itu kedaluwarsa.
   */
  private swapSlots(aId: string, bId: string, date: Date, before?: (tx: Prisma.TransactionClient) => Promise<void>) {
    return this.prisma.$transaction(async (tx) => {
      if (before) await before(tx);
      const [a, b] = await Promise.all([
        tx.breakRoster.findUnique({ where: { employeeId_date: { employeeId: aId, date } } }),
        tx.breakRoster.findUnique({ where: { employeeId_date: { employeeId: bId, date } } }),
      ]);
      if (!a || !b || a.outletId !== b.outletId) throw new ConflictException('Giliran salah satu kru sudah berubah. Coba lagi.');
      if (a.startAt.getTime() === b.startAt.getTime()) throw new BadRequestException('Keduanya sudah di sesi yang sama');
      if (Math.min(a.startAt.getTime(), b.startAt.getTime()) <= Date.now()) throw new ConflictException('Salah satu sesi sudah dimulai, tidak bisa ditukar');
      await tx.breakRoster.update({ where: { id: a.id }, data: { startAt: b.startAt, endAt: b.endAt } });
      await tx.breakRoster.update({ where: { id: b.id }, data: { startAt: a.startAt, endAt: a.endAt } });
      await tx.breakSwapRequest.updateMany({
        where: {
          date,
          status: BreakSwapStatus.PENDING,
          OR: [{ requesterId: { in: [aId, bId] } }, { targetId: { in: [aId, bId] } }],
        },
        data: { status: BreakSwapStatus.EXPIRED, respondedAt: new Date() },
      });
      return { requesterNow: `${hhmm(b.startAt)}–${hhmm(b.endAt)}`, targetNow: `${hhmm(a.startAt)}–${hhmm(a.endAt)}`, outletId: a.outletId };
    });
  }

  /**
   * Tukar langsung di tablet cabang: kedua kru sudah dipastikan di depan tablet (wajah atau PIN).
   * Hanya hari ini, keduanya harus punya giliran di cabang tablet itu.
   */
  async swapAtTablet(outletId: string, requesterId: string, targetId: string) {
    if (requesterId === targetId) throw new BadRequestException('Pilih rekan lain');
    const day = toDateOnly(businessDateString());
    const mine = await this.prisma.breakRoster.findUnique({ where: { employeeId_date: { employeeId: requesterId, date: day } } });
    if (!mine || mine.outletId !== outletId) throw new BadRequestException('Anda tidak punya giliran istirahat di cabang ini hari ini');
    const result = await this.swapSlots(requesterId, targetId, day);
    const people = await this.prisma.employeeProfile.findMany({ where: { id: { in: [requesterId, targetId] } }, select: { id: true, fullName: true, userId: true } });
    const a = people.find((p) => p.id === requesterId)!;
    const b = people.find((p) => p.id === targetId)!;
    this.notifications.fire(async () => {
      await this.notifications.crewMessage(a.userId, '🔁 Giliran istirahat ditukar', `Istirahat Anda hari ini sekarang ${result.requesterNow} (tukar dengan ${b.fullName} di tablet).`);
      await this.notifications.crewMessage(b.userId, '🔁 Giliran istirahat ditukar', `Istirahat Anda hari ini sekarang ${result.targetNow} (tukar dengan ${a.fullName} di tablet).`);
      const managers = await this.notifications.storeManagers(outletId);
      await this.notifications.notify(managers, `🔁 Tukar giliran istirahat di tablet: ${a.fullName} → ${result.requesterNow}, ${b.fullName} → ${result.targetNow}.`);
    });
    return { requester: { fullName: a.fullName, slot: result.requesterNow }, target: { fullName: b.fullName, slot: result.targetNow } };
  }

  async cancel(userId: string, id: string) {
    const me = await this.me(userId);
    const res = await this.prisma.breakSwapRequest.updateMany({
      where: { id, requesterId: me.id, status: BreakSwapStatus.PENDING },
      data: { status: BreakSwapStatus.CANCELLED, respondedAt: new Date() },
    });
    if (!res.count) throw new NotFoundException('Ajakan tidak ditemukan atau sudah dijawab');
    return this.options(userId);
  }
}
