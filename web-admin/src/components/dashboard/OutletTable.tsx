'use client';

import React from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { DashboardData, Panel, dayMonth, num, oneDecimal, parseYmd, ymd } from './shared';

type Row = DashboardData['byOutlet'][number];
export type SortKey = 'name' | 'here' | 'rate' | 'late' | 'absent' | 'breaks' | 'turnover' | 'kpi' | 'staff';
export type Sort = { key: SortKey; dir: 'asc' | 'desc' };

// Kelebihan orang tidak dianggap lebih baik dari pas: dibatasi 100%
const staffPct = (r: Row) => (r.ideal > 0 ? Math.min(100, (r.actual / r.ideal) * 100) : null);

// better: arah angka yang lebih baik, untuk warna sel
type Col = { key: SortKey; label: string; better?: 'high' | 'low'; get: (r: Row) => number | null; show: (r: Row) => React.ReactNode };

/** Orang yang sudah absen dari seluruh karyawan aktif, dengan batang isi. */
function Present({ n, of }: { n: number; of: number }) {
  return (
    <span className="ml-auto block w-20">
      <span className="text-lg font-semibold leading-none">{num.format(n)}</span>
      <span className="text-slate-600"> / {num.format(of)}</span>
      <span className="mt-1 block h-1.5 rounded-r bg-slate-200" aria-hidden>
        <span className="block h-full rounded-r bg-emerald-600" style={{ width: `${of ? Math.min(100, (n / of) * 100) : 0}%` }} />
      </span>
    </span>
  );
}

const COLS: Col[] = [
  { key: 'rate', label: 'Kehadiran', better: 'high', get: (r) => r.attendanceRate, show: (r) => (r.attendanceRate === null ? 'belum ada' : `${oneDecimal.format(r.attendanceRate)}%`) },
  { key: 'late', label: 'Telat', better: 'low', get: (r) => r.late, show: (r) => num.format(r.late) },
  { key: 'absent', label: 'Alpa', better: 'low', get: (r) => r.absent, show: (r) => num.format(r.absent) },
  { key: 'breaks', label: 'Istirahat telat', better: 'low', get: (r) => r.breakDays, show: (r) => num.format(r.breakDays) },
  { key: 'turnover', label: 'Turnover', better: 'low', get: (r) => r.turnoverPercent, show: (r) => `${oneDecimal.format(r.turnoverPercent)}%` },
  { key: 'kpi', label: 'KPI kru rata-rata', better: 'high', get: (r) => r.kpiAverage, show: (r) => (r.kpiAverage === null ? 'belum ada' : oneDecimal.format(r.kpiAverage)) },
  { key: 'staff', label: 'Karyawan', better: 'high', get: staffPct, show: (r) => (r.ideal > 0 ? `${num.format(r.actual)}/${num.format(r.ideal)}` : num.format(r.actual)) },
];

// Klik pertama: angka terbesar di atas (untuk Telat/Alpa berarti yang terburuk dulu)
const defaultDir = (key: SortKey): Sort['dir'] => (key === 'name' ? 'asc' : 'desc');

/** 0 = terbaik, 1 = terburuk di antara resto. null bila tidak bisa dibandingkan. */
function badness(col: Col, rows: Row[], r: Row) {
  if (!col.better) return null;
  const v = col.get(r);
  const vals = rows.map(col.get).filter((x): x is number => x !== null);
  if (v === null || vals.length < 2) return null;
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  if (hi === lo) return null;
  const t = (v - lo) / (hi - lo);
  return col.better === 'high' ? 1 - t : t;
}

const tint = (b: number | null) => (b === null ? '' : b >= 0.75 ? 'bg-rose-100' : b >= 0.5 ? 'bg-rose-50' : b <= 0.25 ? 'bg-emerald-50' : '');

export default function OutletTable({
  data,
  sort,
  onSort,
  onFocusOutlet,
}: {
  data: DashboardData;
  sort: Sort;
  onSort: (s: Sort) => void;
  onFocusOutlet: (id: string) => void;
}) {
  const rows = data.byOutlet;
  const cols: Col[] = data.lastDay
    ? [
        {
          key: 'here',
          label: data.lastDay === ymd(new Date()) ? 'Hadir hari ini' : `Hadir ${dayMonth.format(parseYmd(data.lastDay))}`,
          get: (r) => r.lastDay.present,
          show: (r) => <Present n={r.lastDay.present} of={r.actual} />,
        },
        ...COLS,
      ]
    : COLS;
  const col = cols.find((c) => c.key === sort.key);
  const sorted = [...rows].sort((a, b) => {
    if (!col) return a.name.localeCompare(b.name, 'id') * (sort.dir === 'asc' ? 1 : -1);
    const va = col.get(a);
    const vb = col.get(b);
    // Yang belum ada angkanya selalu di bawah
    if (va === null || vb === null) return va === vb ? 0 : va === null ? 1 : -1;
    return (va - vb) * (sort.dir === 'asc' ? 1 : -1) || a.name.localeCompare(b.name, 'id');
  });
  const att = data.attendance.current;
  const totalActual = rows.reduce((n, r) => n + r.actual, 0);
  const totalIdeal = rows.reduce((n, r) => n + r.ideal, 0);

  const header = (key: SortKey, label: string, align = 'text-right') => {
    const on = sort.key === key;
    const Icon = on && sort.dir === 'asc' ? ArrowUp : ArrowDown;
    return (
      <th key={key} scope="col" aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className={`p-0 ${align}`}>
        <button
          type="button"
          onClick={() => onSort({ key, dir: on ? (sort.dir === 'asc' ? 'desc' : 'asc') : defaultDir(key) })}
          className={`inline-flex min-h-11 w-full items-center gap-1 px-2 font-medium leading-tight xl:px-2.5 hover:bg-slate-100 hover:text-slate-900 ${
            align === 'text-right' ? 'justify-end text-right' : 'justify-start !px-4 sm:!px-5'
          } ${on ? 'text-slate-900' : ''}`}
        >
          {label}
          <Icon className={`h-3.5 w-3.5 shrink-0 ${on ? 'opacity-100' : 'opacity-0'}`} aria-hidden />
        </button>
      </th>
    );
  };

  return (
    <Panel
      id="dash-compare"
      title="Perbandingan resto"
      note="Hadir: orang yang sudah absen dari seluruh karyawan aktif, termasuk yang sedang off. Hijau lebih baik, merah lebih buruk. Klik judul kolom untuk mengurutkan, klik resto untuk fokus ke resto itu."
    >
      <div className="overflow-x-auto border-t border-slate-100">
        <table className="w-full min-w-[46rem] text-sm">
          <thead className="table-head">
            <tr>
              {header('name', 'Resto', 'text-left')}
              {cols.map((c) => header(c.key, c.label))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sorted.map((r) => (
              <tr key={r.outletId} onClick={() => onFocusOutlet(r.outletId)} className="cursor-pointer transition-colors duration-150 hover:bg-slate-50">
                <th scope="row" className="p-0 text-left font-medium">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onFocusOutlet(r.outletId);
                    }}
                    aria-label={`Fokus ke ${r.name}`}
                    className="flex min-h-11 w-full items-center px-4 text-left sm:px-5 text-slate-900 underline-offset-2 hover:underline"
                  >
                    {r.name}
                  </button>
                </th>
                {cols.map((c) => (
                  <td key={c.key} className={`px-2 py-2 xl:px-2.5 text-right tabular-nums text-slate-900 ${tint(badness(c, rows, r))}`}>
                    {c.show(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
            <tr>
              <th scope="row" className="px-4 py-2 text-left sm:px-5">Semua resto</th>
              {data.lastDay && <td className="px-2 py-2 xl:px-2.5 text-right tabular-nums"><Present n={rows.reduce((n, r) => n + r.lastDay.present, 0)} of={totalActual} /></td>}
              <td className="px-2 py-2 xl:px-2.5 text-right tabular-nums">{att.rate === null ? 'belum ada' : `${oneDecimal.format(att.rate)}%`}</td>
              <td className="px-2 py-2 xl:px-2.5 text-right tabular-nums">{num.format(att.late)}</td>
              <td className="px-2 py-2 xl:px-2.5 text-right tabular-nums">{num.format(data.absence.current.absent)}</td>
              <td className="px-2 py-2 xl:px-2.5 text-right tabular-nums">{num.format(data.breaksOver.days)}</td>
              <td className="px-2 py-2 xl:px-2.5 text-right tabular-nums">{oneDecimal.format(data.turnover.current.percent)}%</td>
              <td className="px-2 py-2 xl:px-2.5 text-right text-slate-600">&nbsp;</td>
              <td className="px-2 py-2 xl:px-2.5 text-right tabular-nums">
                {totalIdeal > 0 ? `${num.format(totalActual)}/${num.format(totalIdeal)}` : num.format(totalActual)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Panel>
  );
}
