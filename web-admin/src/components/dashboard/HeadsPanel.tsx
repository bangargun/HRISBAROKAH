'use client';

import React from 'react';
import type { KpiSummaryData } from '@/components/kpi/KpiSummary';
import { MONTHS, fmtScore } from '@/components/kpi/shared';
import { Empty, GRADE_COLOR, LINK, OnOpen, Panel } from './shared';

/** Peringkat Kepala Cabang bulan berjalan, dari hasil outlet. Terpisah dari peringkat kru. */
export default function HeadsPanel({ data, onOpen }: { data: KpiSummaryData; onOpen: OnOpen }) {
  const ranked = data.outlets.filter((o) => o.grade && o.manager);
  const waiting = data.outlets.filter((o) => !o.grade && o.manager);
  return (
    <Panel
      id="dash-heads"
      title="Kepala cabang terbaik"
      note={`Hasil outlet, ${MONTHS[data.month - 1]} ${data.year}`}
      action={onOpen && <button type="button" onClick={() => onOpen('performance', 'kpi-outlet')} className={LINK}>Buka penilaian</button>}
    >
      {ranked.length === 0 ? <Empty>Belum ada kepala cabang yang datanya cukup untuk diperingkat.</Empty> : (
        <ol className="space-y-3 px-4 pb-4 pt-1 text-sm sm:px-5">
          {ranked.map((o, i) => (
            <li key={o.scopeId} className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-3">
              <span className="text-right font-semibold tabular-nums text-slate-600">{i + 1}</span>
              <span className="min-w-0">
                <span className="block truncate font-medium text-slate-900">{o.manager}</span>
                <span className="block truncate text-xs text-slate-600">{o.name}</span>
                <span className="mt-1 block h-1.5 rounded-r bg-slate-100" aria-hidden><span className="block h-full rounded-r" style={{ width: `${o.score}%`, background: GRADE_COLOR[o.grade!] }} /></span>
              </span>
              <span className="text-right tabular-nums text-slate-900"><span className="font-semibold">{fmtScore(o.score)}</span> <span className="text-slate-600">{o.grade}</span></span>
            </li>
          ))}
        </ol>
      )}
      {waiting.length > 0 && (
        <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-600 sm:px-5">Data belum lengkap: {waiting.map((o) => o.manager).join(', ')}.</p>
      )}
    </Panel>
  );
}
