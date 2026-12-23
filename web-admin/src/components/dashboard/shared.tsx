'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';

export type DayCounts = { present: number; late: number; absent: number; leave: number; off: number }; // present termasuk telat
export interface CrewScore {
  employeeId: string;
  fullName: string;
  outletId: string;
  outlet: string;
  score: number;
  grade: string | null;
  /** Data disiplin dan evaluasi 360 sudah ada */
  complete: boolean;
  /** Sudah ada data kehadiran */
  attended: boolean;
}
interface Turnover {
  exits: number;
  averageHeadcount: number;
  percent: number;
}
interface Counts {
  absent: number;
  leave: number;
  off: number;
}

export interface DashboardData {
  range: { from: string; to: string };
  /** Hari terakhir rentang yang sudah terjadi; null bila seluruh rentang di masa depan */
  lastDay: string | null;
  previous: { from: string; to: string };
  outlets: { id: string; name: string }[];
  headcount: {
    outletId: string;
    name: string;
    actual: number;
    ideal: number;
    positions: { positionId: string; title: string; actual: number; ideal: number }[];
  }[];
  attendance: { current: DayCounts & { rate: number | null }; previous: DayCounts & { rate: number | null } };
  absence: { current: Counts; previous: Counts };
  turnover: { current: Turnover; previous: Turnover };
  breaksOver: {
    days: number;
    penalty: number;
    previousDays: number;
    top: { employeeId: string; fullName: string; outlet: string; days: number; lateMinutes: number; penalty: number }[];
  };
  daily: ({ date: string; breaksLate: number } & DayCounts)[];
  byOutlet: {
    outletId: string;
    name: string;
    attendanceRate: number | null;
    lastDay: DayCounts;
    present: number;
    late: number;
    absent: number;
    leave: number;
    breakDays: number;
    breakPenalty: number;
    exits: number;
    turnoverPercent: number;
    kpiAverage: number | null;
    actual: number;
    ideal: number;
  }[];
  kpi: {
    periods: { start: string; end: string }[];
    byOutlet: { outletId: string; name: string; average: number | null; crew: number }[];
    /** Semua kru, nilai tertinggi di atas */
    crew: CrewScore[];
  };
}

/** Kosong untuk peran yang hanya melihat Dasbor (Owner): tautan ke menu lain tidak ditampilkan. */
export type OnOpen = ((menu: string, subTab?: string) => void) | undefined;

// Tautan teks: setinggi 44px di layar sentuh
export const LINK = 'link inline-flex min-h-11 items-center text-sm sm:min-h-0';

/** Target nilai KPI (batas nilai A). */
export const TARGET = 90;
// Warna nilai huruf pada grafik, sudah diuji beda untuk buta warna dan >= 3:1 di atas kartu
export const GRADE_COLOR: Record<string, string> = { A: '#1f8a5b', B: '#3f74b5', C: '#c97b1f', D: '#b64a60', none: '#b0bdc8', track: '#dbe3ea' };

export const num = new Intl.NumberFormat('id-ID');
export const oneDecimal = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
export const dayMonth = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' });
export const weekdayDate = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });

export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Tanggal YYYY-MM-DD dibaca sebagai tanggal lokal (bukan UTC) agar tidak bergeser sehari
export const parseYmd = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const rangeLabel = (from: string, to: string) =>
  from === to ? dayMonth.format(parseYmd(from)) : `${dayMonth.format(parseYmd(from))} s.d. ${dayMonth.format(parseYmd(to))}`;

/** Kehadiran satu hari: hadir dibagi (hadir + alpa), sama dengan rumus backend. */
export const dayRate = (d: DayCounts) => (d.present + d.absent > 0 ? (d.present / (d.present + d.absent)) * 100 : null);

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Angka berjalan dari nilai sebelumnya ke target, agar perubahan filter terasa. Langsung ke target bila gerak dikurangi. */
export function useCountUp(target: number, duration = 700) {
  const [value, setValue] = useState(0);
  const current = useRef(0);
  useEffect(() => {
    const from = current.current;
    if (prefersReducedMotion() || from === target) {
      current.current = target;
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const v = from + (target - from) * (1 - Math.pow(1 - t, 3));
      current.current = v;
      setValue(v);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return value;
}

/** true satu frame setelah tampil: batang tumbuh dari nol lewat transisi CSS. */
export function useMounted() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const r = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(r);
  }, []);
  return on;
}

/** Id panel yang sedang disorot setelah kartu ringkasan diklik. */
export const FlashContext = createContext<string | null>(null);

export function Panel({
  id,
  title,
  note,
  action,
  className = '',
  children,
}: {
  id: string;
  title: string;
  note?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const flash = useContext(FlashContext) === id;
  return (
    <section
      id={id}
      tabIndex={-1}
      aria-labelledby={`${id}-title`}
      className={`card scroll-mt-4 transition-shadow duration-300 ${flash ? 'ring-2 ring-brand-400 ring-offset-2 ring-offset-canvas' : ''} ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-4 pb-2 pt-4 sm:px-5">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-base font-semibold text-slate-900">{title}</h2>
          {note && <p className="mt-0.5 text-sm text-slate-600">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="px-4 pb-5 pt-2 text-sm text-slate-600 sm:px-5">{children}</div>;
}
