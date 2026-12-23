'use client';

import React, { useEffect, useState } from 'react';
import { oneDecimal } from '../shared';
import type { TabProps } from './SalesCard';
import { Delta, Dot, FOOT, Shop, Status, dates, pct, plusDays, rp, useSales } from './shared';

interface Compare {
  today: string;
  a: { from: string; to: string; days: number };
  b: { from: string; to: string; days: number };
  outlets: (Shop & { a: number; b: number; weekdays: (number | null)[] })[];
}
const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function Range({ name, value, max, onChange }: { name: string; value: { from: string; to: string }; max: string; onChange: (v: { from: string; to: string }) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm text-slate-600">Rentang {name}</legend>
      <div className="mt-1 flex items-center gap-2 text-sm">
        <input type="date" aria-label={`Rentang ${name}, dari`} value={value.from} max={value.to || max} onChange={(e) => onChange({ ...value, from: e.target.value })} className="input min-h-11 min-w-0 px-2 sm:min-h-9 sm:py-1" />
        s.d.
        <input type="date" aria-label={`Rentang ${name}, sampai`} value={value.to} min={value.from} max={max} onChange={(e) => onChange({ ...value, to: e.target.value })} className="input min-h-11 min-w-0 px-2 sm:min-h-9 sm:py-1" />
      </div>
    </fieldset>
  );
}

export default function CompareTab({ today, onLoaded }: TabProps) {
  const [a, setA] = useState({ from: plusDays(today, -7), to: plusDays(today, -1) });
  const [b, setB] = useState({ from: plusDays(today, -14), to: plusDays(today, -8) });
  const [outlet, setOutlet] = useState('');
  const ok = (r: typeof a) => !!r.from && !!r.to && r.from <= r.to;
  const [path, setPath] = useState('');
  const next = ok(a) && ok(b) ? `/compare?aFrom=${a.from}&aTo=${a.to}&bFrom=${b.from}&bTo=${b.to}` : path;
  // Tanggal yang sedang diketik (belum lengkap) tidak mengganti tabel
  useEffect(() => setPath(next), [next]);
  return (
    <>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3 border-b border-slate-100 px-4 py-4 sm:px-5">
        <Range name="A" value={a} max={today} onChange={setA} />
        <span className="hidden pb-2 text-sm text-slate-600 sm:block">dibanding</span>
        <Range name="B" value={b} max={today} onChange={setB} />
      </div>
      {next && <Result path={next} outlet={outlet} setOutlet={setOutlet} onLoaded={onLoaded} />}
    </>
  );
}

function Result({ path, outlet, setOutlet, onLoaded }: { path: string; outlet: string; setOutlet: (v: string) => void; onLoaded: TabProps['onLoaded'] }) {
  const { data, error, stale, load } = useSales<Compare>(path);
  useEffect(() => {
    if (data) onLoaded(data.outlets, data.today);
  }, [data, onLoaded]);
  if (!data) return <Status error={error} hasData={false} load={load} />;
  // Panjang rentang berbeda: yang dibandingkan rata-rata per hari, bukan jumlahnya
  const perDay = data.a.days !== data.b.days;
  const div = (n: number, days: number) => (perDay ? n / Math.max(1, days) : n);
  const all = data.outlets.map((o) => ({ ...o, a: div(o.a, data.a.days), b: div(o.b, data.b.days) }));
  const rows = (outlet ? all.filter((o) => o.mris === outlet) : all).sort((x, y) => y.a - x.a);
  const grand = all.reduce((n, o) => n + o.a, 0);
  const total = { a: rows.reduce((n, o) => n + o.a, 0), b: rows.reduce((n, o) => n + o.b, 0) };
  const changes = rows.map((o) => pct(o.a, o.b));
  const scale = Math.max(10, ...changes.map((c) => Math.abs(c ?? 0)));
  const peak = Math.max(1, ...rows.flatMap((o) => o.weekdays.map((v) => v ?? 0)));
  const running = data.a.to >= data.today || data.b.to >= data.today;
  const signed = (n: number) => (n > 0 ? '+' : '') + rp(n);

  return (
    <div className={stale ? 'opacity-60' : ''} aria-busy={stale}>
      {error && <Status error={error} hasData load={load} />}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <p className="text-sm text-slate-700">
          {perDay ? `Panjang rentang berbeda (${data.a.days} dan ${data.b.days} hari), jadi yang dibandingkan rata-rata per hari.` : `Jumlah ${data.a.days} hari di tiap rentang.`}
          {running && ' Hari ini belum selesai.'}
        </p>
        <select aria-label="Outlet" value={outlet} onChange={(e) => setOutlet(e.target.value)} className="input min-h-11 w-full sm:min-h-9 sm:w-auto sm:py-1.5">
          <option value="">Semua outlet</option>
          {data.outlets.map((o) => <option key={o.mris} value={o.mris}>{o.name}</option>)}
        </select>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[46rem] text-sm tabular-nums">
          <thead className="table-head border-t">
            <tr>
              <th scope="col" className="min-w-60 px-4 py-2 text-left font-medium sm:px-5">Outlet{perDay && ', rata-rata per hari'}</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">A: {dates(data.a.from, data.a.to)}</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">B: {dates(data.b.from, data.b.to)}</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Selisih</th>
              <th scope="col" className="w-48 px-3 py-2 text-center font-medium">Turun | Naik</th>
              <th scope="col" className="px-4 py-2 whitespace-nowrap text-right font-medium sm:px-5">Porsi A</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((o, i) => {
              const c = changes[i];
              const w = c === null ? 0 : (Math.abs(c) / scale) * 28;
              return (
                <tr key={o.mris}>
                  <th scope="row" className="px-4 py-2.5 text-left font-medium text-slate-900 sm:px-5"><Dot name={o.name} />{o.name}</th>
                  <td className="whitespace-nowrap px-3 text-right font-semibold text-slate-900">{rp(o.a)}</td>
                  <td className="whitespace-nowrap px-3 text-right text-slate-700">{rp(o.b)}</td>
                  <td className="whitespace-nowrap px-3 text-right text-slate-700">{signed(o.a - o.b)}</td>
                  <td className="px-3">
                    <span className="relative block h-5">
                      <span aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-slate-400" />
                      {c !== null && <span aria-hidden className={`absolute inset-y-1 ${c >= 0 ? 'left-1/2 rounded-r bg-emerald-600' : 'right-1/2 rounded-l bg-rose-600'}`} style={{ width: `${w}%` }} />}
                      <span className="absolute inset-y-0 whitespace-nowrap text-xs leading-5" style={c === null ? { left: 'calc(50% + 6px)' } : c >= 0 ? { left: `calc(${50 + w}% + 6px)` } : { right: `calc(${50 + w}% + 6px)` }}>
                        <Delta value={c} />
                      </span>
                    </span>
                  </td>
                  <td className="px-4 text-right text-slate-700 sm:px-5">{grand ? `${oneDecimal.format((o.a / grand) * 100)}%` : '–'}</td>
                </tr>
              );
            })}
          </tbody>
          {rows.length > 1 && (
            <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
              <tr>
                <th scope="row" className="px-4 py-2.5 text-left sm:px-5">Semua outlet</th>
                <td className="whitespace-nowrap px-3 text-right">{rp(total.a)}</td>
                <td className="whitespace-nowrap px-3 text-right">{rp(total.b)}</td>
                <td className="whitespace-nowrap px-3 text-right">{signed(total.a - total.b)}</td>
                <td className="px-3 text-center"><Delta value={pct(total.a, total.b)} /></td>
                <td className="px-4 text-right sm:px-5">100%</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <div className="border-t border-slate-200 p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-slate-900">Senin sampai Minggu, rentang A</h3>
        <p className="text-sm text-slate-600">Rata-rata omzet tiap hari dalam juta rupiah. Makin gelap makin tinggi.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[36rem] table-fixed border-separate border-spacing-0.5 text-center text-sm tabular-nums">
            <thead className="text-xs text-slate-600"><tr><th scope="col" className="w-60 text-left font-medium">Outlet</th>{DAYS.map((d) => <th scope="col" key={d} className="font-medium">{d}</th>)}</tr></thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.mris}>
                  <th scope="row" className="pr-2 text-left font-normal text-slate-900">{o.name}</th>
                  {o.weekdays.map((v, i) => {
                    const q = v === null ? 0 : v / peak;
                    return <td key={i} className={`h-9 rounded-sm ${q > 0.5 ? 'text-white' : 'text-slate-900'}`} style={{ background: v === null ? undefined : `rgba(42, 67, 88, ${0.08 + q * 0.87})` }}>{v === null ? '–' : oneDecimal.format(v / 1e6)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className={FOOT}>Hari dihitung pukul 02.00 sampai 02.00, sama dengan MRIS. Tanda – berarti tidak ada penjualan di hari itu.</p>
    </div>
  );
}
