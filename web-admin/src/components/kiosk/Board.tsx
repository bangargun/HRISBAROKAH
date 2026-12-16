'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, Loader2, ScanFace, UserPlus, Users } from 'lucide-react';
import type { SyncState } from '@/lib/kiosk/sync';
import type { StatusEvent } from '@/lib/kiosk/status';
import { boardSummary, type BoardSummary } from '@/lib/kiosk/today';
import type { BootstrapPayload, BreakSession, DeviceConfig } from '@/lib/kiosk/types';
import { btnPrimary, btnSecondary, dateFmt, hhmm, panel } from './ui';

// Spec §5: batas antrean 7 hari / 2000 event; peringatan keras sebelum batas
const QUEUE_WARN_COUNT = 1500;
const QUEUE_WARN_AGE_MS = 5 * 86_400_000;

export interface BoardProps {
  config: DeviceConfig;
  sync: SyncState | null;
  bootstrap: BootstrapPayload | null;
  queued: StatusEvent[];
  now: Date; // jam server menurut tablet
  onAbsen: () => void;
  onOtherOutlet: () => void;
  // Daftar wajah sendiri (kru cabang ini yang belum punya wajah); tidak ada di tampilan pantau web
  onEnrollFace?: () => void;
  // Tukar giliran istirahat: kru dikenali dulu (wajah / PIN), lalu memilih rekan
  onSwapBreak?: () => void;
  // Menu Rekapan (kehadiran, istirahat, off & cuti cabang); tidak ada di tampilan pantau web
  onOpenRecap?: () => void;
  // Atur jam istirahat tiap kru hari ini (hanya bila giliran istirahat cabang aktif)
  onOpenBreakTimes?: () => void;
  // Lembur tanpa istirahat: perintah dan bayar tunai kasir
  onOpenSkipBreak?: () => void;
  // Mode pengawas: kembali ke pilih cabang
  onSwitchOutlet?: () => void;
  /** Tampilan pantauan di web admin: tombol absen mati, tinggi mengikuti bingkai */
  preview?: boolean;
}

/** Papan hari ini: siapa sudah masuk, istirahat, pulang, belum datang, terlambat; tombol absen. */
export default function Board({ config, sync, bootstrap, queued, now, onAbsen, onOtherOutlet, onEnrollFace, onSwapBreak, onOpenRecap, onOpenBreakTimes, onOpenSkipBreak, onSwitchOutlet, preview = false }: BoardProps) {
  const online = sync?.online ?? false;
  const lastSync = sync?.lastSync ?? config.lastSyncAt ?? null;
  const pending = sync?.pending ?? 0;
  const oldestAge = sync?.oldest ? Date.now() - Date.parse(sync.oldest) : 0;
  const queueFull = pending >= QUEUE_WARN_COUNT || oldestAge > QUEUE_WARN_AGE_MS;
  // Dihitung ulang tiap detak jam papan (10 dtk) dan setiap antrean / bootstrap berubah, dengan jam
  // saat itu (bukan `now` yang bisa tertinggal 10 dtk): absen yang baru diantre tidak boleh tampak
  // di masa depan, karena absen yang belum terjadi tidak dihitung terbuka.
  const offsetMs = config.offsetMs;
  const summary = useMemo(
    () => (bootstrap ? boardSummary(bootstrap, queued, new Date(Date.now() + offsetMs)) : null),
    [bootstrap, queued, now, offsetMs], // `now` memicu hitung ulang tiap detak jam
  );

  // Pratinjau web dan mode pengawas: tombol absen mati (server juga menolak)
  const noAbsen = preview || !!config.supervisor;
  return (
    <div className={`flex flex-col ${preview ? 'min-h-full' : 'min-h-screen'}`}>
      {config.supervisor && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-500 px-4 py-2 text-ink sm:px-6">
          <p className="text-base font-semibold">Mode pengawas · {config.supervisor.name} · absen kru hanya di tablet cabang</p>
          {onSwitchOutlet && (
            <button type="button" onClick={onSwitchOutlet} className="min-h-11 rounded-md bg-ink px-4 text-base font-semibold text-white">
              Ganti cabang
            </button>
          )}
        </div>
      )}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-700 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-4">
          <img src="/logo-barokah.jpg" alt="Barokah Group" width={100} height={40} className="h-10 w-auto rounded" />
          <div>
            <h1 className="text-lg font-semibold text-white">{bootstrap?.outlet.name ?? config.outletName}</h1>
            <p className="text-xs text-slate-400">{config.deviceName}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SyncStatus online={online} known={sync !== null} pending={pending} lastSync={lastSync} />
          {onOpenRecap && (
            <nav aria-label="Menu tablet" className="flex gap-1 rounded-lg border border-ink-700 bg-ink-900 p-1">
              <button type="button" aria-current="page" className="min-h-12 rounded-md bg-brand-400 px-4 text-base font-semibold text-ink">
                Dashboard
              </button>
              <button type="button" onClick={onOpenRecap} className="min-h-12 rounded-md px-4 text-base font-semibold text-slate-300 hover:bg-ink-700">
                Rekapan
              </button>
              {onOpenBreakTimes && (
                <button type="button" onClick={onOpenBreakTimes} className="min-h-12 rounded-md px-4 text-base font-semibold text-slate-300 hover:bg-ink-700">
                  Atur istirahat
                </button>
              )}
              {onOpenSkipBreak && (
                <button type="button" onClick={onOpenSkipBreak} className="min-h-12 rounded-md px-4 text-base font-semibold text-slate-300 hover:bg-ink-700">
                  Lembur tunai
                </button>
              )}
            </nav>
          )}
        </div>
      </header>

      {queueFull && (
        <div role="alert" className="flex items-start gap-3 bg-rose-700 px-4 py-3 text-white sm:px-6">
          <AlertTriangle className="mt-0.5 h-5 w-5 flex-none" aria-hidden />
          <p className="text-base font-semibold">
            Sambungkan tablet ke internet. {pending} absen tersimpan di tablet dan belum terkirim.
          </p>
        </div>
      )}
      {(sync?.stuck ?? 0) > 0 && (
        <div role="status" className="flex items-start gap-3 border-b border-amber-300/30 bg-amber-400/10 px-4 py-3 text-amber-100 sm:px-6">
          <AlertTriangle className="mt-0.5 h-5 w-5 flex-none text-amber-300" aria-hidden />
          <p className="text-sm">
            {sync!.stuck} absen belum diterima server lebih dari sehari. Beri tahu HR agar diperiksa.
          </p>
        </div>
      )}

      <main className="grid flex-1 content-start gap-6 px-4 py-6 sm:px-6 landscape:md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] landscape:xl:grid-cols-[18rem_minmax(0,1fr)] landscape:md:items-start">
        <section className="flex flex-col items-center justify-center text-center landscape:md:min-h-[60vh]" aria-label="Absen">
          <p className="text-6xl font-semibold tabular-nums text-white sm:text-7xl">{hhmm(now)}</p>
          <p className="mt-2 text-base text-slate-300 sm:text-lg">{dateFmt.format(now)}</p>
          {bootstrap ? (
            <div className="mt-8 flex w-full max-w-md flex-col gap-3">
              <button type="button" onClick={onAbsen} disabled={noAbsen} className={`${btnPrimary} min-h-20 text-2xl sm:min-h-20`}>
                <ScanFace className="h-7 w-7" aria-hidden />
                Tekan untuk absen
              </button>
              <button type="button" onClick={onOtherOutlet} disabled={noAbsen} className={btnSecondary}>
                <Users className="h-5 w-5" aria-hidden />
                Saya dari cabang lain
              </button>
              {bootstrap.breakRoster && bootstrap.breakRoster.sessions.length > 1 && (
                <button type="button" onClick={onSwapBreak} disabled={noAbsen || !onSwapBreak} className={`${btnSecondary} border-brand-400/70 text-brand-100`}>
                  <ArrowLeftRight className="h-5 w-5" aria-hidden />
                  Tukar giliran istirahat
                </button>
              )}
              {onEnrollFace && (
                <button type="button" onClick={onEnrollFace} disabled={noAbsen} className={btnSecondary}>
                  <UserPlus className="h-5 w-5" aria-hidden />
                  Daftar wajah
                </button>
              )}
            </div>
          ) : (
            <p className="mt-10 inline-flex items-center gap-2 text-sm text-slate-400">
              {online || sync === null ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Menyiapkan data cabang…
                </>
              ) : (
                'Data cabang belum terunduh. Sambungkan tablet ke internet.'
              )}
            </p>
          )}
        </section>

        {summary && (
          <section aria-label="Hari ini" className="grid gap-4 landscape:xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
            <Attendance summary={summary} />
            {bootstrap?.breakRoster && bootstrap.breakRoster.sessions.length > 0 && (
              <BreakSessions sessions={bootstrap.breakRoster.sessions} now={now} onBreak={new Set(summary.onBreak.map((r) => r.employeeId))} />
            )}
          </section>
        )}
      </main>
      {bootstrap?.ticker && bootstrap.ticker.length > 0 && <Ticker items={bootstrap.ticker} />}
    </div>
  );
}

/** Pengumuman HR berjalan di bawah papan. Tanpa animasi bila pengguna memilih gerakan dikurangi. */
function Ticker({ items }: { items: string[] }) {
  const text = items.join('   •   ');
  return (
    <div className="overflow-hidden border-t border-ink-700 bg-brand-400 py-2 text-ink" role="marquee" aria-label="Pengumuman">
      <div className="ticker-track whitespace-nowrap text-base font-semibold">
        <span className="px-8">{text}</span>
        <span className="px-8" aria-hidden>{text}</span>
      </div>
    </div>
  );
}

/** Jadwal istirahat hari ini per sesi dengan nama kru; sesi yang sedang berjalan disorot. */
function BreakSessions({ sessions, now, onBreak }: { sessions: BreakSession[]; now: Date; onBreak: Set<string> }) {
  const t = now.getTime();
  return (
    <div className={`${panel} flex flex-col gap-3 p-4`}>
      <h2 className="flex items-baseline justify-between gap-2 text-base font-semibold text-white">
        Jadwal istirahat
        <span className="text-sm font-normal text-slate-400">{sessions.length} sesi</span>
      </h2>
      <ul className="grid gap-3">
        {sessions.map((s) => {
          const current = t >= Date.parse(s.startAt) && t < Date.parse(s.endAt);
          const past = t >= Date.parse(s.endAt);
          const minsLeft = Math.ceil((Date.parse(s.startAt) - t) / 60_000);
          const tag = current ? 'Sedang berjalan' : past ? 'Selesai' : minsLeft <= 90 ? `Mulai ${minsLeft} menit lagi` : `Mulai ${s.start}`;
          return (
            <li key={s.start} className={`rounded-lg p-3 ${current ? 'bg-brand-400/10 ring-1 ring-brand-500' : 'bg-ink-900/60 ring-1 ring-ink-700'}`}>
              <p className="flex items-center justify-between gap-2">
                <span className="text-lg font-bold tabular-nums text-white">{s.start} – {s.end}</span>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${current ? 'bg-brand-400 text-ink' : 'bg-ink-700 text-slate-300'}`}>{tag}</span>
              </p>
              {s.crew.length === 0 ? (
                <p className="mt-2 text-sm text-slate-400">Belum ada kru</p>
              ) : (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {s.crew.map((c) => {
                    const resting = onBreak.has(c.employeeId);
                    return (
                      <li key={c.employeeId} className="inline-flex items-center gap-2 rounded-full border border-ink-600 bg-ink-900 px-3 py-1.5 text-sm text-white">
                        <span className={`h-2 w-2 rounded-full ${resting ? 'bg-brand-400' : 'bg-slate-500'}`} aria-hidden />
                        {c.fullName}
                        {resting && <span className="sr-only">(sedang istirahat)</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-slate-400">Titik emas = sedang istirahat. Tukar giliran lewat tombol di kiri; rekan setuju dengan wajah atau PIN.</p>
    </div>
  );
}

type Filter = 'all' | 'working' | 'onBreak' | 'done' | 'away';
const BADGE: Record<string, [string, string]> = {
  working: ['Bekerja', 'bg-emerald-400/15 text-emerald-300'],
  onBreak: ['Istirahat', 'bg-brand-400/15 text-brand-200'],
  done: ['Pulang', 'bg-slate-400/15 text-slate-300'],
  notYet: ['Belum datang', 'bg-orange-400/15 text-orange-300'],
  away: ['Tidak masuk', 'bg-rose-400/15 text-rose-300'],
};

/** Kehadiran hari ini: siapa bekerja, istirahat, pulang, belum datang, tidak masuk (dengan alasannya). */
function Attendance({ summary }: { summary: BoardSummary }) {
  const [filter, setFilter] = useState<Filter>('all');
  const late = new Map(summary.late.map((r) => [r.employeeId, r.lateMinutes]));
  type Row = { id: string; name: string; group: keyof typeof BADGE; detail: string };
  const rows: Row[] = [
    ...summary.working.map((r) => ({ id: r.employeeId, name: r.fullName, group: 'working', detail: `Masuk ${r.at ? hhmm(r.at) : '–'}${late.get(r.employeeId) ? ` · terlambat ${late.get(r.employeeId)} mnt` : ''}` })),
    ...summary.onBreak.map((r) => ({ id: r.employeeId, name: r.fullName, group: 'onBreak', detail: `Istirahat sejak ${r.at ? hhmm(r.at) : '–'}` })),
    ...summary.done.map((r) => ({ id: r.employeeId, name: r.fullName, group: 'done', detail: `Pulang ${r.at ? hhmm(r.at) : '–'}` })),
    ...summary.notYet.map((r) => ({ id: r.employeeId, name: r.fullName, group: 'notYet', detail: 'Dijadwalkan hari ini, belum absen' })),
    ...summary.away.map((r) => ({ id: r.employeeId, name: r.fullName, group: 'away', detail: r.reason })),
  ] as Row[];
  const absentCount = summary.notYet.length + summary.away.length;
  const filters: [Filter, string, number][] = [
    ['all', 'Semua', rows.length],
    ['working', 'Bekerja', summary.working.length],
    ['onBreak', 'Istirahat', summary.onBreak.length],
    ['done', 'Pulang', summary.done.length],
    ['away', 'Tidak masuk', absentCount],
  ];
  const shown = rows.filter((r) => filter === 'all' || r.group === filter || (filter === 'away' && r.group === 'notYet'));
  return (
    <div className={`${panel} flex min-h-0 flex-col p-4`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-white">Kehadiran hari ini</h2>
        <div role="group" aria-label="Saring kehadiran" className="flex flex-wrap gap-1 rounded-lg border border-ink-700 bg-ink-900 p-1">
          {filters.map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={`min-h-11 rounded-md px-3 text-sm font-semibold ${filter === id ? 'bg-brand-400 text-ink' : 'text-slate-300 hover:bg-ink-700'}`}
            >
              {label} <span className="tabular-nums">{n}</span>
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="mt-3 rounded-md bg-ink-900/60 p-6 text-center text-sm text-slate-400">Belum ada kru di sini.</p>
      ) : (
        <ul className="mt-3 max-h-[26rem] divide-y divide-ink-700/70 overflow-y-auto rounded-md bg-ink-900/40">
          {shown.map((r) => {
            const [label, tone] = BADGE[r.group];
            return (
              <li key={`${r.group}-${r.id}`} className="flex items-center gap-3 px-3 py-2.5">
                <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-full text-xs font-semibold ${tone}`} aria-hidden>
                  {r.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-medium text-white">{r.name}</span>
                  <span className="block truncate text-sm text-slate-400">{r.detail}</span>
                </span>
                <span className={`flex-none rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{label}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SyncStatus({ online, known, pending, lastSync }: { online: boolean; known: boolean; pending: number; lastSync: string | null }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-300" role="status" aria-live="polite">
      {known && (
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span className={`h-2.5 w-2.5 rounded-full ${online ? 'bg-emerald-400' : 'bg-amber-400'}`} aria-hidden />
          {online ? 'Online' : 'Offline'}
        </span>
      )}
      {known && <span>{pending > 0 ? `${pending} menunggu terkirim` : 'Semua terkirim'}</span>}
      <span className="text-slate-400">
        {lastSync ? `Sinkron terakhir ${hhmm(new Date(lastSync))}` : 'Belum pernah sinkron'}
      </span>
    </div>
  );
}
