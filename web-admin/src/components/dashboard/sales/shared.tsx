'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { dayMonth, num, oneDecimal, parseYmd, ymd } from '../shared';

/** Satu outlet: nama di MRIS (kunci) dan nama cabang HRIS pasangannya. */
export interface Shop { mris: string; outletId: string | null; name: string }

/** Warna merek untuk batang dan titik, senada dengan kepala kartu cabang. */
const BRAND_COLOR: [RegExp, string][] = [
  [/pecel\s*lele/i, '#cda02f'],
  [/bakar/i, '#b8504a'],
  [/pecak/i, '#5b9fc4'],
];
export const outletColor = (name: string) => BRAND_COLOR.find(([re]) => re.test(name))?.[1] ?? '#5f5488';
export const Dot = ({ name }: { name: string }) => <span aria-hidden className="mr-2 inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: outletColor(name) }} />;

const twoDecimal = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const rp = (n: number) => `${n < 0 ? '−' : ''}Rp ${num.format(Math.abs(Math.round(n)))}`;
/** Ringkas: Rp 12,3 jt, Rp 1,25 M */
export const short = (n: number) => (n >= 1e9 ? `Rp ${twoDecimal.format(n / 1e9)} M` : n >= 1e6 ? `Rp ${oneDecimal.format(n / 1e6)} jt` : rp(n));
export const pct = (now: number, before: number | null) => (before ? (now / before - 1) * 100 : null);
export const dates = (from: string, to: string) => {
  const [a, b] = [parseYmd(from), parseYmd(to)];
  if (from === to) return dayMonth.format(a);
  return from.slice(0, 7) === to.slice(0, 7) ? `${a.getDate()}–${dayMonth.format(b)}` : `${dayMonth.format(a)} – ${dayMonth.format(b)}`;
};
export const plusDays = (d: string, n: number) => {
  const x = parseYmd(d);
  x.setDate(x.getDate() + n);
  return ymd(x);
};

export function Delta({ value, onDark = false }: { value: number | null; onDark?: boolean }) {
  if (value === null) return <span className={onDark ? 'text-slate-300' : 'text-slate-600'}>belum ada pembanding</span>;
  const flat = Math.abs(value) < 0.05;
  const tone = flat ? '' : value > 0 ? (onDark ? 'text-emerald-200' : 'text-emerald-800') : onDark ? 'text-rose-200' : 'text-rose-700';
  return (
    <span className={`whitespace-nowrap font-semibold tabular-nums ${tone}`}>
      {flat ? 'sama' : <><span aria-hidden>{value > 0 ? '▲' : '▼'}</span><span className="sr-only">{value > 0 ? 'naik' : 'turun'}</span> {oneDecimal.format(Math.abs(value))}%</>}
    </span>
  );
}

const POLL_MS = 60_000;

/** Data penjualan; angka lama tetap tampil saat gagal memperbarui. `live`: diambil ulang tiap menit selama halaman terlihat. */
export function useSales<T>(path: string, live = false) {
  const [state, setState] = useState<{ path: string; data: T } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const latest = useRef(0);
  const load = useCallback(async () => {
    const id = ++latest.current;
    setBusy(true);
    try {
      const data = await apiFetch<T>(`/outlet-sales${path}`);
      if (id !== latest.current) return;
      setState({ path, data });
      setError(null);
    } catch (e) {
      if (id === latest.current) setError((e as Error).message);
    } finally {
      if (id === latest.current) setBusy(false);
    }
  }, [path]);
  useEffect(() => {
    load();
    return () => { latest.current++; };
  }, [load]);
  useEffect(() => {
    if (!live) return;
    const refresh = () => document.visibilityState === 'visible' && load();
    const timer = setInterval(refresh, POLL_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [live, load]);
  return { data: state?.data ?? null, /** Angka yang tampil masih dari pilihan sebelumnya */ stale: !!state && state.path !== path, error, busy, load };
}

/** Pesan gagal dan kerangka memuat, sama untuk keempat tab. */
export function Status({ error, hasData, load }: { error: string | null; hasData: boolean; load: () => void }) {
  if (error) {
    return (
      <div role="alert" className="mx-4 my-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 sm:mx-5">
        <span>{error}.{hasData && ' Angka di bawah adalah yang terakhir diterima.'}</span>
        <button type="button" onClick={load} className="btn btn-secondary btn-sm">Coba lagi</button>
      </div>
    );
  }
  return hasData ? null : <div role="status" aria-label="Memuat penjualan" className="h-80 animate-pulse bg-slate-50" />;
}

export const FOOT = 'border-t border-slate-100 px-4 py-3 text-sm text-slate-600 sm:px-5';

/** Lebar elemen dalam piksel, supaya tulisan grafik tidak ikut mengecil di HP. */
export function useWidth<E extends HTMLElement>() {
  const ref = useRef<E>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const o = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Batas sumbu yang bulat: 1, 2, 2,5 atau 5 kali kelipatan sepuluh. */
export function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].find((k) => k * p >= v) ?? 10) * p;
}

export interface Series { label: string; color: string; values: (number | null)[]; strong?: boolean }

/** Grafik garis dengan garis bidik; titik terakhir garis utama berlubang bila masih berjalan. */
export function LineChart({ labels, titles = labels, series, running = false, band, format, axis, caption }: {
  labels: string[];
  titles?: string[];
  series: Series[];
  running?: boolean;
  band?: { low: (number | null)[]; high: (number | null)[] };
  format: (n: number) => string;
  axis: (n: number) => string;
  caption: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  const H = 220, L = 52, R = 12, T = 12, B = 28;
  const all = [...series.flatMap((s) => s.values), ...(band ? band.high : [])].filter((v): v is number => v !== null);
  const lows = band ? band.low.filter((v): v is number => v !== null) : [];
  // Harga tidak dimulai dari nol: yang dibaca naik turunnya. Omzet selalu dari nol.
  const spread = lows.length ? Math.max(...all) - Math.min(...lows) || Math.max(...all) * 0.1 : 0;
  const min = lows.length ? Math.max(0, Math.min(...lows) - spread * 0.15) : 0;
  const max = lows.length ? Math.max(...all) + spread * 0.15 : niceMax(Math.max(0, ...all));
  const n = labels.length;
  const x = (i: number) => (n === 1 ? (L + width - R) / 2 : L + (i * (width - L - R)) / (n - 1));
  const y = (v: number) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  // Titik kosong memutus garis
  const runs = (values: (number | null)[]) => values.reduce<[number, number][][]>((out, v, i) => {
    if (v === null) return out[out.length - 1]?.length === 0 ? out : [...out, []];
    if (!out.length) out.push([]);
    out[out.length - 1].push([x(i), y(v)]);
    return out;
  }, []).filter((r) => r.length);
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((width - L) / 58))));
  const tip = at !== null && at < n ? at : null;
  return (
    <figure ref={ref} className="relative mt-3" onPointerLeave={() => setAt(null)}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label={caption} className="block" onPointerMove={(e) => {
          const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
          setAt(Math.min(n - 1, Math.max(0, Math.round(((px - L) / (width - L - R)) * (n - 1)))) || 0);
        }}>
          {[0, 0.5, 1].map((k) => {
            const v = min + (max - min) * k;
            return (
              <g key={k}>
                <line x1={L} x2={width - R} y1={y(v)} y2={y(v)} stroke="#d8e0e7" />
                <text x={L - 8} y={y(v) + 4} textAnchor="end" className="fill-slate-600 text-xs tabular-nums">{axis(v)}</text>
              </g>
            );
          })}
          {labels.map((l, i) => i % every === 0 && <text key={i} x={x(i)} y={H - 8} textAnchor="middle" className="fill-slate-600 text-xs">{l}</text>)}
          {band && runs(band.high).map((run, k) => {
            const low = runs(band.low)[k];
            return <polygon key={k} fill="#f3dcc9" points={[...run, ...[...low].reverse()].join(' ')} />;
          })}
          {tip !== null && <line x1={x(tip)} x2={x(tip)} y1={T} y2={H - B} stroke="#8897a5" />}
          {series.map((s) => (
            <g key={s.label}>
              {runs(s.values).map((run, k) => run.length > 1
                ? <polyline key={k} fill="none" stroke={s.color} strokeWidth={s.strong ? 3 : 2} strokeLinejoin="round" strokeLinecap="round" points={run.join(' ')} />
                : <circle key={k} cx={run[0][0]} cy={run[0][1]} r={3} fill={s.color} />)}
              {tip !== null && s.values[tip] != null && <circle cx={x(tip)} cy={y(s.values[tip]!)} r={5} fill={s.color} stroke="#fafcfd" strokeWidth={2} />}
              {running && s.strong && tip === null && (() => {
                const last = s.values.reduce<number>((l, v, i) => (v !== null ? i : l), -1);
                return last >= 0 && <circle cx={x(last)} cy={y(s.values[last]!)} r={4.5} fill="#fafcfd" stroke={s.color} strokeWidth={2.5} />;
              })()}
            </g>
          ))}
        </svg>
      )}
      {tip !== null && (
        <div aria-hidden className="pointer-events-none absolute top-0 z-10 w-52 rounded-md border border-ink-600 bg-ink-800 p-3 text-xs text-slate-200 shadow-lg" style={{ left: Math.min(Math.max(x(tip) - 104, 0), Math.max(0, width - 208)) }}>
          <p className="text-sm font-semibold text-white">{titles[tip]}</p>
          {series.map((s) => (
            <p key={s.label} className="mt-1 flex justify-between gap-3"><span>{s.label}</span><span className="font-semibold tabular-nums text-white">{s.values[tip] == null ? 'belum ada' : format(s.values[tip]!)}</span></p>
          ))}
          {band && band.low[tip] !== null && <p className="mt-1 flex justify-between gap-3"><span>Rentang</span><span className="tabular-nums text-white">{format(band.low[tip]!)} – {format(band.high[tip]!)}</span></p>}
        </div>
      )}
      {/* Isi grafik untuk pembaca layar */}
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead><tr><th>Waktu</th>{series.map((s) => <th key={s.label}>{s.label}</th>)}</tr></thead>
        <tbody>{labels.map((_, i) => <tr key={i}><th>{titles[i]}</th>{series.map((s) => <td key={s.label}>{s.values[i] == null ? 'belum ada' : format(s.values[i]!)}</td>)}</tr>)}</tbody>
      </table>
    </figure>
  );
}

export const Swatch = ({ color, children }: { color: string; children: React.ReactNode }) => (
  <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-1 w-4 rounded" style={{ background: color }} />{children}</span>
);
