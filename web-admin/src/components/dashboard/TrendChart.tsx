'use client';

import React, { useEffect, useRef, useState } from 'react';
import { DashboardData, OnOpen, Panel, Empty, dayRate, num, oneDecimal, parseYmd, useMounted, weekdayDate, ymd } from './shared';

// Warna status sama dengan label di modul presensi. Tiap segmen dipisah garis putih 1px, jadi cukup >= 3:1 terhadap putih.
const SERIES = [
  { key: 'onTime', label: 'Hadir tepat waktu', className: 'bg-[#1f8a5b]' },
  { key: 'late', label: 'Telat', className: 'bg-amber-600' },
  { key: 'absent', label: 'Alpa', className: 'bg-rose-600' },
  { key: 'leave', label: 'Cuti, izin, sakit', className: 'bg-sky-600' },
  { key: 'off', label: 'Off', className: 'bg-slate-300' },
] as const;
type SeriesKey = (typeof SERIES)[number]['key'];

export default function TrendChart({ data, onOpen }: { data: DashboardData; onOpen: OnOpen }) {
  const today = ymd(new Date());
  const days = data.daily.map((d) => ({
    ...d,
    onTime: Math.max(0, d.present - d.late),
    total: d.present + d.absent + d.leave + d.off,
    state: d.date < today ? 'done' : d.date === today ? 'today' : 'future',
  }));
  const max = Math.max(1, ...days.map((d) => d.total));
  const [tip, setTip] = useState<{ i: number; left: number } | null>(null);
  const active = tip?.i ?? null;
  const wrap = useRef<HTMLDivElement>(null);
  // Tooltip ditaruh di atas batang yang disorot, ditahan di dalam panel (juga saat grafik digeser di HP)
  const show = (i: number, el: HTMLElement) => {
    const box = wrap.current?.getBoundingClientRect();
    if (!box) return;
    const r = el.getBoundingClientRect();
    const W = 208;
    setTip({ i, left: Math.min(Math.max(r.left + r.width / 2 - box.left - W / 2, 0), box.width - W) });
  };
  const grown = useMounted();
  const scroller = useRef<HTMLDivElement>(null);
  // Di HP grafik digeser ke kanan: hari terbaru yang paling sering dicari
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [data]);

  const totals = SERIES.map((s) => ({ ...s, value: days.reduce((n, d) => n + d[s.key], 0) }));
  const step = Math.max(1, Math.ceil(days.length / 12));
  const open = (date: string) => {
    try {
      sessionStorage.setItem('hris.dailyDate', date);
      // Dashboard sedang fokus ke satu resto: buka presensi resto itu juga
      if (data.outlets.length === 1) sessionStorage.setItem('hris.dailyOutlet', data.outlets[0].id);
      else sessionStorage.removeItem('hris.dailyOutlet');
    } catch {
      // Penyimpanan sesi tidak tersedia; modul presensi tetap terbuka di tanggal bawaannya
    }
    onOpen?.('payroll', 'daily-timesheet');
  };
  const hasData = days.some((d) => d.state !== 'future' && d.total > 0);
  const a = active !== null ? days[active] : null;

  return (
    <Panel
      id="dash-trend"
      title="Kehadiran per hari"
      note={`Jumlah kru per hari menurut status.${onOpen ? ' Klik satu hari untuk membuka presensi hariannya.' : ''}`}
      className="lg:col-span-2"
    >
      {!hasData ? (
        <Empty>Belum ada jadwal kerja di rentang ini, jadi belum ada kehadiran yang bisa dihitung.</Empty>
      ) : (
        <>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 px-4 text-xs text-slate-700 sm:px-5" aria-label="Keterangan warna dan total rentang">
            {totals.map((s) => (
              <li key={s.key} className="flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-sm ${s.className}`} aria-hidden />
                {s.label} <span className="font-semibold tabular-nums text-slate-900">{num.format(s.value)}</span>
              </li>
            ))}
          </ul>

          <div ref={wrap} className="relative mt-3 px-4 pb-4 sm:px-5">
            {/* Garis bantu skala; angka di kiri atas */}
            <div className="pointer-events-none absolute inset-x-4 top-0 h-44 sm:inset-x-5" aria-hidden>
              <div className="absolute inset-x-0 top-0 border-t border-dashed border-slate-200" />
              <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-slate-200" />
              <span className="absolute -top-2 right-0 bg-white pl-1 text-[12px] tabular-nums text-slate-600">{num.format(max)} orang</span>
            </div>

            <div ref={scroller} className="overflow-x-auto overscroll-x-contain" onMouseLeave={() => setTip(null)}>
              <ol className="relative flex h-52 min-w-full items-stretch gap-0.5" aria-label="Kehadiran per hari">
                {days.map((d, i) => {
                  const label = weekdayDate.format(parseYmd(d.date));
                  const bar = (
                    <span className="flex h-44 flex-col-reverse items-stretch">
                      {SERIES.map((s) =>
                        d[s.key] > 0 ? (
                          <span
                            key={s.key}
                            className={`${s.className} border-t border-white transition-[height] duration-300 ease-out first:border-t-0`}
                            style={{ height: grown ? `${(d[s.key] / max) * 100}%` : '0%' }}
                          />
                        ) : null,
                      )}
                    </span>
                  );
                  const dayNum = (
                    <span className={`mt-1 block text-center text-[12px] tabular-nums text-slate-600 ${i % step ? 'sm:invisible' : ''}`}>
                      {parseYmd(d.date).getDate()}
                    </span>
                  );
                  if (d.state === 'future')
                    return (
                      <li key={d.date} className="min-w-11 flex-1 sm:min-w-[0.75rem]">
                        <span className="sr-only">{label}, belum terjadi</span>
                        <span className="flex h-44 items-end">
                          <span className="block h-1/3 w-full rounded-t-sm border border-dashed border-slate-300" />
                        </span>
                        {dayNum}
                      </li>
                    );
                  return (
                    <li key={d.date} className="min-w-11 flex-1 sm:min-w-[0.75rem]">
                      <button
                        type="button"
                        onClick={() => open(d.date)}
                        onMouseEnter={(e) => show(i, e.currentTarget)}
                        onFocus={(e) => show(i, e.currentTarget)}
                        onBlur={() => setTip(null)}
                        aria-label={`${label}${d.state === 'today' ? ' (hari ini, belum selesai)' : ''}: ${num.format(d.present)} hadir, ${num.format(d.late)} telat, ${num.format(d.absent)} alpa, ${num.format(d.leave)} cuti izin sakit, ${num.format(d.off)} off.${onOpen ? ' Buka presensi harian.' : ''}`}
                        className={`group block w-full rounded-sm transition-opacity duration-150 ${onOpen ? '' : 'cursor-default'} ${
                          d.state === 'today' ? 'opacity-50 hover:opacity-70' : active !== null && active !== i ? 'opacity-60' : ''
                        }`}
                      >
                        <span className="block rounded-sm ring-slate-400 group-hover:ring-1">{bar}</span>
                        {dayNum}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>

            {a && (
              <div
                className="pointer-events-none absolute top-2 z-10 w-52 rounded-md border border-ink-600 bg-ink-800 p-3 text-xs text-slate-300 shadow-lg"
                style={{ left: tip!.left }}
                aria-hidden
              >
                <p className="text-sm font-semibold text-white">
                  {weekdayDate.format(parseYmd(a.date))}
                  {a.state === 'today' && <span className="font-normal text-slate-300"> · belum selesai</span>}
                </p>
                <p className="mb-1.5 text-slate-300">
                  Kehadiran {dayRate(a) === null ? 'belum ada' : `${oneDecimal.format(dayRate(a)!)}%`}
                </p>
                <dl className="space-y-0.5">
                  {SERIES.map((s) => (
                    <div key={s.key} className="flex items-center justify-between gap-3">
                      <dt className="flex items-center gap-1.5">
                        <span className={`h-2 w-2 rounded-sm ${s.className}`} />
                        {s.label}
                      </dt>
                      <dd className="font-semibold tabular-nums text-white">{num.format(a[s.key as SeriesKey])}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-ink-600 pt-1">
                    <dt>Istirahat telat</dt>
                    <dd className="font-semibold tabular-nums text-white">{num.format(a.breaksLate)}</dd>
                  </div>
                </dl>
              </div>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}
