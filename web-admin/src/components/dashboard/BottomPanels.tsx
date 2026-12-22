'use client';

import React from 'react';
import { DashboardData, Empty, LINK, OnOpen, Panel, Ranked, initials, num, oneDecimal, parseYmd, rangeLabel, rupiah, useMounted, weekdayDate } from './shared';

export function KpiPanel({ data, onOpen }: { data: DashboardData; onOpen: OnOpen }) {
  const k = data.kpi;
  const noneEnded = k.periods.length > 0 && k.periods.every((p) => p.end > data.range.to);
  const periodNote =
    k.periods.length === 0
      ? 'Belum ada periode gaji di rentang ini.'
      : `Periode gaji ${k.periods.map((p) => `${rangeLabel(p.start, p.end)}${p.end > data.range.to ? ' (berjalan)' : ''}`).join(', ')}.${
          noneEnded ? ' Nilai masih bisa berubah sampai periode selesai.' : ''
        }`;
  const top3 = k.ranking.slice(0, 3);
  const rest = k.ranking.slice(3, 10);
  const inTop = new Set(k.ranking.map((r) => r.employeeId));
  const bottom = k.bottom.filter((r) => !inTop.has(r.employeeId));
  const single = k.byOutlet.length === 1 ? k.byOutlet[0] : null;

  return (
    <Panel
      id="dash-kpi"
      title="Peringkat KPI"
      note={periodNote}
      action={<button type="button" onClick={() => onOpen('performance', 'kpi-matrix')} className={LINK}>Buka KPI Kru</button>}
    >
      {k.ranking.length === 0 ? (
        <Empty>
          Belum ada kru dengan KPI lengkap di rentang ini.
          {k.incomplete > 0 && ` ${num.format(k.incomplete)} kru masih menunggu survei 360.`}
        </Empty>
      ) : (
        <div className="px-4 pb-4 sm:px-5">
          {single && single.average !== null && (
            <p className="mb-3 text-sm text-slate-700">
              Rata-rata resto <span className="font-semibold tabular-nums text-slate-900">{oneDecimal.format(single.average)}</span> dari {num.format(single.crew)} kru
            </p>
          )}
          <Podium rows={top3} />
          {rest.length > 0 && <RankList rows={rest} className="mt-3 border-t border-slate-100 pt-2" />}
          {bottom.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-medium text-slate-700">5 terbawah</h3>
              <RankList rows={bottom} className="mt-1" />
            </div>
          )}
          {k.incomplete > 0 && (
            <p className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {num.format(k.incomplete)} kru KPI-nya belum lengkap, belum masuk peringkat. KPI lengkap butuh nilai survei 360.
            </p>
          )}
        </div>
      )}
    </Panel>
  );
}

// Urutan tampil 2-1-3: juara satu di tengah dan paling tinggi
const PODIUM = [
  { idx: 1, base: 'h-10' },
  { idx: 0, base: 'h-16' },
  { idx: 2, base: 'h-6' },
];

function Podium({ rows }: { rows: Ranked[] }) {
  const grown = useMounted();
  return (
    <ol className="grid grid-cols-3 items-end gap-2">
      {PODIUM.map(({ idx, base }) => {
        const r = rows[idx];
        if (!r) return <li key={idx} aria-hidden />;
        const first = idx === 0;
        return (
          <li key={r.employeeId} className="flex min-w-0 flex-col items-center text-center">
            <span
              aria-hidden
              className={`flex h-11 w-11 items-center justify-center rounded-full text-sm font-semibold ${
                first ? 'bg-brand-400 text-ink ring-2 ring-brand-400 ring-offset-2' : 'bg-ink-700 text-white'
              }`}
            >
              {initials(r.fullName)}
            </span>
            <span className="mt-2 line-clamp-2 w-full text-sm font-medium leading-tight text-slate-900">{r.fullName}</span>
            <span className="w-full truncate text-xs text-slate-600">{r.outlet}</span>
            <span className="mt-1 flex items-baseline gap-1 tabular-nums">
              <span className={`font-semibold text-slate-900 ${first ? 'text-xl' : 'text-lg'}`}>{oneDecimal.format(r.score)}</span>
              {r.grade && <span className="badge badge-neutral">{r.grade}</span>}
            </span>
            <span
              className={`mt-2 flex w-full items-start justify-center rounded-t-md pt-1 text-sm font-semibold transition-[height] duration-500 ease-out ${
                first ? 'bg-brand-100 text-brand-800' : 'bg-slate-100 text-slate-700'
              } ${grown ? base : 'h-0 overflow-hidden'}`}
            >
              <span className="sr-only">Peringkat </span>
              {r.rank}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function RankList({ rows, className = '' }: { rows: Ranked[]; className?: string }) {
  return (
    <ol className={`text-sm ${className}`}>
      {rows.map((r) => (
        <li key={r.employeeId} className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-baseline gap-2 py-1">
          <span className="text-right tabular-nums text-slate-600">{r.rank}.</span>
          <span className="min-w-0 truncate">
            <span className="text-slate-900">{r.fullName}</span>
            <span className="text-xs text-slate-600"> · {r.outlet}</span>
          </span>
          <span className="tabular-nums">
            <span className="font-semibold text-slate-900">{oneDecimal.format(r.score)}</span>
            {r.grade && <span className="badge badge-neutral ml-1.5">{r.grade}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function BreaksPanel({ data, onOpen }: { data: DashboardData; onOpen: OnOpen }) {
  const b = data.breaksOver;
  const top = b.top.slice(0, 5);
  const max = Math.max(1, ...top.map((e) => e.days));
  const grown = useMounted();
  return (
    <Panel
      id="dash-breaks"
      title="Istirahat telat terbanyak"
      note={b.days > 0 ? `${num.format(b.days)} hari telat kembali, denda ${rupiah.format(b.penalty)}` : undefined}
      action={<button type="button" onClick={() => onOpen('payroll', 'attendance-month')} className={LINK}>Rekap istirahat</button>}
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

export function TrainingPanel({ data, onOpen }: { data: DashboardData; onOpen: OnOpen }) {
  const open = () => onOpen('development', 'training-schedules');
  return (
    <Panel
      id="dash-training"
      title="Training mendatang"
      action={data.trainings.length > 0 ? <button type="button" onClick={open} className={LINK}>Jadwal pelatihan</button> : undefined}
    >
      {data.trainings.length === 0 ? (
        <Empty>
          Belum ada training terjadwal.{' '}
          <button type="button" onClick={open} className="link">Buat jadwal pelatihan</button>
        </Empty>
      ) : (
        <ol className="relative mx-4 mb-4 mt-1 border-l border-slate-200 sm:mx-5">
          {data.trainings.map((t) => (
            <li key={t.id} className="relative pb-4 pl-5 last:pb-0">
              <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-ink-700" aria-hidden />
              <p className="text-xs font-medium tabular-nums text-slate-700">
                {weekdayDate.format(parseYmd(t.date))}, {t.startTime} s.d. {t.endTime}
              </p>
              <p className="mt-0.5 text-sm font-semibold text-slate-900">{t.title}</p>
              <p className="text-xs text-slate-600">
                {t.trainerName} · {num.format(t.participants)} peserta · {t.mode === 'ONLINE' ? 'Online' : t.location || 'Lokasi belum diisi'}
              </p>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
