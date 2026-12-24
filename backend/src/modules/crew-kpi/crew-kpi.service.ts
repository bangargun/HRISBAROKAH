import { BadRequestException, Injectable } from '@nestjs/common';
import { SurveyRespondentRole, TrainingSessionStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { awayDays } from '../../common/utils/away-days.util';
import { addDays, businessDateString, toDateOnly } from '../../common/utils/business-date.util';
import { AuthUser } from '../../common/utils/outlet-scope.util';
import { TasksService } from '../tasks/tasks.service';
import { isTargeted } from '../training/training.shared';
import { MUSLIM, WorshipService } from '../worship/worship.service';
import { SaveCrewKpiSettingsDto } from './crew-kpi.dto';
import { CREW_KPI_KEYS, CrewKpiKey, CrewPart, CrewWeights, DEFAULT_CREW_WEIGHTS, quizPart, surveyPart } from './crew-kpi.rules';

const ID = 'default';
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const comma = (n: number) => n.toLocaleString('id-ID');
const DEFAULTS = { trialFrom: null as number | null, payFrom: null as number | null, minTasks: 8, prayerMinutes: 15, fridayMinutes: 60, excuseMaxDays: 10 };

/** Bagian yang tidak dihitung sendiri oleh kalkulator gaji (disiplin masuk dan istirahat). */
export type CollectedParts = Record<Exclude<CrewKpiKey, 'disciplineIn' | 'disciplineBreak'>, CrewPart>;
type Crew = { id: string; positionId: string; religion: string | null; joinDate: Date };

@Injectable()
export class CrewKpiService {
  constructor(
    private prisma: PrismaService,
    private tasks: TasksService,
    private worship: WorshipService,
  ) {}

  async settings() {
    const row = await this.prisma.crewKpiSetting.findUnique({ where: { id: ID } });
    const { weights, ...rest } = row ?? { ...DEFAULTS, weights: null, updatedAt: null, updatedByName: null };
    return { ...rest, weights: { ...DEFAULT_CREW_WEIGHTS, ...(weights as Partial<CrewWeights> | null) } };
  }

  async save(actor: AuthUser & { profile?: { fullName?: string } | null }, dto: SaveCrewKpiSettingsDto) {
    const weights = Object.fromEntries(CREW_KPI_KEYS.map((k) => [k, dto.weights[k]])) as CrewWeights;
    const total = CREW_KPI_KEYS.reduce((n, k) => n + weights[k], 0);
    if (total !== 100) throw new BadRequestException(`Total bobot harus 100% (sekarang ${total}%)`);
    if (dto.payFrom && (!dto.trialFrom || dto.payFrom < dto.trialFrom)) throw new BadRequestException('Bulan mulai untuk insentif tidak boleh sebelum bulan mulai percobaan');
    const data = { ...dto, trialFrom: dto.trialFrom ?? null, payFrom: dto.payFrom ?? null, weights: { ...weights }, updatedByName: actor.profile?.fullName || actor.username };
    await this.prisma.crewKpiSetting.upsert({ where: { id: ID }, create: { id: ID, ...data }, update: data });
    return this.settings();
  }

  /** Aturan yang berlaku untuk gaji bulan ini; null bila nilai baru belum dimulai. */
  async ruleFor(year: number, month: number) {
    const s = await this.settings();
    const ym = year * 100 + month;
    if (!s.trialFrom || ym < s.trialFrom) return null;
    return { weights: s.weights, minTasks: s.minTasks, pays: !!s.payFrom && ym >= s.payFrom };
  }

  /** Data tugas, survei, kuis, Al-Qur'an, shalat, dan pelatihan kru satu cabang dalam satu periode gaji. */
  async collect(outletId: string, crew: Crew[], period: { start: string; end: string }, year: number, month: number, minTasks: number): Promise<Map<string, CollectedParts>> {
    const ids = crew.map((c) => c.id);
    const today = businessDateString();
    const to = today < period.end ? today : period.end;
    const range = { gte: toDateOnly(period.start), lte: toDateOnly(period.end) };
    const outlet = await this.prisma.outlet.findUniqueOrThrow({
      where: { id: outletId },
      select: { id: true, payrollCutoffDay: true, prayerCityId: true, latitude: true, longitude: true },
    });
    const [tasks, surveys, quizzes, trainings, worship] = await Promise.all([
      this.tasks.tallyFor('CREW', period.start, to, { employeeIds: ids }),
      this.prisma.survey360Response.findMany({ where: { targetId: { in: ids }, periodYear: year, periodMonth: month }, select: { targetId: true, respondentRole: true, average: true } }),
      this.prisma.weeklyQuiz.findMany({
        where: { isPublished: true, deadline: range, weekStart: { lte: toDateOnly(today) } },
        select: { weekStart: true, deadline: true, targetPositionIds: true, attempts: { where: { employeeId: { in: ids } }, select: { employeeId: true, score: true } } },
        orderBy: { deadline: 'asc' },
      }),
      this.prisma.trainingSessionParticipant.findMany({
        where: { employeeId: { in: ids }, attended: { not: null }, session: { date: range, status: { not: TrainingSessionStatus.CANCELLED } } },
        select: { employeeId: true, attended: true },
      }),
      this.worship.resultsFor(outlet, crew, period),
    ]);
    const away = quizzes.length ? await awayDays(this.prisma, ids, ymd(quizzes.reduce((d, q) => (q.weekStart < d ? q.weekStart : d), quizzes[0].weekStart)), period.end) : new Set<string>();

    return new Map(
      crew.map((c) => {
        const t = tasks.get(c.id);
        const counted = t?.counted ?? 0;
        const responses = surveys.filter((s) => s.targetId === c.id);
        const by = (role: SurveyRespondentRole) => responses.filter((r) => r.respondentRole === role).map((r) => r.average);
        const joined = businessDateString(c.joinDate);
        const scores: (number | null)[] = [];
        for (const q of quizzes) {
          const attempt = q.attempts.find((a) => a.employeeId === c.id);
          if (attempt) {
            scores.push(attempt.score);
            continue;
          }
          const [from, deadline] = [ymd(q.weekStart), ymd(q.deadline)];
          // Belum lewat tenggat, bukan sasarannya, baru masuk setelah kuis dibuka, atau cuti sepanjang kuis: tidak dihitung
          if (deadline >= today || !isTargeted(q.targetPositionIds, c.positionId) || joined > from) continue;
          let available = false;
          for (let d = from; d <= deadline && !available; d = addDays(d, 1)) available = !away.has(`${c.id}|${d}`);
          if (available) scores.push(null);
        }
        const sessions = trainings.filter((x) => x.employeeId === c.id);
        const attended = sessions.filter((x) => x.attended).length;
        const w = worship.get(c.id);
        const noWorship = { value: null, detail: c.religion && c.religion !== MUSLIM ? 'Tidak dihitung' : 'Agama belum diisi di Data Karyawan' };
        const parts: CollectedParts = {
          tasks: counted < minTasks
            ? { value: null, detail: `Baru ${counted} tugas yang bisa dihitung, minimal ${minTasks}` }
            : { value: t!.value, detail: `${counted} tugas: ${t!.rated} dinilai${t!.average === null ? '' : `, rata-rata ${comma(t!.average)} dari 5`}${t!.missed ? `; ${t!.missed} tidak dilaporkan (0)` : ''}` },
          survey: surveyPart(by(SurveyRespondentRole.PEER), by(SurveyRespondentRole.MANAGER)),
          quiz: quizPart(scores),
          quran: w ? { value: w.quran.value, detail: `${w.quran.done} dari ${w.quran.target} juz` } : noWorship,
          prayer: w ? { value: w.prayer.value, detail: w.prayer.due ? `${w.prayer.recorded} dari ${w.prayer.due} waktu shalat di jam kerja` : 'Belum ada waktu shalat di jam kerja' } : noWorship,
          training: { value: sessions.length ? Math.round((attended / sessions.length) * 1000) / 10 : null, detail: sessions.length ? `Hadir ${attended} dari ${sessions.length} undangan` : 'Tidak ada undangan pelatihan' },
        };
        return [c.id, parts];
      }),
    );
  }
}
