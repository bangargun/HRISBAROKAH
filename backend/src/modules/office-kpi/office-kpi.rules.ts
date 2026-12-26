import { addDays, businessDateString, toDateOnly } from '../../common/utils/business-date.util';
import { CrewPart } from '../crew-kpi/crew-kpi.rules';

/** Rumus KPI admin Kantor (docs/payroll-rules.md, bagian KPI admin kantor). Murni tanpa database agar bisa diuji. */

export const OFFICE_KPI_KEYS = ['visits', 'reports', 'opname', 'attendance', 'clock', 'kasbon', 'quran', 'prayer'] as const;
export type OfficeKpiKey = (typeof OFFICE_KPI_KEYS)[number];
export type OfficeWeights = Record<OfficeKpiKey, number>;
export const DEFAULT_OFFICE_WEIGHTS: OfficeWeights = { visits: 25, reports: 25, opname: 15, attendance: 15, clock: 5, kasbon: 5, quran: 5, prayer: 5 };

/** ok = dihitung; short = belum cukup lama; late = lewat batas; none = tidak dikerjakan; pending = masih bisa; off = tidak wajib */
export type DayState = 'ok' | 'short' | 'late' | 'none' | 'pending' | 'off';
export interface OutletDay {
  date: string;
  visit: { state: DayState; minutes: number | null };
  report: { state: DayState; at: string | null; deadline: string };
  opname: { state: DayState };
}

export const minutesOf = (v: { startAt: Date; endAt: Date | null }) => (v.endAt ? Math.floor((v.endAt.getTime() - v.startAt.getTime()) / 60_000) : null);

/** Hari kerja Kantor: Senin-Sabtu dan bukan tanggal merah keagamaan. */
export const isOfficeDay = (ymd: string, religious: Set<string>) => toDateOnly(ymd).getUTCDay() !== 0 && !religious.has(ymd);

/** Batas laporan satu tanggal: akhir hari kerja berikutnya. */
export function reportDeadline(ymd: string, religious: Set<string>): string {
  let d = addDays(ymd, 1);
  while (!isOfficeDay(d, religious)) d = addDays(d, 1);
  return d;
}

/** Keadaan satu resto di satu tanggal bagi admin yang mengawasinya. `mris` undefined = resto tidak berjualan hari itu. */
export function outletDay(x: {
  date: string;
  today: string;
  religious: Set<string>;
  away: (ymd: string) => boolean;
  visits: { startAt: Date; endAt: Date | null }[];
  minMinutes: number;
  mris?: { closing: { at: string | null } | null; opname: { at: string | null } | null };
}): OutletDay {
  const { date, today } = x;
  const longest = x.visits.reduce<number | null>((n, v) => Math.max(n ?? 0, minutesOf(v) ?? 0), null);
  const long = longest !== null && longest >= x.minMinutes;
  const visit: DayState = long ? 'ok' : !isOfficeDay(date, x.religious) || x.away(date) ? 'off' : date >= today ? 'pending' : longest ? 'short' : 'none';

  const deadline = reportDeadline(date, x.religious);
  // Sedang cuti atau sakit di hari batasnya: laporan tanggal itu bukan tanggungannya
  const owed = !!x.mris && !x.away(deadline);
  const waiting: DayState = today <= deadline ? 'pending' : 'none';
  const at = x.mris?.closing?.at ?? null;
  const onTime = !at || businessDateString(new Date(at)) <= deadline;
  return {
    date,
    visit: { state: visit, minutes: longest },
    report: { state: !owed ? 'off' : x.mris!.closing ? (onTime ? 'ok' : 'late') : waiting, at, deadline },
    opname: { state: !owed ? 'off' : x.mris!.opname ? 'ok' : waiting },
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Berapa yang beres dari yang wajib; yang masih bisa dikerjakan dan yang tidak wajib tidak ikut. */
export function doneShare(states: DayState[], text: (done: number, due: number) => string, empty: string): CrewPart {
  const due = states.filter((s) => s !== 'pending' && s !== 'off');
  const done = due.filter((s) => s === 'ok').length;
  return due.length ? { value: round1((done / due.length) * 100), detail: text(done, due.length) } : { value: null, detail: empty };
}

export type OfficeDay = 'PRESENT' | 'LATE' | 'ABSENT';
/** Hadir tepat waktu 1, telat setengah, tidak hadir 0. */
export function attendancePart(days: OfficeDay[]): CrewPart {
  if (!days.length) return { value: null, detail: 'Belum ada hari kerja yang dihitung' };
  const late = days.filter((d) => d === 'LATE').length;
  const absent = days.filter((d) => d === 'ABSENT').length;
  const came = days.length - absent;
  return { value: round1(((came - late / 2) / days.length) * 100), detail: `Hadir ${came} dari ${days.length} hari kerja${late ? `, ${late} kali telat (dihitung setengah)` : ''}` };
}
