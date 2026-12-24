'use client';

import React, { useEffect, useState } from 'react';
import { dayMonth, num, parseYmd } from '../shared';
import type { TabProps } from './SalesCard';
import { FOOT, LineChart, Shop, Status, plusDays, rp, useSales } from './shared';

interface Prices {
  outlets: Shop[];
  items: {
    name: string;
    unit: string;
    count: number;
    outlets: { outlet: string; price: number; qty: number; count: number }[];
    weeks: { start: string; avg: number | null; low: number | null; high: number | null }[];
  }[];
}
const RANGES: [string, string, (today: string) => string][] = [
  ['7', '7 hari terakhir', (t) => plusDays(t, -6)],
  ['14', '14 hari terakhir', (t) => plusDays(t, -13)],
  ['30', '30 hari terakhir', (t) => plusDays(t, -29)],
  ['month', 'Bulan ini', (t) => `${t.slice(0, 7)}-01`],
];
const TOP = 10;

export default function PricesTab({ outlet, today, onLoaded }: TabProps) {
  const [range, setRange] = useState('7');
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const from = RANGES.find(([id]) => id === range)![2](today);
  const { data, error, stale, load } = useSales<Prices>(`/prices?from=${from}&to=${today}`);
  useEffect(() => {
    if (data) onLoaded(data.outlets);
  }, [data, onLoaded]);

  const items = data ? (all ? [...data.items].sort((a, b) => a.name.localeCompare(b.name, 'id')) : data.items.slice(0, TOP)) : [];
  const item = items.find((i) => i.name === picked) ?? items[0];
  const cell = 'px-2 py-2 text-right';

  return (
    <>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3 border-b border-slate-100 px-4 py-4 sm:px-5">
        <label className="text-sm text-slate-600">Rentang belanja
          <select value={range} onChange={(e) => setRange(e.target.value)} className="input mt-1 min-h-11 sm:min-h-9 sm:py-1.5">{RANGES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
        </label>
        <label className="text-sm text-slate-600">Bahan
          <select value={all ? 'all' : 'top'} onChange={(e) => setAll(e.target.value === 'all')} className="input mt-1 min-h-11 sm:min-h-9 sm:py-1.5"><option value="top">{TOP} paling sering dibeli</option><option value="all">Semua bahan</option></select>
        </label>
        <p className="flex gap-4 pb-2 text-sm text-slate-700">
          <span><span aria-hidden className="mr-1.5 inline-block h-3 w-3 rounded-sm bg-emerald-200 align-[-1px]" />Termurah</span>
          <span><span aria-hidden className="mr-1.5 inline-block h-3 w-3 rounded-sm bg-rose-200 align-[-1px]" />Termahal</span>
        </p>
      </div>
      {(!data || error) && <Status error={error} hasData={!!data} load={load} />}
      {data && items.length === 0 && <p className="empty-state">Belum ada belanja bahan di laporan harian outlet pada rentang ini.</p>}
      {data && item && (
        <div className={stale ? 'opacity-60' : ''} aria-busy={stale}>
          <div className="max-h-[32rem] overflow-auto">
            <table className="w-full min-w-[52rem] text-sm tabular-nums">
              <thead className="table-head sticky top-0 z-10">
                <tr>
                  <th scope="col" className="px-4 py-2 text-left font-medium sm:px-5">Bahan</th>
                  {data.outlets.map((o) => <th key={o.mris} scope="col" className={`w-28 px-2 py-2 text-right align-bottom font-medium ${o.mris === outlet ? 'text-slate-900 underline decoration-brand-500 decoration-2 underline-offset-4' : ''}`}>{o.name}</th>)}
                  <th scope="col" className="px-4 py-2 text-right align-bottom font-medium sm:px-5">Beda</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((i) => {
                  const prices = i.outlets.map((o) => o.price);
                  const [low, high] = [Math.min(...prices), Math.max(...prices)];
                  const on = i === item;
                  return (
                    <tr key={i.name} onClick={() => setPicked(i.name)} className={`cursor-pointer ${on ? 'bg-brand-50 shadow-[inset_4px_0_#c2530f]' : 'hover:bg-slate-50'}`}>
                      <th scope="row" className="p-0 text-left">
                        <button type="button" aria-pressed={on} className="min-h-11 w-full px-4 text-left focus-visible:!-outline-offset-2 sm:px-5"><span className="font-semibold text-slate-900">{i.name}</span> <span className="font-normal text-slate-600">/ {i.unit.toLowerCase()}</span></button>
                      </th>
                      {data.outlets.map((o) => {
                        const p = i.outlets.find((x) => x.outlet === o.mris);
                        if (!p) return <td key={o.mris} className={`${cell} text-slate-600`}>–</td>;
                        const mark = high === low ? '' : p.price === low ? 'bg-emerald-200 font-semibold' : p.price === high ? 'bg-rose-200 font-semibold' : '';
                        return (
                          <td key={o.mris} className={cell}>
                            <span className={`inline-block rounded px-1.5 py-0.5 text-slate-900 ${mark}`}>{num.format(p.price)}{mark && <span className="sr-only">{p.price === low ? ', termurah' : ', termahal'}</span>}</span>
                          </td>
                        );
                      })}
                      <td className={`${cell} px-4 text-slate-900 sm:px-5`}>{prices.length > 1 ? `${num.format(Math.round((high / low - 1) * 100))}%` : '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-200 p-4 sm:p-5">
            <h3 className="text-sm font-semibold text-slate-900">Harga {item.name} per minggu, 8 minggu terakhir</h3>
            <p className="mt-0.5 flex flex-wrap gap-x-4 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-1 w-4 rounded bg-brand-500" />Rata-rata semua outlet</span>
              <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-3 w-4 rounded-sm" style={{ background: '#f0cdb6' }} />Termurah sampai termahal, rupiah per {item.unit.toLowerCase()}</span>
            </p>
            <LineChart
              caption={`Harga ${item.name} per minggu`}
              labels={item.weeks.map((w) => dayMonth.format(parseYmd(w.start)))}
              titles={item.weeks.map((w) => `Minggu mulai ${dayMonth.format(parseYmd(w.start))}`)}
              series={[{ label: 'Rata-rata', color: '#c2530f', strong: true, values: item.weeks.map((w) => w.avg) }]}
              band={{ low: item.weeks.map((w) => w.low), high: item.weeks.map((w) => w.high) }}
              format={rp}
              axis={(n) => num.format(Math.round(n))}
            />
          </div>
        </div>
      )}
      <p className={FOOT}>Harga rata-rata dari laporan belanja harian outlet di MRIS, hanya untuk satuan yang paling sering dipakai. Tanda – berarti outlet tidak membeli bahan itu.</p>
    </>
  );
}
