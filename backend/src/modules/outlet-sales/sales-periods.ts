import { addDays, daysBetween, toDateOnly } from '../../common/utils/business-date.util';
import type { MrisDay } from './mris.client';

export interface Span { from: string; to: string }
export interface Period extends Span { key: string; prev: Span; /** Hari terakhir pembanding dihitung sampai jam yang sama */ partial: boolean }

const pad = (n: number) => String(n).padStart(2, '0');
export const monthOf = (d: string) => d.slice(0, 7);
export const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
};
export const daysIn = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
export const month = (ym: string): Span => ({ from: `${ym}-01`, to: `${ym}-${pad(daysIn(ym))}` });
/** 0 = Senin … 6 = Minggu */
export const weekday = (d: string) => (toDateOnly(d).getUTCDay() + 6) % 7;
export const length = (s: Span) => daysBetween(s.from, s.to) + 1;

/** Lima periode tetap; hari berjalan selalu dibandingkan sampai jam yang sama. */
export function standardPeriods(today: string): Period[] {
  const back = (s: Span, n: number): Span => ({ from: addDays(s.from, -n), to: addDays(s.to, -n) });
  const now = { from: today, to: today };
  const yesterday = back(now, 1);
  const week = { from: addDays(today, -weekday(today)), to: today };
  const cur = monthOf(today);
  const last = addMonths(cur, -1);
  const day = Number(today.slice(8));
  return [
    { key: 'today', ...now, prev: back(now, 7), partial: true },
    { key: 'yesterday', ...yesterday, prev: back(yesterday, 7), partial: false },
    { key: 'week', ...week, prev: back(week, 7), partial: true },
    // Tanggal 31 dibanding bulan 30 hari: bulan lalu dihitung penuh
    { key: 'month', from: `${cur}-01`, to: today, prev: { from: `${last}-01`, to: `${last}-${pad(Math.min(day, daysIn(last)))}` }, partial: day <= daysIn(last) },
    { key: 'lastMonth', ...month(last), prev: month(addMonths(cur, -2)), partial: false },
  ];
}

/** Rentang bebas dibanding rentang sebelumnya yang jatuh di hari yang sama (digeser kelipatan 7 hari), seperti Dashboard MRIS. */
export function customPeriod(span: Span, today: string): Period {
  const to = span.to > today ? today : span.to;
  const shift = Math.ceil(length({ from: span.from, to }) / 7) * 7;
  return { key: 'custom', from: span.from, to, prev: { from: addDays(span.from, -shift), to: addDays(to, -shift) }, partial: to === today };
}

export const total = (days: MrisDay[], s: Span, partial = false) =>
  days.reduce((n, d) => (d.date < s.from || d.date > s.to ? n : n + (partial && d.date === s.to ? d.untilNow : d.total)), 0);
