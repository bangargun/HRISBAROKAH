'use client';

import React from 'react';
import { DashboardData, Empty, LINK, OnOpen, Panel, num, rupiah, useMounted } from './shared';

export default function BreaksPanel({ data, onOpen }: { data: DashboardData; onOpen: OnOpen }) {
  const b = data.breaksOver;
  const top = b.top.slice(0, 5);
  const max = Math.max(1, ...top.map((e) => e.days));
  const grown = useMounted();
  return (
    <Panel
      id="dash-breaks"
      title="Istirahat telat terbanyak"
      note={b.days > 0 ? `${num.format(b.days)} hari telat kembali, denda ${rupiah.format(b.penalty)}` : undefined}
      action={onOpen && <button type="button" onClick={() => onOpen('payroll', 'attendance-month')} className={LINK}>Rekap istirahat</button>}
    >
      {top.length === 0 ? (
        <Empty>Tidak ada yang telat kembali dari istirahat di rentang ini.</Empty>
      ) : (
        <ol className="space-y-3 px-4 pb-4 pt-1 sm:px-5">
          {top.map((e) => (
            <li key={e.employeeId} className="text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate">
                  <span className="font-medium text-slate-900">{e.fullName}</span>
                  <span className="text-xs text-slate-600"> · {e.outlet}</span>
                </span>
                <span className="shrink-0 tabular-nums font-semibold text-slate-900">{num.format(e.days)} hari</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-sm bg-slate-100" aria-hidden>
                <div className="h-full bg-amber-600 transition-[width] duration-500 ease-out" style={{ width: grown ? `${(e.days / max) * 100}%` : '0%' }} />
              </div>
              <p className="mt-1 text-xs tabular-nums text-slate-600">
                Lewat {num.format(e.lateMinutes)} menit, denda {rupiah.format(e.penalty)}
              </p>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
