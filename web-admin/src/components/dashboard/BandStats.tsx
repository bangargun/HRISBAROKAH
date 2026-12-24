'use client';

import React from 'react';
import { DashboardData, num, rupiah } from './shared';
import { Overview, totals } from './sales/OmzetTab';
import { short, useSales } from './sales/shared';

export type StatId = 'late' | 'absent' | 'off' | 'breaks' | 'tasks' | 'sales';

/** Kekurangan orang dihitung per jabatan: kelebihan di satu jabatan tidak menutup kekurangan jabatan lain. */
export const shortStaff = (data: DashboardData) =>
  data.headcount.reduce((n, o) => n + o.positions.reduce((m, p) => m + Math.max(0, p.ideal - p.actual), 0), 0);

/** Selisih ditulis dengan kata, bukan warna: di atas pita, warna hanya untuk aksen. */
const change = (now: number, before: number) =>
  now === before ? 'sama dengan periode lalu' : `${now > before ? 'naik' : 'turun'} ${num.format(Math.abs(now - before))} dari periode lalu`;

function Stat({ label, value, sub, onClick }: { label: string; value: React.ReactNode; sub: string; onClick?: () => void }) {
  const body = (
    <>
      <span className="block text-sm text-slate-300">{label}</span>
      <span className="mt-0.5 block whitespace-nowrap font-judul text-2xl font-bold tabular-nums tracking-tight">{value}</span>
      <span className="mt-0.5 block text-xs text-slate-300">{sub}</span>
    </>
  );
  return (
    <li className="min-w-0">
      {onClick ? <button type="button" onClick={onClick} className="-m-2 w-[calc(100%+1rem)] rounded-lg p-2 text-left transition-colors hover:bg-white/10">{body}</button> : body}
    </li>
  );
}

/** Omzet hari penjualan kemarin dari MRIS; mengikuti cabang yang dipilih. */
function SalesStat({ outletId, onClick }: { outletId: string; onClick: () => void }) {
  const { data, error } = useSales<Overview>('');
  const period = data?.periods.find((p) => p.key === 'yesterday');
  const list = period?.outlets.filter((o) => !outletId || o.outletId === outletId) ?? [];
  const t = totals(list);
  const diff = t.change === null ? null : Math.round(t.change * 10) / 10;
  return (
    <Stat
      label="Omzet kemarin"
      value={list.length ? short(t.current) : '–'}
      sub={
        !data ? (error ? 'belum tersambung ke MRIS' : 'memuat') : !list.length ? 'outlet ini belum ada di MRIS'
          : diff === null ? 'belum ada pembanding' : diff === 0 ? 'sama dengan minggu lalu' : `${diff > 0 ? 'naik' : 'turun'} ${num.format(Math.abs(diff))}% dari minggu lalu`
      }
      onClick={onClick}
    />
  );
}

/** Enam angka di pita Dasbor; mengklik satu angka membuka rinciannya. */
export default function BandStats({ data, outletId, showSales, onPick, canOpenTasks }: {
  data: DashboardData; outletId: string; showSales: boolean; onPick: (id: StatId) => void; canOpenTasks: boolean;
}) {
  const { attendance: att, absence: abs, breaksOver: br, tasks } = data;
  return (
    <ul className={`grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 ${showSales ? 'lg:grid-cols-6' : 'lg:grid-cols-5'}`}>
      <Stat label="Telat masuk" value={num.format(att.current.late)} sub={change(att.current.late, att.previous.late)} onClick={() => onPick('late')} />
      <Stat label="Tidak masuk" value={num.format(abs.current.absent)} sub={`di luar ${num.format(abs.current.leave)} cuti, izin, sakit`} onClick={() => onPick('absent')} />
      <Stat label="Off terjadwal" value={num.format(abs.current.off)} sub="sesuai jadwal" onClick={() => onPick('off')} />
      <Stat label="Istirahat lewat" value={num.format(br.days)} sub={`denda ${rupiah.format(br.penalty)}`} onClick={() => onPick('breaks')} />
      <Stat
        label="Tugas selesai"
        value={tasks.total ? `${num.format(tasks.done)} / ${num.format(tasks.total)}` : '–'}
        sub={tasks.total ? `${num.format(Math.round((tasks.done / tasks.total) * 100))}% dilaporkan` : 'belum ada tugas'}
        onClick={canOpenTasks ? () => onPick('tasks') : undefined}
      />
      {showSales && <SalesStat outletId={outletId} onClick={() => onPick('sales')} />}
    </ul>
  );
}
