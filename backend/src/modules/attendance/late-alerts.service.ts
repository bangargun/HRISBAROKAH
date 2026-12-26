import { Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { OutletKind, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { roleAccess } from '../../common/guards/role-access.store';
import { businessDateString } from '../../common/utils/business-date.util';
import { AuthUser } from '../../common/utils/outlet-scope.util';
import { NotificationsService } from '../notifications/notifications.service';
import { PushService } from '../notifications/push.service';
import { LEVEL_MINUTES, LateItem, lateItems, levelOf } from './late-alert.util';
import { LiveAttendanceService } from './live-attendance.service';

/** Baru terlihat setelah selama ini (server mati, jadwal baru dibuat): masuk daftar saja, HP tidak dibunyikan. */
const STALE_MINUTES = 120;
const LEVEL_ROLES: UserRole[][] = [[UserRole.STORE_MANAGER], [UserRole.ASST_SPV_PRODUCTION, UserRole.ASST_SPV_SERVICE], [UserRole.AREA_MANAGER]];
/** Untuk membaca semua cabang dari jadwal server, tanpa pengguna. */
const SYSTEM = { role: UserRole.SUPER_ADMIN } as AuthUser;

/** Kru yang perlu dihubungi atasan: belum absen masuk atau belum kembali istirahat. */
@Injectable()
export class LateAlertsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LateAlertsService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private prisma: PrismaService,
    private live: LiveAttendanceService,
    private notifications: NotificationsService,
    private push: PushService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), Number(process.env.LATE_ALERT_TICK_MS) || 60_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async items(actor: AuthUser) {
    const now = new Date();
    // Asisten SPV dan SPV baru melihatnya setelah tingkat di bawahnya diberi waktu
    const level = LEVEL_ROLES.findIndex((roles) => roles.includes(actor.role));
    // Staf Kantor tidak punya Kepala Cabang yang mengingatkan; telatnya cukup terlihat di Live Presensi
    const outlets = (await this.live.now(actor)).outlets.filter((o) => o.kind === OutletKind.RESTO);
    return lateItems(outlets, now, businessDateString(now), LEVEL_MINUTES[Math.max(level, 0)]);
  }

  async list(actor: AuthUser) {
    const items = await this.items(actor);
    const [alerts, phones] = await Promise.all([
      this.prisma.lateAlert.findMany({ where: { key: { in: items.map((i) => i.key) }, contactedAt: { not: null } } }),
      this.prisma.employeeProfile.findMany({ where: { id: { in: items.map((i) => i.employeeId) } }, select: { id: true, phone: true } }),
    ]);
    return items.map((i) => {
      const a = alerts.find((x) => x.key === i.key);
      return {
        ...i,
        phone: phones.find((p) => p.id === i.employeeId)?.phone ?? '',
        contacted: a ? { by: a.contactedBy, role: a.contactedRole, at: a.contactedAt } : null,
      };
    });
  }

  /** Atasan menekan WhatsApp atau Telepon untuk kejadian ini. */
  async contact(actor: AuthUser, key: string) {
    if (!(await this.items(actor)).some((i) => i.key === key)) throw new NotFoundException('Kru ini sudah absen atau sudah kembali');
    const profile = await this.prisma.employeeProfile.findUnique({ where: { userId: actor.id }, select: { fullName: true } });
    const data = { contactedBy: profile?.fullName ?? actor.username, contactedRole: actor.role, contactedAt: new Date() };
    await this.prisma.lateAlert.upsert({ where: { key }, create: { key, ...data }, update: data });
    return { ok: true };
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.alertDue();
    } catch (err) {
      this.logger.warn(`Pengingat terlambat gagal: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  private async alertDue() {
    const items = await this.items(SYSTEM);
    if (!items.length) return;
    const rows = await this.prisma.lateAlert.findMany({ where: { key: { in: items.map((i) => i.key) } }, select: { key: true, level: true } });
    const levels = new Map(rows.map((r) => [r.key, r.level]));
    // Satu pemberitahuan per cabang, jenis dan tingkat
    const batches = new Map<string, { level: number; items: LateItem[] }>();
    for (const i of items) {
      const before = levels.get(i.key);
      const level = levelOf(i.minutes);
      if (level <= (before ?? 0)) continue;
      // Dua proses serentak: hanya satu yang berhasil menaikkan tingkatnya
      const claimed =
        before === undefined
          ? await this.prisma.lateAlert.createMany({ data: [{ key: i.key, level }], skipDuplicates: true })
          : await this.prisma.lateAlert.updateMany({ where: { key: i.key, level: before }, data: { level } });
      if (!claimed.count || (before === undefined && i.minutes >= STALE_MINUTES)) continue;
      for (let l = (before ?? 0) + 1; l <= level; l++) {
        const id = `${i.outletId}|${i.kind}|${l}`;
        batches.set(id, { level: l, items: [...(batches.get(id)?.items ?? []), i] });
      }
    }
    for (const b of batches.values()) await this.send(b.level, b.items);
  }

  private async send(level: number, items: LateItem[]) {
    // Fitur Live Presensi yang dicabut di Hak Akses juga menghentikan pemberitahuannya
    const roles = LEVEL_ROLES[level - 1].filter((r) => roleAccess.get(r, 'live-attendance', false) !== false);
    if (!roles.length) return;
    const { kind, outletId, outletName, since, breakLimitMins } = items[0];
    const to = level === 1 ? await this.notifications.storeManagers(outletId) : await this.notifications.admins(roles, outletId);
    const own = await this.prisma.employeeProfile.findMany({ where: { userId: { in: to } }, select: { id: true, userId: true } });
    const start = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).format(since);
    for (const userId of to) {
      const mine = own.find((e) => e.userId === userId)?.id;
      const names = items.filter((i) => i.employeeId !== mine).map((i) => i.fullName);
      if (!names.length) continue;
      await this.push.send(userId, {
        title: `${names.length} kru ${kind === 'BREAK' ? 'belum kembali istirahat' : 'belum absen masuk'}`,
        body: `${outletName}, ${kind === 'BREAK' ? `batas ${breakLimitMins} menit` : `jam masuk ${start}`}, lewat ${LEVEL_MINUTES[level - 1]} menit\n${names.join(', ')}`,
        tag: `${outletId}-${kind}-${level}`,
      });
    }
  }
}
