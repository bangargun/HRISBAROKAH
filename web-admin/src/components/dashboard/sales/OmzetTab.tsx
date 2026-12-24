'use client';

import React, { useEffect, useState } from 'react';
import { dayMonth, num, parseYmd, useMounted, weekdayDate } from '../shared';
import type { TabProps } from './SalesCard';
import { Delta, Dot, FOOT, LineChart, Shop, Status, Swatch, dates, outletColor, pct, plusDays, rp, short, useSales } from './shared';

interface OutletPeriod extends Shop {
  current: number;
  count: number;
  /** null: outlet belum tercatat di masa pembanding */
  previous: number | null;
  days: number[];
  previousDays: number[];
  hours?: number[] | null;
  previousHours?: number[] | null;
}
interface Period {
  key: 'today' | 'yesterday' | 'week' | 'month' | 'lastMonth' | 'custom';
  from: string;
  to: string;
  prev: { from: string; to: string };
  partial: boolean;
  outlets: OutletPeriod[];
}
export interface Overview { today: string; asOf: string; periods: Period[] }

const weekdayName = new Intl.DateTimeFormat('id-ID', { weekday: 'long' });
const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });
const LABEL: Record<Period['key'], string> = { today: 'Hari ini', yesterday: 'Kemarin', week: 'Senin–Minggu ini', month: 'Bulan ini', lastMonth: 'Bulan lalu', custom: 'Tanggal pilihan' };
const hourLabel = (i: number) => `${String((i + 2) % 24).padStart(2, '0')}.00`;
const sum = (list: number[]) => list.reduce((n, v) => n + v, 0);
/** Jumlah tiap posisi dari beberapa deret (per jam atau per hari). */
const addUp = (lists: number[][]) => (lists.length ? lists[0].map((_, i) => sum(lists.map((l) => l[i] ?? 0))) : []);

/** Total satu periode; persen hanya dari outlet yang juga punya angka di masa pembanding. */
export function totals(outlets: OutletPeriod[]) {
  const both = outlets.filter((o) => o.previous !== null);
  return { current: sum(outlets.map((o) => o.current)), change: pct(sum(both.map((o) => o.current)), sum(both.map((o) => o.previous!))), fresh: outlets.filter((o) => o.previous === null && o.current > 0) };
}

const versus = (p: Period) =>
  p.key === 'today' || p.key === 'yesterday' ? `${weekdayName.format(parseYmd(p.prev.from))} lalu` : p.key === 'week' ? 'minggu lalu' : dates(p.prev.from, p.prev.to);

export default function OmzetTab({ outlet, today, onLoaded }: TabProps) {
  const [range, setRange] = useState({ from: '', to: '' });
  const [picked, setPicked] = useState<Period['key']>('today');
  const ready = !!range.from && !!range.to && range.from <= range.to;
  const { data, stale, error, busy, load } = useSales<Overview>(ready ? `?from=${range.from}&to=${range.to}` : '', true);
  useEffect(() => {
    if (data) onLoaded(data.periods[0].outlets, data.today);
  }, [data, onLoaded]);
  if (!data) return <Status error={error} hasData={false} load={load} />;

  const shown = (p: Period) => (outlet ? p.outlets.filter((o) => o.mris === outlet) : p.outlets);
  const period = data.periods.find((p) => p.key === picked) ?? data.periods[0];
  const setDate = (patch: Partial<typeof range>) => {
    const next = { ...range, ...patch };
    setRange(next);
    setPicked(next.from && next.to && next.from <= next.to ? 'custom' : 'today');
  };
  const tile = 'min-h-[5.75rem] border-b border-r border-slate-100 px-4 py-3 text-left';

  return (
    <>
      {error && <Status error={error} hasData load={load} />}
      <div className="grid grid-cols-2 border-slate-200 lg:grid-cols-[1.2fr_1fr_1fr_1fr_1fr_1.1fr]">
        {data.periods.filter((p) => p.key !== 'custom').map((p) => {
          const t = totals(shown(p));
          const on = period.key === p.key;
          return (
            <button key={p.key} type="button" aria-pressed={on} onClick={() => setPicked(p.key)} className={`${tile} focus-visible:!-outline-offset-2 ${p.key === 'today' ? 'col-span-2 lg:col-span-1' : ''} ${on ? 'bg-ink-800 text-white' : 'hover:bg-slate-50'}`}>
              <span className={`block text-sm ${on ? 'text-slate-200' : 'text-slate-600'}`}>{LABEL[p.key]}</span>
              <span className={`my-0.5 block whitespace-nowrap text-xl font-bold tabular-nums ${on ? 'text-white' : 'text-slate-900'}`}>{short(t.current)}</span>
              <span className={`block text-xs ${on ? 'text-slate-200' : 'text-slate-600'}`}>
                {t.current === 0 && p.partial ? 'belum ada penjualan' : <><Delta value={t.change} onDark={on} />{t.change !== null && <> dari {versus(p)}</>}</>}
              </span>
            </button>
          );
        })}
        <fieldset className={`${tile} col-span-2 min-w-0 lg:col-span-1 ${period.key === 'custom' ? 'bg-ink-800 text-white' : ''}`}>
          <legend className="sr-only">Pilih tanggal sendiri</legend>
          <span className={`block text-sm ${period.key === 'custom' ? 'text-slate-200' : 'text-slate-600'}`}>Pilih tanggal</span>
          {(['from', 'to'] as const).map((k) => (
            <label key={k} className="mt-1 flex items-center gap-2 text-xs">
              <span className="w-11 shrink-0">{k === 'from' ? 'Dari' : 'Sampai'}</span>
              <input type="date" value={range[k]} max={k === 'from' && range.to ? range.to : today} min={k === 'to' ? range.from || undefined : undefined} onChange={(e) => setDate({ [k]: e.target.value })} className="input min-h-11 min-w-0 px-2 py-0.5 text-xs sm:min-h-7" />
            </label>
          ))}
        </fieldset>
      </div>
      {picked === 'custom' && stale ? (
        !error && <div role="status" aria-label="Memuat tanggal pilihan" className="h-80 animate-pulse bg-slate-50" />
      ) : (
        <Detail key={`${period.key}${outlet}`} period={period} outlets={shown(period)} asOf={data.asOf} today={data.today} />
      )}
      <p className={FOOT}>
        Diperbarui tiap menit, terakhir {clock.format(new Date(data.asOf))}{busy ? ', sedang memperbarui' : ''}. Hari dihitung pukul 02.00 sampai 02.00, sama dengan MRIS.
      </p>
    </>
  );
}

function Detail({ period: p, outlets, asOf, today }: { period: Period; outlets: OutletPeriod[]; asOf: string; today: string }) {
  const grown = useMounted();
  const t = totals(outlets);
  const rows = [...outlets].sort((a, b) => b.current - a.current);
  const max = Math.max(1, ...rows.flatMap((o) => [o.current, o.previous ?? 0]));
  const day = p.from === p.to;
  const live = p.to === today;
  const title = p.key === 'custom' ? dates(p.from, p.to) : LABEL[p.key].toLowerCase();
  const vs = `${versus(p)}${p.partial ? ', sampai jam yang sama' : ''}`;
  const scope = outlets.length === 1 ? outlets[0].name : 'semua outlet';

  let chart: React.ReactNode = null;
  let busiest: React.ReactNode = null;
  const legend = (
    <p className="mt-0.5 flex flex-wrap gap-x-4 text-sm text-slate-600">
      <Swatch color="#c2530f">{p.key === 'custom' ? dates(p.from, p.to) : LABEL[p.key]}</Swatch>
      <Swatch color="#a98d79">{versus(p).replace(/^./, (c) => c.toUpperCase())}</Swatch>
    </p>
  );
  if (day) {
    const hours = addUp(outlets.flatMap((o) => (o.hours ? [o.hours] : [])));
    const before = addUp(outlets.flatMap((o) => (o.previousHours ? [o.previousHours] : [])));
    const now = (new Date(asOf).getHours() + 22) % 24;
    const used = Array.from({ length: 24 }, (_, i) => i).filter((i) => (hours[i] ?? 0) > 0 || (before[i] ?? 0) > 0);
    if (used.length > 1) {
      const slots = Array.from({ length: used[used.length - 1] - used[0] + 1 }, (_, i) => used[0] + i);
      const top = hours.length ? hours.indexOf(Math.max(...hours)) : -1;
      chart = (
        <>
          <h3 className="text-sm font-semibold text-slate-900">Omzet per jam, {scope}</h3>
          {legend}
          <LineChart
            caption={`Omzet per jam ${title}, ${scope}`}
            labels={slots.map((i) => hourLabel(i).slice(0, 2))}
            titles={slots.map((i) => `${hourLabel(i)}–${hourLabel(i + 1)}${live && i === now ? ', masih berjalan' : ''}`)}
            running={live}
            series={[
              { label: versus(p), color: '#a98d79', values: slots.map((i) => (before.length ? before[i] : null)) },
              { label: LABEL[p.key], color: '#c2530f', strong: true, values: slots.map((i) => (live && i > now ? null : hours[i] ?? 0)) },
            ]}
            format={rp}
            axis={(n) => (n ? short(n).replace('Rp ', '').replace(',0', '') : '0')}
          />
        </>
      );
      if (top >= 0 && hours[top] > 0) busiest = <p className="mt-2 text-sm text-slate-700">Jam paling ramai <span className="font-semibold text-slate-900">{hourLabel(top)}–{hourLabel(top + 1)}</span>, {short(hours[top])}.</p>;
    }
  } else {
    const days = addUp(outlets.map((o) => o.days));
    const before = addUp(outlets.map((o) => o.previousDays));
    const list = days.map((_, i) => plusDays(p.from, i));
    const known = outlets.some((o) => o.previous !== null);
    const top = days.indexOf(Math.max(...days));
    chart = (
      <>
        <h3 className="text-sm font-semibold text-slate-900">Omzet per hari, {scope}</h3>
        {legend}
        <LineChart
          caption={`Omzet per hari ${title}, ${scope}`}
          labels={list.map((d) => (list.length <= 7 ? weekdayDate.format(parseYmd(d)).split(',')[0] : dayMonth.format(parseYmd(d))))}
          titles={list.map((d) => `${weekdayDate.format(parseYmd(d))}${d === today ? ', masih berjalan' : ''}`)}
          running={live}
          series={[
            { label: versus(p), color: '#a98d79', values: list.map((_, i) => (known ? before[i] ?? null : null)) },
            { label: p.key === 'custom' ? 'Omzet' : LABEL[p.key], color: '#c2530f', strong: true, values: days },
          ]}
          format={rp}
          axis={(n) => (n ? short(n).replace('Rp ', '').replace(',0', '') : '0')}
        />
      </>
    );
    if (days[top] > 0) busiest = <p className="mt-2 text-sm text-slate-700">Hari paling ramai <span className="font-semibold text-slate-900">{weekdayDate.format(parseYmd(list[top]))}</span>, {short(days[top])}.</p>;
  }

  return (
    <div className={`grid ${chart ? 'lg:grid-cols-[1.12fr_1fr]' : ''}`}>
      <div className="p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h3 className="text-sm font-semibold text-slate-900">Omzet {title} per outlet</h3>
          {t.change !== null && <span className="flex items-center gap-1.5 text-sm text-slate-600"><span aria-hidden className="h-3.5 w-0.5 bg-ink" />{vs}</span>}
        </div>
        {p.key === 'custom' && <p className="mt-1 text-sm text-slate-700">Total <span className="font-semibold text-slate-900">{rp(t.current)}</span> <Delta value={t.change} />{t.change !== null && ` dari ${versus(p)}`}</p>}
        <ol className="mt-1">
          {rows.map((o) => (
            <li key={o.mris} className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1 text-sm sm:grid-cols-[minmax(0,1fr)_7rem_5rem]">
              <span className="col-span-2 text-slate-900 sm:col-span-1"><Dot name={o.name} />{o.name}</span>
              <span className="font-semibold tabular-nums text-slate-900 sm:text-right" title={`${num.format(o.count)} struk`}>{rp(o.current)}</span>
              <span className="text-right">{o.previous === null ? <span className="text-slate-600">baru</span> : o.previous === 0 ? <span aria-hidden className="text-slate-600">–</span> : <Delta value={pct(o.current, o.previous)} />}</span>
              <span aria-hidden className="relative col-span-full h-2 rounded-r bg-slate-100">
                <span className="absolute inset-y-0 left-0 rounded-r transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: grown ? `${(o.current / max) * 100}%` : '0%', background: outletColor(o.name) }} />
                {!!o.previous && <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: `calc(${(o.previous / max) * 100}% - 2px)` }} />}
              </span>
            </li>
          ))}
        </ol>
        {t.change !== null && t.fresh.length > 0 && (
          <p className="mt-3 text-sm text-slate-600">Persen total tidak menghitung {t.fresh.map((o) => o.name).join(', ')}, karena belum tercatat di {versus(p)}.</p>
        )}
      </div>
      {chart && <div className="min-w-0 border-t border-slate-100 p-4 sm:p-5 lg:border-l lg:border-t-0">{chart}{busiest}</div>}
    </div>
  );
}
