import { Injectable, Logger } from '@nestjs/common';
import { InboxKind, RequestStatus, RequestType, UserRole } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { BUSINESS_TIMEZONE } from '../../common/utils/business-date.util';
import { TelegramClient } from './telegram.client';

export const REQUEST_LABEL: Record<RequestType, string> = {
  KASBON: 'Kasbon',
  CUTI_TAHUNAN: 'Cuti tahunan',
  CUTI_KHUSUS: 'Cuti khusus',
  IZIN: 'Izin',
  SAKIT: 'Sakit',
  LEMBUR: 'Lembur',
  TUKAR_SHIFT: 'Tukar shift',
  OFF: 'Off',
};
const LINK_TTL_MS = 15 * 60_000;
const REVIEW_THROTTLE_MS = 2 * 60 * 60_000;

const day = (d: Date) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: BUSINESS_TIMEZONE, day: 'numeric', month: 'short', year: 'numeric' }).format(d);
const rupiah = (n: number) => `Rp${Math.round(n).toLocaleString('id-ID')}`;

/**
 * Notifikasi Telegram untuk kejadian yang menunggu tindakan atau hasil pengajuan.
 * Semua metode kejadian dipanggil SETELAH data tersimpan dan tidak pernah melempar error:
 * Telegram yang gagal hanya dicatat, tidak menggagalkan pengajuan/persetujuan.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly lastReviewNotice = new Map<string, number>();
  // Perintah bot dari modul lain (mis. /istirahat): menerima userId akun terhubung, mengembalikan balasan
  // (boleh kosong bila handler sudah mengirim pesannya sendiri, mis. menu bertombol)
  private readonly commands = new Map<string, (userId: string, chatId: string) => Promise<string[]>>();
  // Tombol menu bot: satu penangan untuk semua callback (lihat modul bot)
  private callbackHandler?: (ctx: { userId: string; chatId: string; messageId: number; data: string }) => Promise<string | void>;

  registerCommand(command: string, handler: (userId: string, chatId: string) => Promise<string[]>) {
    this.commands.set(command, handler);
  }

  registerCallbackHandler(handler: NonNullable<NotificationsService['callbackHandler']>) {
    this.callbackHandler = handler;
  }

  /** Tombol ditekan di chat pribadi yang terhubung. Selalu menjawab callback agar tombol berhenti berputar. */
  async handleCallback(callbackId: string, chatId: string, messageId: number, data: string) {
    let notice: string | undefined | void;
    try {
      const link = await this.prisma.telegramLink.findUnique({ where: { chatId }, include: { user: { select: { isActive: true } } } });
      if (!link || !link.user.isActive) notice = 'Chat ini belum terhubung ke akun HRIS.';
      else if (this.callbackHandler) notice = (await this.callbackHandler({ userId: link.userId, chatId, messageId, data })) || undefined;
    } catch (err) {
      this.logger.warn(`Tombol bot gagal: ${(err as Error).message}`);
      notice = (err as { response?: { message?: string } }).response?.message ?? 'Terjadi kesalahan, coba lagi.';
    }
    await this.telegram.answerCallback(callbackId, notice || undefined);
  }

  /** Apakah pesan bisa dikirim ke akun ini (bot terpasang dan akun terhubung). */
  async canReach(userId: string) {
    if (!this.telegram.enabled) return false;
    return !!(await this.prisma.telegramLink.findFirst({ where: { userId, user: { isActive: true } }, select: { userId: true } }));
  }

  constructor(
    private prisma: PrismaService,
    private telegram: TelegramClient,
  ) {}

  /** Tautan ke web admin, mis. adminLink('requests') → https://DOMAIN/?menu=requests */
  adminLink(menu: string, tab?: string) {
    if (!this.telegram.publicUrl) return undefined;
    return `${this.telegram.publicUrl}/?menu=${menu}${tab ? `&tab=${tab}` : ''}`;
  }
  crewLink() {
    return this.telegram.publicUrl ? `${this.telegram.publicUrl}/kru/` : undefined;
  }

  // ---------- hubungan akun ↔ chat ----------

  async status(userId: string) {
    const link = await this.prisma.telegramLink.findUnique({ where: { userId } });
    return {
      available: this.telegram.enabled,
      linked: !!link,
      telegramUsername: link?.telegramUsername ?? null,
    };
  }

  async createLink(userId: string) {
    const bot = await this.telegram.username();
    if (!bot) return { url: null };
    const code = randomBytes(18).toString('base64url');
    await this.prisma.$transaction([
      this.prisma.telegramLinkCode.deleteMany({ where: { OR: [{ userId }, { expiresAt: { lt: new Date() } }] } }),
      this.prisma.telegramLinkCode.create({ data: { code, userId, expiresAt: new Date(Date.now() + LINK_TTL_MS) } }),
    ]);
    return { url: `https://t.me/${bot}?start=${code}` };
  }

  async unlink(userId: string) {
    await this.prisma.telegramLink.deleteMany({ where: { userId } });
    return this.status(userId);
  }

  /** Pesan masuk dari webhook bot. */
  async handleIncoming(chatId: string, text: string, telegramUsername?: string) {
    const [command, arg] = text.trim().split(/\s+/, 2);
    if (command === '/start' && arg) {
      const found = await this.prisma.telegramLinkCode.findUnique({
        where: { code: arg },
        include: { user: { select: { id: true, isActive: true, username: true, profile: { select: { fullName: true } } } } },
      });
      if (!found || found.expiresAt < new Date() || !found.user.isActive) {
        await this.telegram.send(chatId, 'Tautan sudah kedaluwarsa. Buka lagi menu Hubungkan Telegram di aplikasi HRIS.');
        return;
      }
      await this.prisma.$transaction([
        this.prisma.telegramLinkCode.deleteMany({ where: { userId: found.userId } }),
        // Chat ini mungkin sebelumnya terhubung ke akun lain: dipindahkan
        this.prisma.telegramLink.deleteMany({ where: { OR: [{ chatId }, { userId: found.userId }] } }),
        this.prisma.telegramLink.create({ data: { userId: found.userId, chatId, telegramUsername: telegramUsername ?? null } }),
      ]);
      const name = found.user.profile?.fullName ?? found.user.username;
      await this.telegram.send(chatId, `✅ Terhubung sebagai ${name}. Notifikasi HRIS akan dikirim ke sini. Ketik /menu untuk laporan cabang, /istirahat untuk giliran istirahat, /stop untuk berhenti.`);
      return;
    }
    if (command === '/stop') {
      const removed = await this.prisma.telegramLink.deleteMany({ where: { chatId } });
      await this.telegram.send(chatId, removed.count ? 'Notifikasi HRIS dihentikan.' : 'Chat ini belum terhubung ke akun HRIS.');
      return;
    }
    const handler = this.commands.get(command.split('@')[0]);
    if (handler) {
      const link = await this.prisma.telegramLink.findUnique({ where: { chatId }, include: { user: { select: { isActive: true } } } });
      if (!link || !link.user.isActive) {
        await this.telegram.send(chatId, 'Chat ini belum terhubung ke akun HRIS. Buka aplikasi HRIS → Hubungkan Telegram.');
        return;
      }
      for (const reply of await handler(link.userId, chatId)) await this.telegram.send(chatId, reply);
      return;
    }
    await this.telegram.send(
      chatId,
      'Ini bot HRIS Barokah Group. Perintah: /menu (laporan cabang untuk atasan dan Kepala Cabang), /istirahat (giliran istirahat hari ini), /stop (berhenti). Untuk menghubungkan akun, buka aplikasi HRIS → Hubungkan Telegram.',
    );
  }

  // ---------- pengiriman ----------

  /** Kirim ke akun yang terhubung dan aktif. Tidak pernah melempar. */
  async notify(userIds: string[], text: string, link?: string) {
    if (!this.telegram.enabled || userIds.length === 0) return;
    try {
      const links = await this.prisma.telegramLink.findMany({
        where: { userId: { in: Array.from(new Set(userIds)) }, user: { isActive: true } },
      });
      for (const l of links) {
        const res = await this.telegram.send(l.chatId, text, link);
        if (res.gone) await this.prisma.telegramLink.deleteMany({ where: { chatId: l.chatId } });
      }
    } catch (err) {
      this.logger.warn(`Notifikasi gagal: ${(err as Error).message}`);
    }
  }

  /**
   * Pesan untuk kru: disimpan di kotak masuk aplikasi kru (selalu, walau Telegram belum dihubungkan
   * atau bot belum dipasang) lalu dikirim ke Telegram bila terhubung. Tidak pernah melempar.
   */
  async crewMessage(userId: string, title: string, body: string) {
    try {
      await this.prisma.inboxMessage.create({ data: { kind: InboxKind.PERSONAL, userId, title, body } });
    } catch (err) {
      this.logger.warn(`Kotak masuk gagal: ${(err as Error).message}`);
    }
    await this.notify([userId], `${title}\n${body}`, this.crewLink());
  }

  /**
   * Jalankan kejadian tanpa menunggu dan tanpa pernah menggagalkan pemanggil. Tetap berjalan tanpa
   * bot Telegram karena pesan untuk kru juga masuk kotak masuk; `notify` sendiri diam tanpa bot.
   */
  fire(task: () => Promise<unknown>) {
    void task().catch((err) => this.logger.warn(`Notifikasi gagal: ${(err as Error).message}`));
  }

  // ---------- penerima ----------

  /** Kepala cabang: akun Kepala Cabang di cabang itu + manajer yang ditetapkan di data cabang. */
  async storeManagers(outletId: string) {
    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        OR: [
          { role: UserRole.STORE_MANAGER, profile: { outletId } },
          { profile: { managedOutlet: { id: outletId } } },
        ],
      },
      select: { id: true },
    });
    return users.map((u) => u.id);
  }

  /** Admin dengan peran tertentu; bila tidak ada satu pun, Super Admin. */
  /** Admin aktif berperan `roles`; dengan `outletId` hanya yang berwenang atas cabang itu. */
  async admins(roles: UserRole[], outletId?: string) {
    const scope = outletId ? { OR: [{ outletScope: { isEmpty: true } }, { outletScope: { has: outletId } }] } : {};
    let users = await this.prisma.user.findMany({ where: { isActive: true, role: { in: roles }, ...scope }, select: { id: true } });
    if (users.length === 0) {
      users = await this.prisma.user.findMany({ where: { isActive: true, role: UserRole.SUPER_ADMIN }, select: { id: true } });
    }
    return users.map((u) => u.id);
  }

  private async requestWithEmployee(requestId: string) {
    return this.prisma.employeeRequest.findUnique({
      where: { id: requestId },
      include: {
        kasbonLoan: true,
        employee: { select: { userId: true, fullName: true, outletId: true, outlet: { select: { name: true } } } },
      },
    });
  }

  private describe(r: NonNullable<Awaited<ReturnType<NotificationsService['requestWithEmployee']>>>) {
    const what =
      r.type === RequestType.KASBON && r.kasbonLoan
        ? `${rupiah(Number(r.kasbonLoan.amount))}${r.kasbonLoan.neededDate ? `, dibutuhkan ${day(r.kasbonLoan.neededDate)}` : ''}`
        : r.startDate
          ? `${day(r.startDate)}${r.endDate && r.totalDays && r.totalDays > 1 ? ` – ${day(r.endDate)} (${r.totalDays} hari)` : ''}`
          : '';
    return `${REQUEST_LABEL[r.type]}${what ? ` · ${what}` : ''}`;
  }

  // ---------- kejadian ----------

  /** Pengajuan baru dari HP atau tablet → Kepala Cabang (tanpa kepala → HR). */
  async requestCreated(requestId: string) {
    const r = await this.requestWithEmployee(requestId);
    if (!r || r.status !== RequestStatus.PENDING_STORE_MANAGER) return;
    let to = await this.storeManagers(r.employee.outletId);
    to = to.filter((id) => id !== r.employee.userId);
    if (to.length === 0) to = await this.admins([UserRole.HR_ADMIN]);
    await this.notify(
      to,
      `📝 Pengajuan baru menunggu persetujuan\n${r.employee.fullName} (${r.employee.outlet.name})\n${this.describe(r)}\nAlasan: ${r.reason}`,
      this.adminLink('requests'),
    );
  }

  /** Setelah keputusan Kepala Cabang atau HR. */
  async requestReviewed(requestId: string) {
    const r = await this.requestWithEmployee(requestId);
    if (!r) return;
    const summary = `${this.describe(r)}`;
    if (r.status === RequestStatus.PENDING_HR) {
      const roles = r.type === RequestType.KASBON ? [UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN] : [UserRole.HR_ADMIN];
      await this.notify(
        await this.admins(roles),
        `📝 Pengajuan menunggu HR (sudah disetujui Kepala Cabang)\n${r.employee.fullName} (${r.employee.outlet.name})\n${summary}\nAlasan: ${r.reason}`,
        this.adminLink('requests'),
      );
      return;
    }
    if (r.status === RequestStatus.APPROVED) {
      await this.crewMessage(r.employee.userId, '✅ Pengajuan disetujui', summary);
      if (r.type === RequestType.KASBON) {
        await this.notify(
          await this.admins([UserRole.FINANCE_ADMIN]),
          `💸 Kasbon disetujui, siap dicairkan\n${r.employee.fullName} (${r.employee.outlet.name})\n${summary}`,
          this.adminLink('requests'),
        );
      }
      return;
    }
    if (r.status === RequestStatus.REJECTED) {
      const note = r.hrNotes ?? r.managerNotes ?? '-';
      await this.crewMessage(r.employee.userId, '❌ Pengajuan ditolak', `${summary}\nAlasan: ${note}`);
      return;
    }
    if (r.status === RequestStatus.CANCELLED) {
      await this.crewMessage(r.employee.userId, '↩️ Libur dibatalkan', summary);
      return;
    }
    if (r.status === RequestStatus.DISBURSED) {
      await this.crewMessage(r.employee.userId, '💸 Kasbon sudah dicairkan', summary);
    }
  }

  async bankChangeCreated(changeId: string) {
    const c = await this.prisma.bankAccountChange.findUnique({
      where: { id: changeId },
      include: { employee: { select: { fullName: true, outlet: { select: { name: true } } } } },
    });
    if (!c || c.status !== 'PENDING') return;
    const differs = c.bankAccountHolder.trim().toLowerCase() !== c.employee.fullName.trim().toLowerCase();
    await this.notify(
      await this.admins([UserRole.HR_ADMIN]),
      `🏦 Perubahan rekening menunggu persetujuan\n${c.employee.fullName} (${c.employee.outlet.name})\n${c.bankName} ${c.bankAccountNumber} a.n. ${c.bankAccountHolder}${differs ? '\n⚠️ Nama pemilik berbeda dari nama karyawan' : ''}`,
      this.adminLink('employees'),
    );
  }

  async registrationCreated(registrationId: string) {
    const r = await this.prisma.employeeRegistration.findUnique({
      where: { id: registrationId },
      include: { outlet: { select: { name: true } }, position: { select: { title: true } } },
    });
    if (!r || r.status !== 'PENDING') return;
    const registered = await this.prisma.employeeProfile.findUnique({ where: { nik: r.nik }, select: { id: true } });
    await this.notify(
      await this.admins([UserRole.HR_ADMIN], r.outletId),
      `📝 Formulir data karyawan masuk\n${r.fullName} · ${r.position.title} · ${r.outlet.name}\n${registered ? 'Karyawan terdaftar (memperbarui data)' : 'Karyawan baru'}`,
      this.adminLink('employees'),
    );
  }

  async bankChangeDecided(changeId: string) {
    const c = await this.prisma.bankAccountChange.findUnique({
      where: { id: changeId },
      include: { employee: { select: { userId: true } } },
    });
    if (!c || c.status === 'PENDING') return;
    const account = `${c.bankName} ${c.bankAccountNumber}`;
    await this.crewMessage(
      c.employee.userId,
      c.status === 'APPROVED' ? '✅ Rekening gaji diganti' : '❌ Perubahan rekening ditolak',
      c.status === 'APPROVED' ? `Gaji berikutnya dibayar ke ${account}` : `Rekening ${account}\nAlasan: ${c.note ?? '-'}`,
    );
  }

  async correctionCreated(correctionId: string) {
    const c = await this.prisma.attendanceCorrection.findUnique({
      where: { id: correctionId },
      include: { employee: { select: { fullName: true, outlet: { select: { name: true } } } } },
    });
    if (!c || c.status !== 'PENDING') return;
    await this.notify(
      await this.admins([UserRole.HR_ADMIN]),
      `🕒 Koreksi absen menunggu persetujuan\n${c.employee.fullName} (${c.employee.outlet.name}) · ${day(c.date)}\nAlasan: ${c.reason}`,
      this.adminLink('payroll', 'attendance-month'),
    );
  }

  /** Absen tablet perlu ditinjau: paling banyak satu pesan per 2 jam per cabang. */
  async reviewNeeded(outletId: string) {
    const last = this.lastReviewNotice.get(outletId) ?? 0;
    if (Date.now() - last < REVIEW_THROTTLE_MS) return;
    this.lastReviewNotice.set(outletId, Date.now());
    const [count, outlet] = await Promise.all([
      this.prisma.attendanceEvent.count({ where: { outletId, status: 'NEEDS_REVIEW' } }),
      this.prisma.outlet.findUnique({ where: { id: outletId }, select: { name: true } }),
    ]);
    if (!count) return;
    await this.notify(
      await this.storeManagers(outletId),
      `👀 ${count} absen tablet di ${outlet?.name ?? 'cabang'} perlu ditinjau`,
      this.adminLink('payroll', 'attendance-month'),
    );
  }
}
