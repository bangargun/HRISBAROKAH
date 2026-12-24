'use client';

import React, { useState } from 'react';
import { ymd } from '../shared';
import OmzetTab from './OmzetTab';
import CompareTab from './CompareTab';
import PricesTab from './PricesTab';
import ReportTab from './ReportTab';
import type { Shop } from './shared';

const TABS = [
  { id: 'omzet', label: 'Omzet' },
  { id: 'compare', label: 'Perbandingan' },
  { id: 'prices', label: 'Harga bahan' },
  { id: 'report', label: 'Rapor outlet' },
] as const;
const fullDate = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export interface TabProps {
  /** Nama outlet di MRIS; kosong = semua */
  outlet: string;
  /** Hari penjualan menurut MRIS, berganti pukul 02.00 */
  today: string;
  /** Daftar outlet dan hari penjualan dari jawaban terakhir */
  onLoaded: (shops: Shop[], today?: string) => void;
}

/** Penjualan outlet dari MRIS: omzet, perbandingan, harga bahan, dan rapor outlet. */
export default function SalesCard() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('omzet');
  const [outlet, setOutlet] = useState('');
  const [shops, setShops] = useState<Shop[]>([]);
  const [today, setToday] = useState(() => ymd(new Date(Date.now() - 2 * 3_600_000)));
  const onLoaded = React.useCallback((list: Shop[], day?: string) => {
    setShops(list);
    if (day) setToday(day);
  }, []);
  const Tab = { omzet: OmzetTab, compare: CompareTab, prices: PricesTab, report: ReportTab }[tab];
  const [y, m, d] = today.split('-').map(Number);

  const move = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const next = TABS[(TABS.findIndex((t) => t.id === tab) + step + TABS.length) % TABS.length];
    setTab(next.id);
    document.getElementById(`sales-tab-${next.id}`)?.focus();
  };

  return (
    <section id="dash-sales" tabIndex={-1} className="card scroll-mt-4 overflow-hidden" aria-labelledby="sales-title">
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-3 pt-4 sm:px-5">
        <div>
          <h2 id="sales-title" className="text-lg font-bold text-slate-900">Penjualan outlet</h2>
          <p className="text-sm text-slate-600">{fullDate.format(new Date(y, m - 1, d))}</p>
        </div>
        {tab !== 'compare' && shops.length > 1 && (
          <select aria-label="Outlet" value={outlet} onChange={(e) => setOutlet(e.target.value)} className="input min-h-11 w-full sm:min-h-9 sm:w-auto sm:py-1.5">
            <option value="">Semua outlet</option>
            {shops.map((s) => <option key={s.mris} value={s.mris}>{s.name}</option>)}
          </select>
        )}
      </div>
      <div role="tablist" aria-label="Isi penjualan outlet" onKeyDown={move} className="flex gap-1 overflow-x-auto border-b border-slate-200 px-2 sm:px-3">
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`sales-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls="sales-panel"
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            className={`min-h-11 whitespace-nowrap border-b-[3px] px-3 text-sm focus-visible:!-outline-offset-2 ${tab === t.id ? 'border-brand-500 font-semibold text-slate-900' : 'border-transparent font-medium text-slate-600 hover:text-slate-900'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="sales-panel" aria-labelledby={`sales-tab-${tab}`}>
        <Tab outlet={outlet} today={today} onLoaded={onLoaded} />
      </div>
    </section>
  );
}
