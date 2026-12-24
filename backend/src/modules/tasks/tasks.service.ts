import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { OutletKind, Prisma, UserRole } from '@prisma/client';
import { unlink } from 'fs/promises';
import { join } from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { UPLOADS_ROOT, decodePhoto, savePublicPhoto } from '../../common/utils/attendance-photo.util';
import { awayDays } from '../../common/utils/away-days.util';
import { addDays, businessDateString, parseDateParam, toDateOnly } from '../../common/utils/business-date.util';
import { calculateDistanceInMeters } from '../../common/utils/geofence.util';
import { headsOf } from '../../common/utils/outlet-head.util';
import { AuthUser, OutletFilter, assertNotOwn, assertOutletAccess, scopedOutletId } from '../../common/utils/outlet-scope.util';
import { dayTypeFor, holidaysBetween } from '../../common/utils/work-hours.util';
import { DAILY_REPORT_CHECKLIST } from '../daily-reports/daily-report.checklist';
import { payrollMonthOf, payrollPeriod } from '../payroll/payroll.calculator';
import { defaultTaskTypes } from './task.defaults';
import { closesAt, dueAtFor, nextInRotation, tallyTasks, taskState } from './task.rules';
import { Audience, RateTaskDto, RetakeTaskDto, SaveTaskPlanDto, SaveTaskTypeDto, SubmitTaskDto, TaskQueryDto } from './tasks.dto';

/** Tugas kru boleh diurus Kepala Cabang; tugas Kepala Cabang hanya oleh SPV ke atas. */
const MANAGERS: Record<Audience, UserRole[]> = {
  CREW: [UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER],
  HEAD: [UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER],
};
const TYPE_EDITORS: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER];
const ROTATION_SLOT = 'ROTASI';
const RETAKE_HOURS = 2;
/** Laporan yang belum dinilai selama ini ditampilkan ke SPV. */
const RATE_WITHIN_DAYS = 2;
const PHOTO_KEEP_DAYS = 90;
const DEFAULT_RADIUS_M = 100;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const actorName = (u: AuthUser & { profile?: { fullName?: string } | null }) => u.profile?.fullName || u.username;

const INCLUDE = {
  type: { select: { score5: true, score3: true, score1: true, needsBefore: true, proof: true, lateGraceMins: true, exampleUrl: true } },
  outlet: { select: { id: true, name: true } },
  assignee: { select: { id: true, fullName: true, userId: true, position: { select: { title: true } } } },
} satisfies Prisma.TaskInclude;
type TaskRow = Prisma.TaskGetPayload<{ include: typeof INCLUDE }>;
const times = (t: Pick<TaskRow, 'dueAt' | 'submittedAt' | 'score' | 'retakeDueAt' | 'retakeDoneAt' | 'cancelledAt'> & { type: { lateGraceMins: number } | null }) => ({ ...t, graceMins: t.type?.lateGraceMins ?? 0 });

@Injectable()
export class TasksService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TasksService.name);
  private timer?: NodeJS.Timeout;

  constructor(private prisma: PrismaService) {}

  onModuleInit() {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), 60 * 60_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    try {
      await this.ensure();
      await this.dropOldPhotos();
    } catch (err) {
      this.logger.warn(`Tugas harian gagal disiapkan: ${(err as Error).message}`);
    }
  }

  // ---------- Pustaka jenis tugas ----------

  async types(audience: Audience, all = false) {
    if (!(await this.prisma.taskType.count())) await this.prisma.taskType.createMany({ data: defaultTaskTypes() });
    return this.prisma.taskType.findMany({ where: { audience, ...(!all && { isActive: true }) }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
  }

  async saveType(actor: AuthUser, dto: SaveTaskTypeDto, id?: string) {
    if (!TYPE_EDITORS.includes(actor.role)) throw new ForbiddenException('Jenis tugas diatur oleh HR atau SPV');
    const { exampleBase64, ...data } = dto;
    if (id && !(await this.prisma.taskType.count({ where: { id, audience: dto.audience } }))) throw new NotFoundException('Jenis tugas tidak ditemukan');
    const exampleUrl = exampleBase64 ? await savePublicPhoto('task-examples', decodePhoto(exampleBase64, 'Contoh foto')) : undefined;
    if (id) return this.prisma.taskType.update({ where: { id }, data: { ...data, exampleUrl } });
    const sortOrder = await this.prisma.taskType.count({ where: { audience: dto.audience } });
    return this.prisma.taskType.create({ data: { ...data, exampleUrl, sortOrder } });
  }

  // ---------- Pemberian tugas ----------

  private assertManager(actor: AuthUser, audience: Audience, outletId: string) {
    if (!MANAGERS[audience].includes(actor.role)) {
      throw new ForbiddenException(audience === 'HEAD' ? 'Tugas Kepala Cabang diurus oleh SPV' : 'Tugas kru diurus oleh Kepala Cabang');
    }
    assertOutletAccess(actor, outletId, 'Anda hanya bisa mengurus tugas cabang Anda');
  }

  async plans(actor: AuthUser, q: TaskQueryDto) {
    const outletId = scopedOutletId(actor, q.outletId);
    const rows = await this.prisma.taskPlan.findMany({
      where: { audience: q.audience, isActive: true, ...(outletId && { outletId }), OR: [{ endDate: null }, { endDate: { gte: toDateOnly(businessDateString()) } }] },
      include: { outlet: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const names = new Map(
      (await this.prisma.employeeProfile.findMany({ where: { id: { in: rows.flatMap((r) => r.employeeIds) } }, select: { id: true, fullName: true } })).map((e) => [e.id, e.fullName]),
    );
    return rows.map((r) => ({ ...r, startDate: ymd(r.startDate), endDate: r.endDate && ymd(r.endDate), employees: r.employeeIds.map((id) => names.get(id) ?? '(sudah dihapus)') }));
  }

  async createPlan(actor: AuthUser, dto: SaveTaskPlanDto) {
    this.assertManager(actor, dto.audience, dto.outletId);
    const outlet = await this.prisma.outlet.findUnique({ where: { id: dto.outletId } });
    if (!outlet?.isActive) throw new BadRequestException('Cabang tidak ditemukan atau nonaktif');
    const type = dto.typeId ? await this.prisma.taskType.findFirst({ where: { id: dto.typeId, audience: dto.audience, isActive: true } }) : null;
    if (dto.typeId && !type) throw new BadRequestException('Jenis tugas tidak ditemukan');
    const title = type?.name ?? dto.title;
    const photoGuide = type?.photoGuide ?? dto.photoGuide;
    if (!title) throw new BadRequestException('Nama tugas wajib diisi');
    if (!photoGuide) throw new BadRequestException('Petunjuk foto wajib diisi, supaya jelas foto apa yang diminta');
    const today = businessDateString();
    if (parseDateParam(dto.startDate) < today) throw new BadRequestException('Tanggal mulai tidak boleh sudah lewat');
    if (dto.due === 'REPORT' && type?.proof !== 'DAILY_REPORT') throw new BadRequestException('Isi jam batas waktu');
    if (dto.due === 'TIME' && !dto.dueTime) throw new BadRequestException('Isi jam batas waktu');
    if ((dto.due === 'OPEN' && !outlet.weekdayOpen) || (dto.due === 'CLOSE' && !outlet.weekdayClose)) {
      throw new BadRequestException(`Jam ${dto.due === 'OPEN' ? 'buka' : 'tutup'} ${outlet.name} belum diisi. Lengkapi di menu Cabang.`);
    }
    const heads = (await headsOf(this.prisma, [outlet.id])).get(outlet.id) ?? [];
    let employeeIds: string[] = [];
    if (dto.audience === 'HEAD') {
      if (!heads.length) throw new BadRequestException(`${outlet.name} belum punya Kepala Cabang`);
    } else {
      employeeIds = [...new Set(dto.employeeIds ?? [])];
      if (!employeeIds.length) throw new BadRequestException('Pilih minimal satu kru');
      const known = await this.prisma.employeeProfile.count({ where: { id: { in: employeeIds, notIn: heads.map((h) => h.id) }, outletId: outlet.id, user: { isActive: true } } });
      if (known !== employeeIds.length) throw new BadRequestException('Penerima harus kru aktif di cabang ini');
    }
    const plan = await this.prisma.taskPlan.create({
      data: {
        audience: dto.audience, typeId: type?.id ?? null, title, photoGuide, outletId: outlet.id, employeeIds,
        rotate: dto.audience === 'CREW' && !!dto.rotate && employeeIds.length > 1,
        weekdays: dto.once ? [] : [...new Set(dto.weekdays ?? [])].sort(),
        due: dto.due, dueTime: dto.due === 'TIME' ? dto.dueTime : null,
        startDate: toDateOnly(dto.startDate), endDate: dto.once ? toDateOnly(dto.startDate) : null,
        createdById: actor.id, createdByName: actorName(actor),
      },
    });
    await this.ensure(outlet.id);
    return { id: plan.id, createdToday: await this.prisma.task.count({ where: { planId: plan.id } }) };
  }

  /** Hentikan tugas berulang; tugas yang sudah dibuat tetap ada. */
  async stopPlan(actor: AuthUser, id: string) {
    const plan = await this.prisma.taskPlan.findUnique({ where: { id } });
    if (!plan) throw new NotFoundException('Tugas berulang tidak ditemukan');
    this.assertManager(actor, plan.audience as Audience, plan.outletId);
    await this.prisma.taskPlan.update({ where: { id }, data: { isActive: false } });
    return { ok: true };
  }

  /**
   * Buat baris tugas hari ini dan kemarin (bila server sempat mati) dari semua pemberian tugas.
   * Aman diulang dan dipanggil bersamaan: satu baris per tugas, tanggal, dan penerima.
   */
  async ensure(outletId?: string, today = businessDateString()) {
    const from = addDays(today, -1);
    const plans = await this.prisma.taskPlan.findMany({
      where: {
        isActive: true, startDate: { lte: toDateOnly(today) }, OR: [{ endDate: null }, { endDate: { gte: toDateOnly(from) } }],
        ...(outletId && { outletId }), outlet: { isActive: true },
      },
      include: { outlet: true },
    });
    if (plans.length) {
      const outletIds = [...new Set(plans.map((p) => p.outletId))];
      const [heads, holidays, existing, roster] = await Promise.all([
        headsOf(this.prisma, outletIds),
        holidaysBetween(this.prisma, from, today),
        this.prisma.task.findMany({ where: { planId: { in: plans.map((p) => p.id) }, date: { gte: toDateOnly(from) } }, select: { planId: true, date: true, slot: true } }),
        this.prisma.shiftSchedule.findMany({ where: { date: { gte: toDateOnly(from), lte: toDateOnly(today) }, employee: { outletId: { in: outletIds } } }, select: { employeeId: true, date: true, employee: { select: { outletId: true } } } }),
      ]);
      const wanted = [...new Set(plans.flatMap((p) => (p.audience === 'HEAD' ? (heads.get(p.outletId) ?? []).map((h) => h.id) : p.employeeIds)))];
      const [away, active] = await Promise.all([
        awayDays(this.prisma, wanted, from, today),
        this.prisma.employeeProfile.findMany({ where: { id: { in: wanted }, user: { isActive: true } }, select: { id: true, outletId: true } }),
      ]);
      const outletOf = new Map(active.map((e) => [e.id, e.outletId]));
      const scheduled = new Set(roster.map((r) => `${r.employeeId}|${ymd(r.date)}`));
      const rostered = new Set(roster.map((r) => `${r.employee.outletId}|${ymd(r.date)}`));
      const have = new Set(existing.map((t) => `${t.planId}|${ymd(t.date)}|${t.slot}`));
      for (const date of [from, today]) {
        const dayType = dayTypeFor(date, holidays);
        for (const p of plans) {
          if (date < ymd(p.startDate) || (p.endDate && date > ymd(p.endDate))) continue;
          if (p.weekdays.length && !p.weekdays.includes(toDateOnly(date).getUTCDay())) continue;
          const o = p.outlet;
          // Jam akhir pekan / libur yang kosong memakai jam hari biasa
          const hours = {
            open: (dayType === 'HOLIDAY' ? o.holidayOpen : dayType === 'WEEKEND' ? o.weekendOpen : null) ?? o.weekdayOpen,
            close: (dayType === 'HOLIDAY' ? o.holidayClose : dayType === 'WEEKEND' ? o.weekendClose : null) ?? o.weekdayClose,
          };
          const dueAt = dueAtFor(p.due, p.dueTime, hours, date);
          // Batas yang sudah lewat saat tugas dibuat tidak bisa dipenuhi, jadi mulai kesempatan berikutnya
          if (!dueAt || dueAt <= p.createdAt) continue;
          const canWork = (id: string) =>
            outletOf.get(id) === p.outletId && !away.has(`${id}|${date}`) && (!rostered.has(`${p.outletId}|${date}`) || scheduled.has(`${id}|${date}`));
          const make = (slot: string, assigneeId: string) =>
            this.prisma.task.createMany({
              data: { audience: p.audience, planId: p.id, slot, typeId: p.typeId, title: p.title, photoGuide: p.photoGuide, outletId: p.outletId, assigneeId, date: toDateOnly(date), dueAt },
              skipDuplicates: true,
            });
          if (p.rotate) {
            if (have.has(`${p.id}|${date}|${ROTATION_SLOT}`)) continue;
            const last = await this.prisma.task.findFirst({ where: { planId: p.id, date: { lt: toDateOnly(date) } }, orderBy: { date: 'desc' }, select: { assigneeId: true } });
            const id = nextInRotation(p.employeeIds, last?.assigneeId ?? null, canWork);
            if (id) await make(ROTATION_SLOT, id);
          } else {
            const ids = p.audience === 'HEAD' ? (heads.get(p.outletId) ?? []).map((h) => h.id) : p.employeeIds;
            for (const id of ids) if (!have.has(`${p.id}|${date}|${id}`) && canWork(id)) await make(id, id);
          }
        }
      }
    }
    await this.syncDailyReports(outletId, from);
  }

  /** Tugas "Laporan harian lengkap" dianggap terkirim begitu foto Laporan Harian tanggal itu ada. */
  private async syncDailyReports(outletId: string | undefined, from: string) {
    const open = await this.prisma.task.findMany({
      where: { type: { proof: 'DAILY_REPORT' }, submittedAt: null, cancelledAt: null, date: { gte: toDateOnly(from) }, ...(outletId && { outletId }) },
      select: { id: true, outletId: true, date: true, dueAt: true },
    });
    for (const t of open) {
      const first = await this.prisma.dailyReportPhoto.findFirst({ where: { outletId: t.outletId, date: t.date }, orderBy: { submittedAt: 'asc' }, select: { submittedAt: true } });
      if (first && first.submittedAt <= t.dueAt) await this.prisma.task.updateMany({ where: { id: t.id, submittedAt: null }, data: { submittedAt: first.submittedAt } });
    }
  }

  private async dropOldPhotos() {
    const old = await this.prisma.task.findMany({
      where: { date: { lt: toDateOnly(addDays(businessDateString(), -PHOTO_KEEP_DAYS)) }, photosGoneAt: null, OR: [{ photoUrl: { not: null } }, { beforePhotoUrl: { not: null } }] },
      select: { id: true, photoUrl: true, beforePhotoUrl: true },
      take: 500,
    });
    for (const t of old) {
      await this.removeFiles(t.photoUrl, t.beforePhotoUrl);
      await this.prisma.task.update({ where: { id: t.id }, data: { photoUrl: null, beforePhotoUrl: null, photosGoneAt: new Date() } });
    }
  }

  private async removeFiles(...urls: (string | null)[]) {
    for (const u of urls) {
      if (u?.startsWith('/uploads/tasks/')) await unlink(join(UPLOADS_ROOT, u.slice('/uploads/'.length))).catch(() => undefined);
    }
  }

  // ---------- Penilaian ----------

  private async view(rows: TaskRow[], now = new Date()) {
    const reports = rows.filter((t) => t.type?.proof === 'DAILY_REPORT');
    const photos = reports.length
      ? await this.prisma.dailyReportPhoto.findMany({
          where: { OR: reports.map((t) => ({ outletId: t.outletId, date: t.date })) },
          select: { outletId: true, date: true, photoUrl: true },
        })
      : [];
    return rows.map((t) => {
      const { assignee, retakeDoneAt, slot, planId, photosGoneAt, ...rest } = t;
      const mine = photos.filter((p) => p.outletId === t.outletId && +p.date === +t.date).map((p) => p.photoUrl);
      return {
        ...rest,
        date: ymd(t.date),
        state: taskState(times(t), now),
        closesAt: closesAt(times(t)),
        photosDeleted: !!photosGoneAt,
        assignee: { id: assignee.id, fullName: assignee.fullName, position: assignee.position?.title ?? '' },
        // Foto Laporan Harian sebagai bukti, tanpa memotret dua kali
        report: t.type?.proof === 'DAILY_REPORT' ? { photos: mine, total: DAILY_REPORT_CHECKLIST.length } : null,
      };
    });
  }

  async board(actor: AuthUser, q: TaskQueryDto) {
    const outletId = scopedOutletId(actor, q.outletId);
    await this.ensure(typeof outletId === 'string' ? outletId : undefined);
    const date = q.date ? parseDateParam(q.date) : businessDateString();
    const where = { audience: q.audience, cancelledAt: null, ...(outletId && { outletId }) };
    const [day, waiting] = await Promise.all([
      this.prisma.task.findMany({ where: { ...where, date: toDateOnly(date) }, include: INCLUDE, orderBy: [{ dueAt: 'asc' }, { title: 'asc' }] }),
      this.prisma.task.findMany({ where: { ...where, submittedAt: { not: null }, score: null }, include: INCLUDE, orderBy: { submittedAt: 'asc' }, take: 200 }),
    ]);
    return {
      date,
      canManage: MANAGERS[q.audience].includes(actor.role),
      tasks: await this.view(day),
      waiting: (await this.view(waiting)).filter((t) => t.state === 'WAITING'),
    };
  }

  /** Beban tugas periode gaji berjalan per orang, agar pembagiannya adil. */
  async load(actor: AuthUser, q: TaskQueryDto) {
    const scope = scopedOutletId(actor, q.outletId);
    const outlets = await this.prisma.outlet.findMany({ where: { isActive: true, kind: OutletKind.RESTO, ...(scope && { id: scope }) }, select: { id: true, name: true, payrollCutoffDay: true } });
    const today = businessDateString();
    const heads = await headsOf(this.prisma, outlets.map((o) => o.id));
    const rows = await Promise.all(
      outlets.map(async (o) => {
        const { year, month } = payrollMonthOf(today, o.payrollCutoffDay);
        const period = payrollPeriod(year, month, o.payrollCutoffDay);
        const headIds = (heads.get(o.id) ?? []).map((h) => h.id);
        const people = await this.prisma.employeeProfile.findMany({
          where: q.audience === 'HEAD' ? { id: { in: headIds } } : { outletId: o.id, id: { notIn: headIds }, user: { isActive: true } },
          select: { id: true, fullName: true, position: { select: { title: true } } }, orderBy: { fullName: 'asc' },
        });
        const tally = await this.tallyFor(q.audience, period.start, today < period.end ? today : period.end, { employeeIds: people.map((p) => p.id) });
        return people.map((p) => ({ id: p.id, fullName: p.fullName, position: p.position?.title ?? '', outletId: o.id, outlet: o.name, period, given: 0, rated: 0, missed: 0, waiting: 0, average: null as number | null, ...tally.get(p.id) }));
      }),
    );
    return rows.flat();
  }

  /** Hitungan tugas per orang dalam rentang; yang tidak dilaporkan hanya dihitung bila orangnya absen masuk hari itu. */
  async tallyFor(audience: Audience, from: string, to: string, of: { employeeIds?: string[]; outletIds?: string[] }) {
    const range = { gte: toDateOnly(from), lte: toDateOnly(to) };
    const tasks = await this.prisma.task.findMany({
      where: { audience, date: range, cancelledAt: null, ...(of.employeeIds && { assigneeId: { in: of.employeeIds } }), ...(of.outletIds && { outletId: { in: of.outletIds } }) },
      select: { assigneeId: true, date: true, dueAt: true, submittedAt: true, score: true, retakeDueAt: true, retakeDoneAt: true, cancelledAt: true, type: { select: { lateGraceMins: true } } },
    });
    const attendance = await this.prisma.attendance.findMany({ where: { employeeId: { in: [...new Set(tasks.map((t) => t.assigneeId))] }, date: range, clockInTime: { not: null } }, select: { employeeId: true, date: true } });
    const present = new Set(attendance.map((a) => `${a.employeeId}|${ymd(a.date)}`));
    const now = new Date();
    const by = new Map<string, Parameters<typeof tallyTasks>[0]>();
    for (const t of tasks) {
      const list = by.get(t.assigneeId) ?? [];
      list.push({ state: taskState(times(t), now), score: t.score, present: present.has(`${t.assigneeId}|${ymd(t.date)}`) });
      by.set(t.assigneeId, list);
    }
    return new Map([...by].map(([id, rows]) => [id, { given: rows.length, ...tallyTasks(rows) }]));
  }

  /** Nilai tugas Kepala Cabang (0-100) di cabang-cabang ini, siapa pun yang menjabat; null bila belum ada. */
  async headTaskScore(outletIds: string[], from: string, to: string) {
    const rows = [...(await this.tallyFor('HEAD', from, to, { outletIds })).values()].filter((r) => r.value !== null);
    const counted = rows.reduce((n, r) => n + r.counted, 0);
    return counted ? Math.round((rows.reduce((n, r) => n + r.value! * r.counted, 0) / counted) * 10) / 10 : null;
  }

  private async forRating(actor: AuthUser, id: string) {
    const t = await this.prisma.task.findUnique({ where: { id }, include: INCLUDE });
    if (!t || t.cancelledAt) throw new NotFoundException('Tugas tidak ditemukan');
    this.assertManager(actor, t.audience as Audience, t.outletId);
    return t;
  }

  async rate(actor: AuthUser, id: string, dto: RateTaskDto) {
    const t = await this.forRating(actor, id);
    assertNotOwn(actor, t.assignee.userId, 'Anda tidak bisa menilai tugas sendiri');
    if (!t.submittedAt) throw new BadRequestException('Tugas ini belum dilaporkan');
    if (t.late && dto.score > 1) throw new BadRequestException('Laporan terlambat: nilainya paling tinggi 1');
    const saved = await this.prisma.task.update({ where: { id }, data: { score: dto.score, reviewNote: dto.note || null, ratedAt: new Date(), ratedByName: actorName(actor) }, include: INCLUDE });
    return (await this.view([saved]))[0];
  }

  async retake(actor: AuthUser, id: string, dto: RetakeTaskDto) {
    const t = await this.forRating(actor, id);
    if (t.type?.proof === 'DAILY_REPORT') throw new BadRequestException('Foto Laporan Harian diganti dari layar Laporan Harian');
    const saved = await this.prisma.task.updateMany({
      where: { id, submittedAt: { not: null }, score: null, retakeDueAt: null },
      data: { retakeDueAt: new Date(Date.now() + RETAKE_HOURS * 3_600_000), retakeNote: dto.note },
    });
    if (!saved.count) throw new ConflictException('Foto ulang hanya bisa diminta sekali, sebelum dinilai');
    return { ok: true };
  }

  /** Batalkan tugas yang masih terbuka. Yang sudah lewat tidak bisa, agar nilai 0 tidak dihapus diam-diam. */
  async cancel(actor: AuthUser, id: string) {
    const t = await this.forRating(actor, id);
    if (taskState(times(t)) !== 'OPEN') throw new BadRequestException('Hanya tugas yang belum lewat batas dan belum dilaporkan yang bisa dibatalkan');
    await this.prisma.task.updateMany({ where: { id, submittedAt: null }, data: { cancelledAt: new Date() } });
    return { ok: true };
  }

  /** Laporan yang sudah lebih dari 2 hari belum dinilai, per cabang (untuk Dasbor). */
  async overdue(actor: AuthUser) {
    const outletId: OutletFilter = scopedOutletId(actor);
    const rows = await this.prisma.task.groupBy({
      by: ['outletId', 'audience'],
      where: { submittedAt: { lt: new Date(Date.now() - RATE_WITHIN_DAYS * 86_400_000) }, score: null, cancelledAt: null, ...(outletId && { outletId }) },
      _count: { _all: true },
    });
    const names = new Map((await this.prisma.outlet.findMany({ where: { id: { in: rows.map((r) => r.outletId) } }, select: { id: true, name: true } })).map((o) => [o.id, o.name]));
    return rows.map((r) => ({ outletId: r.outletId, outlet: names.get(r.outletId) ?? '', audience: r.audience, count: r._count._all }));
  }

  // ---------- Aplikasi kru ----------

  private async me(userId: string) {
    const me = await this.prisma.employeeProfile.findUnique({ where: { userId }, select: { id: true, outletId: true, outlet: { select: { payrollCutoffDay: true } } } });
    if (!me) throw new ForbiddenException('Akun ini tidak terhubung ke data karyawan');
    return me;
  }

  /** Tugas hari ini, yang masih terbuka, dan tujuh hari terakhir, dengan ringkasan periode gaji berjalan. */
  async mine(userId: string) {
    const me = await this.me(userId);
    await this.ensure(me.outletId);
    const today = businessDateString();
    const { year, month } = payrollMonthOf(today, me.outlet.payrollCutoffDay);
    const period = payrollPeriod(year, month, me.outlet.payrollCutoffDay);
    const rows = await this.prisma.task.findMany({
      where: { assigneeId: me.id, cancelledAt: null, date: { gte: toDateOnly(addDays(today, -7)) } },
      include: INCLUDE,
      orderBy: [{ date: 'desc' }, { dueAt: 'asc' }],
    });
    const tally = async (a: Audience) => (await this.tallyFor(a, period.start, today, { employeeIds: [me.id] })).get(me.id);
    const summary = (await tally('CREW')) ?? (await tally('HEAD')) ?? null;
    return { today, period, tasks: await this.view(rows), summary };
  }

  async submit(userId: string, id: string, dto: SubmitTaskDto) {
    const me = await this.me(userId);
    const t = await this.prisma.task.findUnique({ where: { id }, include: { ...INCLUDE, outlet: true } });
    if (!t || t.assigneeId !== me.id || t.cancelledAt) throw new NotFoundException('Tugas tidak ditemukan');
    if (t.type?.proof === 'DAILY_REPORT') throw new BadRequestException('Tugas ini memakai foto dari layar Laporan Harian');
    const now = new Date();
    const state = taskState(times(t), now);
    if (state !== 'OPEN' && state !== 'RETAKE') {
      throw new BadRequestException(state === 'MISSED' ? 'Batas waktu tugas ini sudah lewat' : 'Tugas ini sudah dilaporkan');
    }
    const before = dto.beforeBase64 ? decodePhoto(dto.beforeBase64, 'Foto sebelum') : null;
    if (t.type?.needsBefore && !before && !t.beforePhotoUrl) throw new BadRequestException('Foto sebelum perbaikan wajib diambil');
    const photo = decodePhoto(dto.photoBase64, 'Foto tugas');
    const { latitude: lat, longitude: lng } = t.outlet;
    const known = dto.latitude !== undefined && dto.longitude !== undefined && (lat !== 0 || lng !== 0);
    const distanceM = known ? Math.round(calculateDistanceInMeters(lat, lng, dto.latitude!, dto.longitude!)) : null;
    const photoUrl = await savePublicPhoto('tasks', photo);
    const beforePhotoUrl = before ? await savePublicPhoto('tasks', before) : t.beforePhotoUrl;
    const saved = await this.prisma.task.updateMany({
      // Dua kiriman bersamaan: hanya yang pertama diterima
      where: state === 'OPEN' ? { id, submittedAt: null, cancelledAt: null } : { id, score: null, retakeDoneAt: null },
      data: {
        photoUrl, beforePhotoUrl, note: dto.note || null, submittedAt: now, distanceM,
        outsideOutlet: distanceM === null ? null : distanceM > Math.max(t.outlet.geofenceRadius, DEFAULT_RADIUS_M),
        ...(state === 'OPEN' ? { late: now > t.dueAt } : { retakeDoneAt: now }),
      },
    });
    if (!saved.count) {
      await this.removeFiles(photoUrl, before ? beforePhotoUrl : null);
      throw new ConflictException('Tugas ini sudah dilaporkan');
    }
    if (state === 'RETAKE') await this.removeFiles(t.photoUrl, before ? t.beforePhotoUrl : null);
    return (await this.view([await this.prisma.task.findUniqueOrThrow({ where: { id }, include: INCLUDE })]))[0];
  }
}
