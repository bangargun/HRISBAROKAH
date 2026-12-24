'use client';

import React, { useState } from 'react';
import { CrewScore, DashboardData, Empty, GRADE_COLOR, LINK, OnOpen, Panel, initials, num, oneDecimal, rangeLabel, useMounted } from './shared';

type Ranked = CrewScore & { rank: number };
const GRADES = ['A', 'B', 'C', 'D'] as const;
// Batas nilai huruf sama dengan kpiGrade di backend
const letter = (score: number) => (score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : 'D');

/** KPI kru: sebaran nilai dan sepuluh kru terbaik, untuk semua outlet atau satu outlet. */
export default function CrewPanel({ data, onOpen, narrow }: { data: DashboardData; onOpen: OnOpen; /** Berbagi baris dengan peringkat kepala cabang */ narrow?: boolean }) {
  const [outletId, setOutletId] = useState('');
  const crew = data.kpi.crew.filter((c) => !outletId || c.outletId === outletId);
  const complete = crew.filter((c) => c.complete);
  // Tanpa satu pun nilai lengkap, tampilkan nilai sementara dari kehadiran, ditandai jelas
  const provisional = complete.length === 0;
  const scored = provisional ? crew.filter((c) => c.attended) : complete;
  // Nilai sama, peringkat sama
  const ranked: Ranked[] = scored.map((c) => ({ ...c, rank: scored.findIndex((x) => x.score === c.score) + 1 }));
  const counts = GRADES.map((g) => ({ g, n: scored.filter((c) => letter(c.score) === g).length }));
  const rest = crew.length - scored.length;
  const tied = ranked.filter((c) => c.rank === 1).length;
  const average = scored.length ? scored.reduce((n, c) => n + c.score, 0) / scored.length : null;
  const periods = data.kpi.periods.map((p) => `${rangeLabel(p.start, p.end)}${p.end > data.range.to ? ' (berjalan)' : ''}`).join(', ');
  const key = outletId || 'all';

  return (
    <Panel
      id="dash-kpi"
      title="Kru terbaik"
      note={periods ? `Penilaian kerja periode gaji ${periods}` : 'Belum ada periode gaji di rentang ini.'}
      action={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {data.outlets.length > 1 && (
            <select aria-label="Outlet untuk peringkat kru" value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input w-auto max-w-full">
              <option value="">Semua outlet</option>
              {data.outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          )}
          {onOpen && <button type="button" onClick={() => onOpen('performance', 'kpi-matrix')} className={LINK}>Buka KPI Kru</button>}
        </div>
      }
    >
      {provisional && scored.length > 0 && (
        <p className="mx-4 mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 sm:mx-5">
          Nilai sementara dari kehadiran, istirahat, dan kasbon. Evaluasi 360° belum diisi, jadi peringkat masih bisa berubah.
        </p>
      )}
      {scored.length === 0 ? (
        <Empty>{crew.length === 0 ? 'Belum ada kru yang dinilai di rentang ini.' : 'Belum ada data kehadiran yang bisa dinilai di rentang ini.'}</Empty>
      ) : (
        <>
        {tied > 3 && (
          <p className="px-4 pb-2 text-sm text-slate-700 sm:px-5">{num.format(tied)} kru sama-sama di nilai tertinggi, jadi urutannya menurut abjad.</p>
        )}
        <div className={`grid gap-6 px-4 pb-5 pt-2 sm:px-5 ${narrow ? 'xl:grid-cols-[13rem_minmax(0,1fr)]' : 'lg:grid-cols-[15rem_minmax(0,1fr)_minmax(0,1fr)]'}`}>
          <Donut key={`d-${key}`} counts={counts} rest={rest} total={crew.length} average={average} />
          <Podium key={`p-${key}`} rows={ranked.slice(0, 3)} />
          <div className={narrow ? 'xl:col-span-2' : ''}><RankBars rows={ranked.slice(3, 10)} narrow={narrow} /></div>
        </div>
        </>
      )}
      <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-600 sm:px-5">Kepala cabang tidak ikut di peringkat ini; nilainya dari hasil outlet.</p>
    </Panel>
  );
}

function Donut({ counts, rest, total, average }: { counts: { g: string; n: number }[]; rest: number; total: number; average: number | null }) {
  const slices = [...counts.map((c) => ({ label: `Nilai ${c.g}`, n: c.n, color: GRADE_COLOR[c.g] })), { label: 'Belum lengkap', n: rest, color: GRADE_COLOR.none }].filter((s) => s.n > 0);
  let from = 0;
  // Celah 2 satuan antar irisan; satu irisan penuh tanpa celah
  const gap = slices.length > 1 ? 1.2 : 0;
  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-900">Sebaran nilai</h3>
      <div className="flex items-center gap-5 lg:block">
        <div className="relative mt-3 h-36 w-36 shrink-0 lg:mx-auto">
          <svg viewBox="0 0 120 120" className="-rotate-90" aria-hidden>
            {slices.map((s) => {
              const pct = (s.n / total) * 100;
              const el = <circle key={s.label} cx="60" cy="60" r="48" fill="none" stroke={s.color} strokeWidth="16" pathLength={100} strokeDasharray={`${Math.max(0.5, pct - gap)} 100`} strokeDashoffset={-from} />;
              from += pct;
              return el;
            })}
          </svg>
          <p className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl font-semibold leading-none text-slate-900">{average === null ? '–' : oneDecimal.format(average)}</span>
            <span className="mt-1 text-xs text-slate-600">rata-rata</span>
          </p>
        </div>
        <ul className="mt-3 flex-1 space-y-1 text-sm">
          {slices.map((s) => (
            <li key={s.label} className="flex items-center gap-2 text-slate-700">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
              {s.label}<span className="ml-auto font-semibold tabular-nums text-slate-900">{num.format(s.n)} kru</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// Urutan tampil 2-1-3: juara satu di tengah dan paling tinggi
const PODIUM = [{ idx: 1, base: 'h-[4.5rem]' }, { idx: 0, base: 'h-24' }, { idx: 2, base: 'h-14' }];

function Podium({ rows }: { rows: Ranked[] }) {
  const grown = useMounted();
  return (
    <ol className="grid grid-cols-3 items-end gap-2" aria-label="Tiga kru terbaik">
      {PODIUM.map(({ idx, base }) => {
        const r = rows[idx];
        if (!r) return <li key={idx} aria-hidden />;
        const first = idx === 0;
        return (
          <li key={r.employeeId} className="flex min-w-0 flex-col items-center text-center">
            <span aria-hidden className={`flex items-center justify-center rounded-full font-semibold ${first ? 'h-14 w-14 bg-brand-400 text-lg text-ink' : 'h-11 w-11 bg-ink-700 text-sm text-white'}`}>{initials(r.fullName)}</span>
            <span className="mt-2 line-clamp-2 w-full text-sm font-medium leading-tight text-slate-900">{r.fullName}</span>
            <span className="line-clamp-2 w-full text-xs text-slate-600">{r.outlet}</span>
            <span className={`mt-2 flex w-full flex-col items-center overflow-hidden rounded-t-md pt-1.5 transition-[height] duration-700 ease-out motion-reduce:transition-none ${first ? 'bg-brand-400 text-ink' : 'bg-ink-700 text-white'} ${grown ? base : 'h-0'}`}>
              <span className={`font-semibold leading-tight ${first ? 'text-2xl' : 'text-lg'}`}>{oneDecimal.format(r.score)}</span>
              <span className="text-xs">Peringkat {r.rank}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function RankBars({ rows, narrow }: { rows: Ranked[]; narrow?: boolean }) {
  if (rows.length === 0) return <p className="self-center text-sm text-slate-600">Peringkat berikutnya muncul setelah lebih banyak kru dinilai.</p>;
  return (
    <ol className={narrow ? 'grid gap-x-6 gap-y-2 text-sm xl:grid-cols-2' : 'space-y-2 text-sm'} aria-label="Peringkat berikutnya">
      {rows.map((r) => (
        <li key={r.employeeId} className="grid grid-cols-[1.75rem_minmax(0,1fr)_3rem] items-center gap-x-2">
          <span className="text-right tabular-nums text-slate-600">{r.rank}.</span>
          <span className="min-w-0">
            <span className="block truncate font-medium text-slate-900">{r.fullName}</span>
            <span className="block truncate text-xs text-slate-600">{r.outlet}</span>
            <span className="mt-1 block h-1.5 rounded-r bg-slate-100" aria-hidden><span className="block h-full rounded-r" style={{ width: `${r.score}%`, background: GRADE_COLOR[letter(r.score)] }} /></span>
          </span>
          <span className="text-right font-semibold tabular-nums text-slate-900">{oneDecimal.format(r.score)}</span>
        </li>
      ))}
    </ol>
  );
}
