'use client';

import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { DashboardData, Empty, LINK, OnOpen, Panel, num, oneDecimal, useMounted } from './shared';

export default function StaffingPanel({ data, onOpen }: { data: DashboardData; onOpen: OnOpen }) {
  const rows = data.headcount
    .map((o) => ({ ...o, gap: o.positions.reduce((n, p) => n + Math.max(0, p.ideal - p.actual), 0) }))
    .sort((a, b) => b.gap - a.gap || a.name.localeCompare(b.name, 'id'));
  const anyIdeal = rows.some((r) => r.ideal > 0);
  // Satu resto saja: langsung terbuka, tidak perlu diklik
  const [open, setOpen] = useState<string | null>(rows.length === 1 ? rows[0].outletId : null);
  const t = data.turnover;
  const setIdeal = onOpen && (() => onOpen('outlets', 'outlet-master'));

  return (
    <Panel
      id="dash-staffing"
      title="Kekurangan per resto"
      note="Karyawan aktif saat ini dibanding jumlah ideal per jabatan."
      action={anyIdeal && setIdeal ? <button type="button" onClick={setIdeal} className={LINK}>Atur jumlah ideal</button> : undefined}
    >
      {rows.length === 0 ? (
        <Empty>Belum ada resto aktif.</Empty>
      ) : !anyIdeal ? (
        <Empty>
          Jumlah ideal per jabatan belum diisi, jadi kekurangan karyawan belum bisa dihitung.{' '}
          {setIdeal && <button type="button" onClick={setIdeal} className="link">Isi di menu Cabang</button>}
        </Empty>
      ) : (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {rows.map((r) => (
            <StaffRow key={r.outletId} row={r} open={open === r.outletId} onToggle={() => setOpen(open === r.outletId ? null : r.outletId)} />
          ))}
        </ul>
      )}
      <p className="border-t border-slate-100 px-4 py-3 text-sm text-slate-700 sm:px-5">
        Turnover <span className="font-semibold tabular-nums text-slate-900">{oneDecimal.format(t.current.percent)}%</span>,{' '}
        {num.format(t.current.exits)} keluar dari rata-rata {oneDecimal.format(t.current.averageHeadcount)} orang. Periode lalu{' '}
        {oneDecimal.format(t.previous.percent)}%.
      </p>
    </Panel>
  );
}

function StaffRow({
  row,
  open,
  onToggle,
}: {
  row: DashboardData['headcount'][number] & { gap: number };
  open: boolean;
  onToggle: () => void;
}) {
  const grown = useMounted();
  const pct = row.ideal > 0 ? Math.min(100, (row.actual / row.ideal) * 100) : 0;
  const positions = row.positions
    .filter((p) => p.ideal > 0 || p.actual > 0)
    .sort((a, b) => b.ideal - b.actual - (a.ideal - a.actual) || a.title.localeCompare(b.title, 'id'));
  const panelId = `staff-${row.outletId}`;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex min-h-11 w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-slate-50 active:bg-slate-100 sm:px-5"
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2 text-sm">
            <span className="truncate font-medium text-slate-900">{row.name}</span>
            <span className="shrink-0 tabular-nums text-slate-700">
              {row.ideal > 0 ? `${num.format(row.actual)}/${num.format(row.ideal)}` : num.format(row.actual)}
            </span>
          </span>
          {row.ideal > 0 && (
            <span className="mt-1.5 flex h-2 overflow-hidden rounded-sm bg-rose-200" aria-hidden>
              <span className="bg-ink-700 transition-[width] duration-500 ease-out" style={{ width: grown ? `${pct}%` : '0%' }} />
            </span>
          )}
          <span className={`mt-1 block text-xs ${row.gap > 0 ? 'font-medium text-rose-700' : 'text-slate-600'}`}>
            {row.ideal === 0 ? 'Jumlah ideal belum diisi' : row.gap > 0 ? `Kurang ${num.format(row.gap)} orang` : 'Semua jabatan terisi'}
          </span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-600 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && (
        <ul id={panelId} className="space-y-1.5 bg-slate-50 px-4 py-3 text-sm sm:px-5">
          {positions.length === 0 ? (
            <li className="text-slate-600">Belum ada jabatan dengan karyawan atau jumlah ideal.</li>
          ) : (
            positions.map((p) => {
              const short = p.ideal - p.actual;
              return (
                <li key={p.positionId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
                  <span className="truncate text-slate-800">{p.title}</span>
                  <span className="tabular-nums">
                    <span className="text-slate-700">{num.format(p.actual)}/{num.format(p.ideal)}</span>
                    {short > 0 && <span className="ml-2 font-medium text-rose-700">kurang {num.format(short)}</span>}
                    {p.ideal > 0 && short < 0 && <span className="ml-2 text-slate-600">lebih {num.format(-short)}</span>}
                  </span>
                </li>
              );
            })
          )}
        </ul>
      )}
    </li>
  );
}
