import { Injectable, OnModuleInit } from '@nestjs/common';
import { Outlet, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/utils/outlet-scope.util';
import { addDays, businessDateString, toDateOnly } from '../../common/utils/business-date.util';
import { NotificationsService } from '../notifications/notifications.service';
import { Keyboard, TelegramClient } from '../notifications/telegram.client';
import { BreakRosterService, RosterView } from '../breaks/break-roster.service';
import { OutletReportService, clip } from './outlet-report.service';

/** Memilih dari semua cabang; Kepala Cabang hanya cabangnya. Peran lain tidak mendapat menu. */
const ALL_OUTLET_ROLES: UserRole[] = [
  UserRole.SUPER_ADMIN,
  UserRole.HR_ADMIN,
  UserRole.AREA_MANAGER,
  UserRole.ASST_SPV_PRODUCTION,
  UserRole.ASST_SPV_SERVICE,
];
const NO_ACCESS = 'Menu cabang hanya untuk Super Admin, HR, Supervisor, Asisten SPV dan Kepala Cabang.';
const dayLabel = (ymd: string) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(toDateOnly(ymd));

type Screen = { text: string; keyboard: Keyboard };

/**
 * Menu bot Telegram per cabang (tombol). Data tombol (maks. 64 byte) memakai kode cabang:
 *   m                       pilih cabang
 *   o:KODE                  menu cabang
 *   ah:KODE / am:KODE       kehadiran hari ini / bulan ini
 *   br:KODE:t|b             jadwal istirahat hari ini / besok
 *   bs:KODE:t|b:SESI        isi satu sesi (pilih kru)
 *   bm:KODE:t|b:SESI:KRU    pindahkan kru (urutan nama) ke sesi
 *   bg:KODE:t|b             bagi ulang otomatis
 *   rc:KODE / rm:KODE       rekap istirahat hari ini / bulan ini
 */
@Injectable()
export class OutletBotService implements OnModuleInit {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private telegram: TelegramClient,
    private roster: BreakRosterService,
    private reports: OutletReportService,
  ) {}

  onModuleInit() {
    this.notifications.registerCommand('/menu', async (userId, chatId) => {
      const actor = await this.actor(userId);
      if (!actor) return [NO_ACCESS];
      const screen = await this.home(actor);
      await this.telegram.sendMenu(chatId, screen.text, screen.keyboard);
      return [];
    });
    this.notifications.registerCallbackHandler(async ({ userId, chatId, messageId, data }) => {
      const actor = await this.actor(userId);
      if (!actor) {
        await this.telegram.editMenu(chatId, messageId, NO_ACCESS, []);
        return;
      }
      const { screen, notice } = await this.route(actor, data);
      await this.telegram.editMenu(chatId, messageId, screen.text, screen.keyboard);
      return notice;
    });
  }

  /** Akun yang boleh memakai menu cabang, beserta profilnya (untuk aturan cabang sendiri). */
  private async actor(userId: string): Promise<AuthUser | null> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { profile: { select: { outletId: true } } } });
    if (!user || !user.isActive) return null;
    if (ALL_OUTLET_ROLES.includes(user.role)) return user;
    if (user.role === UserRole.STORE_MANAGER && user.profile?.outletId) return user;
    return null;
  }

  /** Cabang dari kode tombol; Kepala Cabang hanya cabangnya (tombol palsu untuk cabang lain ditolak). */
  private async outletFor(actor: AuthUser, code: string): Promise<Outlet | null> {
    const outlet = await this.prisma.outlet.findUnique({ where: { code } });
    if (!outlet || !outlet.isActive) return null;
    if (actor.role === UserRole.STORE_MANAGER && actor.profile?.outletId !== outlet.id) return null;
    return outlet;
  }

  private async home(actor: AuthUser): Promise<Screen> {
    if (actor.role === UserRole.STORE_MANAGER) {
      const own = await this.prisma.outlet.findUnique({ where: { id: actor.profile!.outletId } });
      if (own) return this.outletMenu(own, false);
    }
    const outlets = await this.prisma.outlet.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } });
    return {
      text: outlets.length ? '🏪 Pilih cabang' : 'Belum ada cabang aktif.',
      keyboard: outlets.map((o) => [{ text: o.name, data: `o:${o.code}` }]),
    };
  }

  private outletMenu(o: Outlet, canSwitch: boolean): Screen {
    return {
      text: `🏪 ${o.name}\nPilih laporan:`,
      keyboard: [
        [
          { text: '📋 Kehadiran hari ini', data: `ah:${o.code}` },
          { text: '📊 Bulan ini', data: `am:${o.code}` },
        ],
        [
          { text: '☕ Jadwal istirahat', data: `br:${o.code}:t` },
          { text: '🗓 Besok', data: `br:${o.code}:b` },
        ],
        [
          { text: '🧾 Rekap istirahat hari ini', data: `rc:${o.code}` },
          { text: 'Bulan ini', data: `rm:${o.code}` },
        ],
        ...(canSwitch ? [[{ text: '🔁 Ganti cabang', data: 'm' }]] : []),
      ],
    };
  }

  private back(o: Outlet, refresh: string): Keyboard {
    return [
      [
        { text: '🔄 Muat ulang', data: refresh },
        { text: '⬅️ Kembali', data: `o:${o.code}` },
      ],
    ];
  }

  private async route(actor: AuthUser, data: string): Promise<{ screen: Screen; notice?: string }> {
    const [action, code, day, a, b] = data.split(':');
    if (action === 'm') return { screen: await this.home(actor) };
    const outlet = code ? await this.outletFor(actor, code) : null;
    if (!outlet) return { screen: await this.home(actor), notice: 'Cabang tidak tersedia untuk akun Anda.' };
    const canSwitch = actor.role !== UserRole.STORE_MANAGER;

    switch (action) {
      case 'o':
        return { screen: this.outletMenu(outlet, canSwitch) };
      case 'ah':
        return { screen: { text: await this.reports.attendanceToday(outlet), keyboard: this.back(outlet, data) } };
      case 'am':
        return { screen: { text: await this.reports.attendanceMonth(outlet), keyboard: this.back(outlet, data) } };
      case 'rc':
        return { screen: { text: await this.reports.breakRecapToday(outlet), keyboard: this.back(outlet, data) } };
      case 'rm':
        return { screen: { text: await this.reports.breakRecapMonth(outlet), keyboard: this.back(outlet, data) } };
      case 'br':
        return { screen: await this.rosterScreen(actor, outlet, day) };
      case 'bs':
        return { screen: await this.sessionScreen(actor, outlet, day, Number(a)) };
      case 'bg': {
        const ymd = this.dateOf(day);
        await this.roster.regenerate(actor, outlet.id, ymd);
        return { screen: await this.rosterScreen(actor, outlet, day), notice: 'Giliran dibagi ulang' };
      }
      case 'bm': {
        const ymd = this.dateOf(day);
        const view = await this.roster.get(actor, outlet.id, ymd);
        const slot = view.slots[Number(a)];
        const member = this.crewOf(view)[Number(b)];
        if (!slot || !member) return { screen: await this.rosterScreen(actor, outlet, day), notice: 'Jadwal sudah berubah, coba lagi.' };
        if (slot.crew.some((c) => c.employeeId === member.employeeId)) {
          return { screen: await this.sessionScreen(actor, outlet, day, Number(a)), notice: `${member.fullName} sudah di sesi ini` };
        }
        await this.roster.move(actor, outlet.id, ymd, member.employeeId, slot.start);
        return { screen: await this.sessionScreen(actor, outlet, day, Number(a)), notice: `${member.fullName} → ${slot.start}–${slot.end}` };
      }
      default:
        return { screen: this.outletMenu(outlet, canSwitch) };
    }
  }

  private dateOf(day: string | undefined) {
    const today = businessDateString();
    return day === 'b' ? addDays(today, 1) : today;
  }

  /** Semua kru di jadwal, urut nama: nomor urut ini yang dipakai tombol pindah. */
  private crewOf(view: RosterView) {
    return view.slots.flatMap((s) => s.crew).sort((x, y) => x.fullName.localeCompare(y.fullName, 'id'));
  }

  private rosterProblem(view: RosterView) {
    if (!view.enabled && view.slots.length === 0) {
      return 'Pembagian giliran istirahat belum aktif di cabang ini. Atur jendela istirahat di web admin: Cabang → Ubah → Istirahat.';
    }
    if (view.scheduleMissing) return 'Jadwal kru tanggal ini belum dibuat, jadi giliran belum bisa dibagi.';
    return null;
  }

  private async rosterScreen(actor: AuthUser, outlet: Outlet, day: string | undefined): Promise<Screen> {
    const ymd = this.dateOf(day);
    const d = day === 'b' ? 'b' : 't';
    const view = await this.roster.get(actor, outlet.id, ymd);
    const head = `☕ Jadwal istirahat · ${outlet.name} · ${d === 'b' ? 'Besok' : 'Hari ini'} ${dayLabel(ymd)}`;
    const problem = this.rosterProblem(view);
    if (problem) return { text: `${head}\n${problem}`, keyboard: this.back(outlet, `br:${outlet.code}:${d}`) };
    const lines = view.slots.map(
      (s) => `${s.start}–${s.end} (${s.crew.length})  ${s.crew.length ? s.crew.map((c) => `${c.fullName} (${c.position})`).join(', ') : '-'}`,
    );
    return {
      text: clip(`${head}\nSesi ${view.durationMins / 60 >= 1 && view.durationMins % 60 === 0 ? `${view.durationMins / 60} jam` : `${view.durationMins} menit`}\n\n${lines.join('\n')}\n\nTekan sebuah sesi untuk memilih siapa yang istirahat di sesi itu.`),
      keyboard: [
        ...view.slots.map((s, i) => [{ text: `Atur sesi ${s.start}–${s.end}`, data: `bs:${outlet.code}:${d}:${i}` }]),
        [{ text: '🔀 Bagi ulang otomatis', data: `bg:${outlet.code}:${d}` }],
        ...this.back(outlet, `br:${outlet.code}:${d}`),
      ],
    };
  }

  private async sessionScreen(actor: AuthUser, outlet: Outlet, day: string | undefined, index: number): Promise<Screen> {
    const ymd = this.dateOf(day);
    const d = day === 'b' ? 'b' : 't';
    const view = await this.roster.get(actor, outlet.id, ymd);
    const slot = view.slots[index];
    if (!slot || this.rosterProblem(view)) return this.rosterScreen(actor, outlet, day);
    const inSlot = new Set(slot.crew.map((c) => c.employeeId));
    const crew = this.crewOf(view);
    const buttons = crew.map((c, i) => ({ text: `${inSlot.has(c.employeeId) ? '✅ ' : ''}${c.fullName}`, data: `bm:${outlet.code}:${d}:${index}:${i}` }));
    const rows: Keyboard = [];
    for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
    return {
      text: clip(
        `☕ Sesi ${slot.start}–${slot.end} · ${outlet.name} · ${d === 'b' ? 'Besok' : 'Hari ini'} ${dayLabel(ymd)}\n` +
          `Istirahat di sesi ini (${slot.crew.length}): ${slot.crew.map((c) => c.fullName).join(', ') || '-'}\n\n` +
          'Tekan nama kru untuk memindahkannya ke sesi ini (✅ = sudah di sesi ini).',
      ),
      keyboard: [...rows, [{ text: '⬅️ Kembali ke jadwal', data: `br:${outlet.code}:${d}` }]],
    };
  }
}
