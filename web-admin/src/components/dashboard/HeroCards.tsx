'use client';

import React from 'react';
import { DashboardData, dayRate, num, oneDecimal, rupiah, useCountUp, useMounted, ymd } from './shared';

export type HeroCardId = 'rate' | 'absent' | 'short' | 'breaks';

/** Kekurangan orang dihitung per jabatan: kelebihan di satu jabatan tidak menutup kekurangan jabatan lain. */
export function staffingTotals(data: DashboardData) {
  let short = 0;
  let filled = 0;
  let ideal = 0;
  for (const o of data.headcount)
    for (const p of o.positions) {
      if (p.ideal <= 0) continue;
      short += Math.max(0, p.ideal - p.actual);
      filled += Math.min(p.actual, p.ideal);
      ideal += p.ideal;
    }
  return { short, ideal, filledPct: ideal > 0 ? (filled / ideal) * 100 : null };
}

export default function HeroCards({ data, onPick }: { data: DashboardData; onPick: (id: HeroCardId) => void }) {
  // Hari ini dan sesudahnya belum selesai, jadi tidak ikut garis tren
  const today = ymd(new Date());
  const done = data.daily.filter((d) => d.date < today);
  const att = data.attendance;
  const abs = data.absence;
  const br = data.breaksOver;
  const staff = staffingTotals(data);

  return (
    <ul className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
      <HeroCard
        label="Kehadiran"
        value={att.current.rate}
        decimals
        unit="%"
        sub={`${num.format(att.current.present)} hadir, ${num.format(att.current.late)} di antaranya telat`}
        delta={
          att.current.rate !== null && att.previous.rate !== null ? (
            <Delta diff={att.current.rate - att.previous.rate} unit=" poin" decimals higherIsBetter />
          ) : (
            <NoCompare />
          )
        }
        spark={done.map(dayRate)}
        onClick={() => onPick('rate')}
      />
      <HeroCard
        label="Alpa"
        value={abs.current.absent}
        unit=" hari"
        sub={`${num.format(abs.current.leave)} cuti/izin/sakit, ${num.format(abs.current.off)} off`}
        delta={<Delta diff={abs.current.absent - abs.previous.absent} unit=" hari" />}
        spark={done.map((d) => d.absent)}
        onClick={() => onPick('absent')}
      />
      <HeroCard
        label="Kekurangan orang"
        value={staff.ideal > 0 ? staff.short : null}
        empty="Ideal belum diisi"
        unit=" orang"
        sub={staff.filledPct === null ? 'Isi jumlah ideal per jabatan di menu Cabang' : `${oneDecimal.format(staff.filledPct)}% posisi terisi`}
        delta={<span className="text-slate-400">Jumlah karyawan aktif saat ini</span>}
        fill={staff.filledPct}
        onClick={() => onPick('short')}
      />
      <HeroCard
        label="Istirahat telat"
        value={br.days}
        unit=" hari"
        sub={`Denda ${rupiah.format(br.penalty)}`}
        delta={<Delta diff={br.days - br.previousDays} unit=" hari" />}
        spark={done.map((d) => d.breaksLate)}
        onClick={() => onPick('breaks')}
      />
    </ul>
  );
}

function HeroCard({
  label,
  value,
  decimals = false,
  unit,
  empty = 'Belum ada data',
  sub,
  delta,
  spark,
  fill,
  onClick,
}: {
  label: string;
  value: number | null;
  decimals?: boolean;
  unit: string;
  empty?: string;
  sub: string;
  delta: React.ReactNode;
  spark?: (number | null)[];
  fill?: number | null;
  onClick: () => void;
}) {
  const shown = useCountUp(value ?? 0);
  const fmt = (n: number) => (decimals ? oneDecimal.format(n) : num.format(Math.round(n)));
  const big = unit === '%';
  return (
    <li className="min-w-0">
      <button
        type="button"
        onClick={onClick}
        className="group flex h-full w-full flex-col rounded-lg border border-ink-600 bg-ink-800 p-3 text-left transition-colors duration-200 hover:border-brand-400/70 hover:bg-ink-700 active:bg-ink-900 sm:p-4"
      >
        <span className="flex items-center justify-between gap-2 text-sm font-medium text-slate-300">
          {label}
          <span className="text-xs font-normal text-slate-400 transition-colors group-hover:text-brand-300">Rincian</span>
        </span>
        {value === null ? (
          <span className="mt-2 text-lg font-semibold text-slate-300">{empty}</span>
        ) : (
          <span className="mt-1 flex items-baseline gap-1 tabular-nums">
            <span className="sr-only">{fmt(value)}{unit}</span>
            <span aria-hidden className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">{fmt(shown)}</span>
            <span aria-hidden className={big ? 'text-xl font-semibold text-white' : 'text-sm text-slate-300'}>{unit.trim()}</span>
          </span>
        )}
        <span className="mt-0.5 text-xs text-slate-300">{sub}</span>
        <span className="mt-3 block h-8">
          {spark ? <Sparkline values={spark} /> : fill !== undefined && fill !== null ? <FillLine pct={fill} /> : null}
        </span>
        <span className="mt-2 text-xs leading-snug">{delta}</span>
      </button>
    </li>
  );
}

/** Garis tren per hari; titik kosong (tidak ada jadwal) memutus garis, bukan dianggap nol. */
function Sparkline({ values }: { values: (number | null)[] }) {
  const pts = values.filter((v): v is number => v !== null);
  if (pts.length < 2) return <span className="block pt-2 text-xs text-slate-400">Tren muncul setelah 2 hari berjalan</span>;
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const x = (i: number) => (values.length === 1 ? 50 : (i / (values.length - 1)) * 100);
  const y = (v: number) => 30 - ((v - min) / span) * 28;
  let line = '';
  let pen = false;
  values.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    line += `${pen ? 'L' : 'M'}${x(i).toFixed(2)},${y(v).toFixed(2)} `;
    pen = true;
  });
  const lastIdx = values.length - 1 - [...values].reverse().findIndex((v) => v !== null);
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="h-8 w-full overflow-visible" aria-hidden>
      <path d={line} fill="none" stroke="#dcb96b" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={x(lastIdx)} cy={y(values[lastIdx]!)} r="2.5" fill="#dcb96b" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function FillLine({ pct }: { pct: number }) {
  const grown = useMounted();
  return (
    <span className="flex h-full items-center" aria-hidden>
      <span className="flex h-2 w-full overflow-hidden rounded-sm bg-rose-400/80">
        <span className="bg-brand-300 transition-[width] duration-700 ease-out" style={{ width: grown ? `${Math.min(100, pct)}%` : '0%' }} />
      </span>
    </span>
  );
}

function NoCompare() {
  return <span className="text-slate-400">Belum ada pembanding periode lalu</span>;
}

/** Selisih dengan periode lalu. Arah ditulis dengan panah dan kata, warna hanya penguat. */
export function Delta({
  diff,
  unit,
  decimals = false,
  higherIsBetter = false,
}: {
  diff: number;
  unit: string;
  decimals?: boolean;
  higherIsBetter?: boolean;
}) {
  const d = Math.round(diff * 10) / 10;
  if (d === 0) return <span className="text-slate-300">Sama dengan periode lalu</span>;
  const better = d > 0 === higherIsBetter;
  const amount = decimals ? oneDecimal.format(Math.abs(d)) : num.format(Math.abs(d));
  return (
    <span className={better ? 'text-emerald-300' : 'text-rose-300'}>
      <span aria-hidden>{d > 0 ? '▲' : '▼'} </span>
      {d > 0 ? 'Naik' : 'Turun'} {amount}
      {unit} dari periode lalu, {better ? 'membaik' : 'memburuk'}
    </span>
  );
}
