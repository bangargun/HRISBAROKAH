import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { OutletKind } from '@prisma/client';
import { randomInt } from 'crypto';
import { unlink } from 'fs/promises';
import { join } from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { PRIVATE_STORAGE_ROOT, savePrivateAudio } from '../../common/utils/attendance-photo.util';
import { businessDateString, businessDayRange, daysBetween, toDateOnly } from '../../common/utils/business-date.util';
import { headsOf } from '../../common/utils/outlet-head.util';
import { AuthUser, assertNotOwn, assertOutletAccess, scopedOutletId } from '../../common/utils/outlet-scope.util';
import { payrollMonthOf, payrollPeriod } from '../payroll/payroll.calculator';
import { PrayerScheduleService } from '../religion/prayer-schedule.service';
import { ReligionService } from '../religion/religion.service';
import { JUZ_COUNT, PAGES, juzOfPage, juzPages, pageParts } from './mushaf';
import { Prayer, duePrayers, prayerWindows, shareOf, targetJuzFor } from './worship.rules';

export const MUSLIM = 'Islam';
/** Halaman harus terbuka selama ini sebelum bisa ditandai selesai. */
const PAGE_MIN_SECONDS = 45;
const AUDIO_KEEP_DAYS = 30;
/** Tombol yang tertekan dua kali tidak langsung dianggap "sudah kembali". */
const DOUBLE_TAP_MS = 60_000;
/** Izin yang belum ditutup selama ini dianggap lupa menekan Kembali. */
const FORGOTTEN_MS = 90 * 60_000;
const DEFAULTS = { prayerMinutes: 15, fridayMinutes: 60, excuseMaxDays: 10 };
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const actorName = (u: AuthUser & { profile?: { fullName?: string } | null }) => u.profile?.fullName || u.username;

type PrayerOutlet = { id: string; payrollCutoffDay: number; prayerCityId: string | null; latitude: number; longitude: number };
type Period = { start: string; end: string };
export interface WorshipResult {
  quran: { target: number; targetFull: number; done: number; value: number | null };
  prayer: { recorded: number; due: number; overLimit: number; value: number | null };
}

@Injectable()
export class WorshipService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WorshipService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private prisma: PrismaService,
    private schedule: PrayerScheduleService,
    private religion: ReligionService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.dropOldAudio().catch((e) => this.logger.warn(`Rekaman lama gagal dihapus: ${(e as Error).message}`)), 60 * 60_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async dropOldAudio() {
    const old = await this.prisma.quranJuz.findMany({ where: { audioPath: { not: null }, recordedAt: { lt: new Date(Date.now() - AUDIO_KEEP_DAYS * 86_400_000) } }, take: 500 });
    for (const j of old) {
      await unlink(join(PRIVATE_STORAGE_ROOT, j.audioPath!)).catch(() => undefined);
      await this.prisma.quranJuz.update({ where: { id: j.id }, data: { audioPath: null } });
    }
  }

  private async limits() {
    return { ...DEFAULTS, ...(await this.prisma.crewKpiSetting.findUnique({ where: { id: 'default' }, select: { prayerMinutes: true, fridayMinutes: true, excuseMaxDays: true } })) };
  }

  private periodOf(cutoffDay: number, today = businessDateString()): Period {
    const { year, month } = payrollMonthOf(today, cutoffDay);
    return payrollPeriod(year, month, cutoffDay);
  }

  // ---------- Hitungan untuk KPI ----------

  /** Hasil Al-Qur'an dan shalat kru Muslim satu cabang dalam satu periode gaji, sampai hari ini. */
  async resultsFor(outlet: PrayerOutlet, employees: { id: string; religion: string | null; joinDate: Date }[], period: Period, now = new Date()): Promise<Map<string, WorshipResult>> {
    const crew = employees.filter((e) => e.religion === MUSLIM);
    const ids = crew.map((e) => e.id);
    const today = businessDateString(now);
    const to = today < period.end ? today : period.end;
    const out = new Map<string, WorshipResult>();
    if (!ids.length || to < period.start) return out;
    const dates = { gte: toDateOnly(period.start), lte: toDateOnly(to) };
    const [readers, juz, excuses, logs, attendance, limits] = await Promise.all([
      this.prisma.quranReader.findMany({ where: { employeeId: { in: ids } }, select: { employeeId: true, targetJuz: true } }),
      this.prisma.quranJuz.findMany({
        where: { employeeId: { in: ids }, recordedAt: { gte: businessDayRange(period.start).start, lt: businessDayRange(to).end }, OR: [{ review: null }, { review: 'OK' }] },
        select: { employeeId: true },
      }),
      this.prisma.worshipExcuse.findMany({ where: { employeeId: { in: ids }, date: dates } }),
      this.prisma.prayerLog.findMany({ where: { employeeId: { in: ids }, date: dates } }),
      this.prisma.attendance.findMany({
        where: { employeeId: { in: ids }, date: dates, clockInTime: { not: null } },
        select: { employeeId: true, date: true, clockInTime: true, clockOutTime: true, breaks: { select: { startBreak: true, endBreak: true } } },
      }),
      this.limits(),
    ]);
    const worked = [...new Set(attendance.map((a) => ymd(a.date)))].sort();
    const days = worked.length ? await this.schedule.forOutlet(outlet, worked) : null;
    const windowsOf = new Map((days ?? []).map((d) => [d.date, prayerWindows(d)]));
    const excused = new Set(excuses.map((x) => `${x.employeeId}|${ymd(x.date)}`));
    const periodDays = daysBetween(period.start, period.end) + 1;

    for (const e of crew) {
      const joined = businessDateString(e.joinDate);
      const from = joined > period.start ? joined : period.start;
      const excusedDays = excuses.filter((x) => x.employeeId === e.id && ymd(x.date) >= from).length;
      const targetFull = readers.find((r) => r.employeeId === e.id)?.targetJuz ?? JUZ_COUNT;
      const target = targetJuzFor(targetFull, daysBetween(from, to) + 1 - excusedDays, periodDays);
      const done = juz.filter((j) => j.employeeId === e.id).length;

      const mine = logs.filter((l) => l.employeeId === e.id && !excused.has(`${e.id}|${ymd(l.date)}`));
      // Izin yang tidak ditutup tidak dihitung tercatat, kecuali masih berjalan
      const valid = mine.filter((l) => l.returnedAt || now.getTime() - l.startedAt.getTime() < FORGOTTEN_MS);
      const recorded = new Set(valid.map((l) => `${ymd(l.date)}|${l.prayer}`));
      const due = new Set(recorded);
      for (const a of attendance) {
        const date = ymd(a.date);
        const windows = windowsOf.get(date);
        // Belum absen pulang: hari ini dihitung sampai sekarang, hari lampau dilewati karena jam pulangnya tidak diketahui
        const outAt = a.clockOutTime ?? (date === today ? now : null);
        if (a.employeeId !== e.id || !windows || !outAt || excused.has(`${e.id}|${date}`)) continue;
        const work = { in: a.clockInTime!, out: outAt, breaks: a.breaks.map((b) => ({ start: b.startBreak, end: b.endBreak })) };
        for (const p of duePrayers(windows, work, now)) due.add(`${date}|${p}`);
      }
      out.set(e.id, {
        quran: { target, targetFull, done, value: shareOf(done, target) },
        prayer: {
          recorded: recorded.size,
          due: due.size,
          overLimit: mine.filter((l) => l.returnedAt && l.returnedAt.getTime() - l.startedAt.getTime() > l.limitMins * 60_000).length,
          value: shareOf(recorded.size, due.size),
        },
      });
    }
    return out;
  }

  // ---------- Aplikasi kru ----------

  private async me(userId: string) {
    const me = await this.prisma.employeeProfile.findUnique({
      where: { userId },
      select: {
        id: true, religion: true, gender: true, joinDate: true,
        outlet: { select: { id: true, kind: true, payrollCutoffDay: true, prayerCityId: true, latitude: true, longitude: true } },
      },
    });
    if (!me) throw new ForbiddenException('Akun ini tidak terhubung ke data karyawan');
    return me;
  }

  private async muslim(userId: string) {
    const me = await this.me(userId);
    if (me.religion !== MUSLIM) throw new BadRequestException(me.religion ? 'Bagian ini untuk kru Muslim' : 'Agama Anda belum diisi. Minta HR melengkapi Data Karyawan.');
    return me;
  }

  async mine(userId: string) {
    const me = await this.me(userId);
    if (me.religion !== MUSLIM) return { applies: false, religionMissing: !me.religion };
    const period = this.periodOf(me.outlet.payrollCutoffDay);
    const today = businessDateString();
    const [result, reader, checks, excuses, limits, days, logs] = await Promise.all([
      this.resultsFor(me.outlet, [me], period).then((m) => m.get(me.id)!),
      this.prisma.quranReader.findUnique({ where: { employeeId: me.id } }),
      this.prisma.quranJuz.findMany({ where: { employeeId: me.id, recordedAt: null }, orderBy: { finishedAt: 'asc' } }),
      this.prisma.worshipExcuse.findMany({ where: { employeeId: me.id, date: { gte: toDateOnly(period.start), lte: toDateOnly(period.end) } } }),
      this.limits(),
      this.schedule.forOutlet(me.outlet, [today]),
      this.prisma.prayerLog.findMany({ where: { employeeId: me.id, date: toDateOnly(today) }, select: { prayer: true, startedAt: true, returnedAt: true } }),
    ]);
    const nextPage = reader?.nextPage ?? 1;
    const juz = juzOfPage(nextPage);
    return {
      applies: true,
      religionMissing: false,
      period,
      ...result,
      // Kantor: tombol Shalat ada di HP, bukan di tablet
      byPhone: me.outlet.kind === OutletKind.KANTOR,
      reading: { round: reader?.round ?? 1, nextPage, pages: PAGES, juz, juzPages: juzPages(juz), minSeconds: PAGE_MIN_SECONDS },
      today: days ? prayerWindows(days[0]).map((w) => ({ ...w, log: logs.find((l) => l.prayer === w.prayer) ?? null })) : null,
      checks: await Promise.all(checks.map((c) => this.checkText(c))),
      // Laki-laki tidak memerlukan pilihan ini
      excuse: me.gender === 'Laki-laki' ? null : { today: excuses.some((x) => ymd(x.date) === today), used: excuses.length, max: limits.excuseMaxDays },
    };
  }

  private async checkText(c: { id: string; juz: number; checkSurah: number; checkAyah: number }) {
    const s = await this.religion.surah(c.checkSurah);
    const ayah = (s.ayahs as unknown as { n: number; arab: string }[]).find((a) => a.n === c.checkAyah);
    return { id: c.id, juz: c.juz, surah: s.nameLatin, ayah: c.checkAyah, arab: ayah?.arab ?? '' };
  }

  /** Isi satu halaman mushaf; membuka halaman berikutnya memulai hitungan waktu bacanya. */
  async page(userId: string, page: number) {
    if (page < 1 || page > PAGES) throw new BadRequestException(`Halaman 1-${PAGES}`);
    const me = await this.muslim(userId);
    const reader = await this.prisma.quranReader.upsert({ where: { employeeId: me.id }, create: { employeeId: me.id }, update: {} });
    const parts = await Promise.all(
      pageParts(page).map(async (p) => {
        const s = await this.religion.surah(p.surah);
        return { surah: s.number, name: s.name, nameLatin: s.nameLatin, ayahs: (s.ayahs as unknown as { n: number }[]).filter((a) => a.n >= p.from && a.n <= p.to) };
      }),
    );
    // Setelah teksnya siap, supaya waktu memuat tidak dihitung sebagai waktu baca
    if (reader.nextPage === page) await this.prisma.quranReader.updateMany({ where: { employeeId: me.id, nextPage: page }, data: { openedAt: new Date() } });
    return { page, juz: juzOfPage(page), pages: PAGES, isNext: reader.nextPage === page, minSeconds: PAGE_MIN_SECONDS, parts };
  }

  async finishPage(userId: string, page: number) {
    const me = await this.muslim(userId);
    const juz = juzOfPage(page);
    const lastOfJuz = page === juzPages(juz).last;
    return this.prisma.$transaction(async (tx) => {
      const reader = await tx.quranReader.findUnique({ where: { employeeId: me.id } });
      const moved = await tx.quranReader.updateMany({
        where: { employeeId: me.id, nextPage: page, openedAt: { lte: new Date(Date.now() - PAGE_MIN_SECONDS * 1000) } },
        data: page === PAGES ? { nextPage: 1, round: { increment: 1 }, openedAt: null } : { nextPage: page + 1, openedAt: null },
      });
      if (!moved.count) {
        throw new BadRequestException(reader?.nextPage === page ? `Baca halaman ini sampai selesai dulu (minimal ${PAGE_MIN_SECONDS} detik)` : `Halaman berikutnya adalah halaman ${reader?.nextPage ?? 1}`);
      }
      if (lastOfJuz) {
        const { first, last } = juzPages(juz);
        const parts = pageParts(randomInt(first, last + 1));
        const part = parts[randomInt(parts.length)];
        await tx.quranJuz.create({ data: { employeeId: me.id, round: reader!.round, juz, checkSurah: part.surah, checkAyah: randomInt(part.from, part.to + 1) } });
      }
      return { nextPage: page === PAGES ? 1 : page + 1, juzDone: lastOfJuz ? juz : null };
    });
  }

  async record(userId: string, id: string, audioBase64: string) {
    const me = await this.muslim(userId);
    if (!(await this.prisma.quranJuz.count({ where: { id, employeeId: me.id, recordedAt: null } }))) throw new NotFoundException('Rekaman untuk juz ini sudah dikirim atau tidak ditemukan');
    const audioPath = await savePrivateAudio(join('quran', me.id), audioBase64);
    const saved = await this.prisma.quranJuz.updateMany({ where: { id, employeeId: me.id, recordedAt: null }, data: { audioPath, recordedAt: new Date() } });
    if (!saved.count) await unlink(join(PRIVATE_STORAGE_ROOT, audioPath)).catch(() => undefined);
    return { ok: true };
  }

  /** Berhalangan hari ini. Tidak pernah tampil di layar admin; admin hanya melihat target yang sudah disesuaikan. */
  async setExcuse(userId: string, on: boolean) {
    const me = await this.muslim(userId);
    if (me.gender === 'Laki-laki') throw new BadRequestException('Pilihan ini tidak tersedia');
    const key = { employeeId: me.id, date: toDateOnly(businessDateString()) };
    if (!on) {
      await this.prisma.worshipExcuse.deleteMany({ where: key });
      return { ok: true };
    }
    const period = this.periodOf(me.outlet.payrollCutoffDay);
    const [used, { excuseMaxDays }] = await Promise.all([
      this.prisma.worshipExcuse.count({ where: { employeeId: me.id, date: { gte: toDateOnly(period.start), lt: key.date } } }),
      this.limits(),
    ]);
    if (used >= excuseMaxDays) throw new BadRequestException(`Paling banyak ${excuseMaxDays} hari per periode gaji`);
    await this.prisma.worshipExcuse.upsert({ where: { employeeId_date: key }, create: key, update: {} });
    return { ok: true };
  }

  /** Staf Kantor tidak punya tablet, jadi menekan tombol Shalat di HP. */
  async tapMine(userId: string) {
    const me = await this.prisma.employeeProfile.findUnique({ where: { userId }, select: { id: true, outletId: true, outlet: { select: { kind: true } } } });
    if (me?.outlet.kind !== OutletKind.KANTOR) throw new ForbiddenException('Catat shalat di tablet cabang');
    return this.tapPrayer(me.id, me.outletId);
  }

  // ---------- Tablet cabang ----------

  /** Tombol Shalat di tablet: mencatat mulai, atau kembali bila izinnya masih berjalan. */
  async tapPrayer(employeeId: string, outletId: string, now = new Date()) {
    const me = await this.prisma.employeeProfile.findUniqueOrThrow({
      where: { id: employeeId },
      select: {
        religion: true, gender: true,
        attendances: { where: { clockInTime: { not: null, gte: new Date(now.getTime() - 16 * 3_600_000) }, clockOutTime: null }, take: 1, select: { id: true } },
      },
    });
    if (me.religion !== MUSLIM) throw new BadRequestException(me.religion ? 'Catatan shalat hanya untuk kru Muslim' : 'Agama belum diisi. Minta HR melengkapi Data Karyawan.');
    if (!me.attendances.length) throw new BadRequestException('Absen masuk dulu sebelum mencatat shalat');
    const outlet = await this.prisma.outlet.findUniqueOrThrow({ where: { id: outletId }, select: { prayerCityId: true, latitude: true, longitude: true } });
    const view = (l: { prayer: string; startedAt: Date; returnedAt: Date | null; limitMins: number }) => ({
      state: l.returnedAt ? ('RETURNED' as const) : ('STARTED' as const),
      prayer: l.prayer,
      limitMins: l.limitMins,
      backBy: new Date(l.startedAt.getTime() + l.limitMins * 60_000),
      minutes: l.returnedAt ? Math.round((l.returnedAt.getTime() - l.startedAt.getTime()) / 60_000) : null,
    });
    const open = await this.prisma.prayerLog.findFirst({ where: { employeeId, returnedAt: null, startedAt: { gte: new Date(now.getTime() - FORGOTTEN_MS) } }, orderBy: { startedAt: 'desc' } });
    if (open) {
      if (now.getTime() - open.startedAt.getTime() < DOUBLE_TAP_MS) return view(open);
      return view(await this.prisma.prayerLog.update({ where: { id: open.id }, data: { returnedAt: now } }));
    }
    const date = businessDateString(now);
    const days = await this.schedule.forOutlet(outlet, [date]);
    if (!days) throw new BadRequestException('Jadwal shalat cabang ini belum diatur. Minta HR mengisinya di menu Cabang.');
    const current = prayerWindows(days[0]).find((w) => now >= w.start && now < w.end);
    if (!current) throw new BadRequestException('Sekarang belum masuk waktu shalat');
    const { prayerMinutes, fridayMinutes } = await this.limits();
    const friday = toDateOnly(date).getUTCDay() === 5 && current.prayer === 'dzuhur' && me.gender !== 'Perempuan';
    const key = { employeeId, date: toDateOnly(date), prayer: current.prayer as Prayer };
    const existing = await this.prisma.prayerLog.findUnique({ where: { employeeId_date_prayer: key } });
    if (existing) throw new BadRequestException('Shalat ini sudah tercatat');
    return view(await this.prisma.prayerLog.create({ data: { ...key, outletId, startedAt: now, limitMins: friday ? fridayMinutes : prayerMinutes } }));
  }

  // ---------- Kepala Cabang / HR ----------

  async overview(actor: AuthUser, requested?: string) {
    const scope = scopedOutletId(actor, requested);
    const outlets = await this.prisma.outlet.findMany({
      where: { isActive: true, kind: OutletKind.RESTO, ...(scope && { id: scope }) },
      select: { id: true, name: true, payrollCutoffDay: true, prayerCityId: true, latitude: true, longitude: true },
      orderBy: { name: 'asc' },
    });
    const heads = await headsOf(this.prisma, outlets.map((o) => o.id));
    const perOutlet = await Promise.all(
      outlets.map(async (o) => {
        const crew = await this.prisma.employeeProfile.findMany({
          where: { outletId: o.id, user: { isActive: true }, id: { notIn: (heads.get(o.id) ?? []).map((h) => h.id) } },
          select: { id: true, fullName: true, religion: true, joinDate: true, position: { select: { title: true } } },
          orderBy: { fullName: 'asc' },
        });
        const results = await this.resultsFor(o, crew, this.periodOf(o.payrollCutoffDay));
        return {
          rows: crew.filter((e) => results.has(e.id)).map((e) => ({ id: e.id, fullName: e.fullName, position: e.position?.title ?? '', outletId: o.id, outlet: o.name, ...results.get(e.id)! })),
          religionMissing: crew.filter((e) => !e.religion).map((e) => ({ id: e.id, fullName: e.fullName, outlet: o.name })),
        };
      }),
    );
    const recordings = await this.prisma.quranJuz.findMany({
      where: { audioPath: { not: null }, employee: { outletId: { in: outlets.map((o) => o.id) } } },
      select: {
        id: true, juz: true, checkSurah: true, checkAyah: true, recordedAt: true, review: true, reviewByName: true,
        employee: { select: { fullName: true, outlet: { select: { name: true } } } },
      },
      orderBy: { recordedAt: 'desc' },
      take: 200,
    });
    const surahs = recordings.length ? new Map((await this.religion.surahs()).map((s) => [s.number, s.nameLatin])) : new Map<number, string>();
    return {
      rows: perOutlet.flatMap((o) => o.rows),
      religionMissing: perOutlet.flatMap((o) => o.religionMissing),
      recordings: recordings.map(({ employee, checkSurah, ...r }) => ({ ...r, surah: surahs.get(checkSurah) ?? `Surah ${checkSurah}`, fullName: employee.fullName, outlet: employee.outlet.name })),
    };
  }

  private async recordingOrThrow(actor: AuthUser, id: string) {
    const j = await this.prisma.quranJuz.findUnique({ where: { id }, include: { employee: { select: { outletId: true, userId: true } } } });
    if (!j) throw new NotFoundException('Rekaman tidak ditemukan');
    assertOutletAccess(actor, j.employee.outletId, 'Anda hanya bisa mendengar rekaman kru cabang Anda');
    return j;
  }

  async audio(actor: AuthUser, id: string) {
    const j = await this.recordingOrThrow(actor, id);
    if (!j.audioPath) throw new NotFoundException('Rekaman ini sudah dihapus');
    return { file: join(PRIVATE_STORAGE_ROOT, j.audioPath) };
  }

  async review(actor: AuthUser, id: string, ok: boolean) {
    const j = await this.recordingOrThrow(actor, id);
    assertNotOwn(actor, j.employee.userId, 'Anda tidak bisa menilai rekaman sendiri');
    if (!j.recordedAt) throw new BadRequestException('Juz ini belum direkam');
    await this.prisma.quranJuz.update({ where: { id }, data: { review: ok ? 'OK' : 'REJECTED', reviewedAt: new Date(), reviewByName: actorName(actor) } });
    return { ok: true };
  }

  async setTarget(actor: AuthUser, employeeId: string, targetJuz: number) {
    const e = await this.prisma.employeeProfile.findUnique({ where: { id: employeeId }, select: { outletId: true, userId: true, religion: true } });
    if (!e || e.religion !== MUSLIM) throw new NotFoundException('Kru tidak ditemukan');
    assertOutletAccess(actor, e.outletId, 'Anda hanya bisa mengatur target kru cabang Anda');
    assertNotOwn(actor, e.userId, 'Anda tidak bisa mengatur target sendiri');
    const data = { targetJuz, targetBy: actorName(actor) };
    await this.prisma.quranReader.upsert({ where: { employeeId }, create: { employeeId, ...data }, update: data });
    return { ok: true };
  }
}
