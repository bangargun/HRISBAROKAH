'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import { AdminRequest, AdminRequestsStore, REQUEST_STATUS_LABEL, REQUEST_TYPE_LABEL, actionFor } from '@/lib/requests';
import { DashboardData, FlashContext, dayMonth, prefersReducedMotion, rangeLabel, rupiah, ymd } from './dashboard/shared';
import HeroCards, { HeroCardId } from './dashboard/HeroCards';
import TrendChart from './dashboard/TrendChart';
import StaffingPanel from './dashboard/StaffingPanel';
import OutletTable, { Sort } from './dashboard/OutletTable';
import { BreaksPanel, KpiPanel, TrainingPanel } from './dashboard/BottomPanels';
import KpiScorecardCard from './dashboard/KpiScorecardCard';

// Sama dengan @Roles di dashboard.controller.ts
const DASHBOARD_VIEWERS = ['SUPER_ADMIN', 'HR_ADMIN', 'AREA_MANAGER', 'STORE_MANAGER'];

const PRESETS: { id: string; label: string; range: () => [string, string] }[] = [
  {
    id: 'this-month',
    label: 'Bulan ini',
    range: () => {
      const now = new Date();
      return [ymd(new Date(now.getFullYear(), now.getMonth(), 1)), ymd(now)];
    },
  },
  {
    id: 'last-month',
    label: 'Bulan lalu',
    range: () => {
      const now = new Date();
      return [ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), ymd(new Date(now.getFullYear(), now.getMonth(), 0))];
    },
  },
  {
    id: 'last-30',
    label: '30 hari terakhir',
    range: () => {
      const now = new Date();
      return [ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29)), ymd(now)];
    },
  },
];

// Kontrol filter di atas latar ink: teks slate-300 (10,7:1), garis ink-600, fokus memakai cincin emas global
const DARK_INPUT =
  'mt-1 block min-h-11 rounded-md border border-ink-600 bg-ink-800 px-3 py-2 text-sm text-white [color-scheme:dark] hover:border-slate-400 sm:min-h-9 sm:py-1.5';
const DARK_LABEL = 'block text-xs font-medium text-slate-300';

function greeting() {
  const h = new Date().getHours();
  return h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam';
}

function requestDetail(r: AdminRequest) {
  if (r.kasbonLoan) return rupiah.format(Number(r.kasbonLoan.amount));
  if (!r.startDate) return '-';
  const start = dayMonth.format(new Date(r.startDate));
  return r.totalDays && r.totalDays > 1 ? `${start}, ${r.totalDays} hari` : start;
}

interface Props {
  requests: AdminRequestsStore;
  /** Membuka modul lain di halaman admin, opsional langsung ke sub-tab tertentu. */
  onOpen: (menu: string, subTab?: string) => void;
}

export default function DashboardHome({ requests, onOpen }: Props) {
  const user = getSessionUser();
  const role = user?.role;
  const canSeeDashboard = !!role && DASHBOARD_VIEWERS.includes(role);
  const awaitingMe = requests.requests.filter((r) => actionFor(r, role));

  const [from, setFrom] = useState(() => PRESETS[0].range()[0]);
  const [to, setTo] = useState(() => PRESETS[0].range()[1]);
  const [outletId, setOutletId] = useState('');
  const [outlets, setOutlets] = useState<{ id: string; name: string }[]>([]);
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(canSeeDashboard);
  const [sort, setSort] = useState<Sort>({ key: 'rate', dir: 'desc' });
  const [flash, setFlash] = useState<string | null>(null);
  const latest = useRef(0);
  const flashTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (!canSeeDashboard) return;
    apiFetch<{ id: string; name: string; kind?: 'RESTO' | 'KANTOR' }[]>('/outlets')
      .then((list) => setOutlets((list ?? []).filter((o) => o.kind !== 'KANTOR')))
      // Tanpa daftar cabang, filter resto disembunyikan; dashboard tetap jalan untuk semua resto
      .catch(() => setOutlets([]));
  }, [canSeeDashboard]);

  const load = useCallback(async () => {
    if (!canSeeDashboard || !from || !to) return;
    const id = ++latest.current;
    setLoading(true);
    try {
      const res = await apiFetch<DashboardData>(`/dashboard?from=${from}&to=${to}${outletId ? `&outletId=${outletId}` : ''}`);
      // Abaikan jawaban lama bila filter sudah diganti lagi
      if (id !== latest.current) return;
      setData(res);
      setError(null);
    } catch (e) {
      if (id !== latest.current) return;
      setError((e as Error).message);
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [canSeeDashboard, from, to, outletId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const activePreset = PRESETS.find((p) => {
    const [f, t] = p.range();
    return f === from && t === to;
  })?.id;

  /** Kartu ringkasan: gulir ke panel rinciannya, sorot sebentar, dan pindahkan fokus ke sana untuk pengguna keyboard. */
  const goTo = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    el.focus({ preventScroll: true });
    setFlash(id);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), 1600);
  };
  const showTable = !!data && data.byOutlet.length > 1;
  const pickCard = (card: HeroCardId) => {
    if (card === 'absent' && showTable) {
      setSort({ key: 'absent', dir: 'desc' });
      goTo('dash-compare');
    } else goTo(card === 'short' ? 'dash-staffing' : card === 'breaks' ? 'dash-breaks' : 'dash-trend');
  };

  const focusName = outletId ? outlets.find((o) => o.id === outletId)?.name ?? data?.outlets.find((o) => o.id === outletId)?.name : null;
  // Panel dengan keadaan sendiri (baris terbuka) dimulai ulang tiap filter berganti
  const dataKey = data ? `${data.range.from}-${data.range.to}-${outletId}` : '';

  if (!canSeeDashboard) {
    return (
      <div className="mx-auto max-w-6xl">
        <AwaitingPanel requests={requests} awaitingMe={awaitingMe} onOpen={onOpen} />
      </div>
    );
  }

  return (
    <FlashContext.Provider value={flash}>
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Pita ink: satu-satunya bidang gelap di halaman, memisahkan angka utama dari panel rincian di bawahnya */}
        <section aria-labelledby="dash-hello" className="rounded-xl bg-ink p-4 text-white sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <div className="min-w-0">
              <h2 id="dash-hello" className="text-xl font-semibold tracking-tight sm:text-2xl">
                {greeting()}
                {user?.fullName || user?.username ? `, ${user!.fullName || user!.username}` : ''}
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                {from && to ? rangeLabel(from, to) : 'Rentang belum lengkap'}
                {data && ` · dibanding ${rangeLabel(data.previous.from, data.previous.to)}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {loading && data && (
                <span role="status" className="flex items-center gap-1.5 text-sm text-slate-300">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memperbarui
                </span>
              )}
              <button
                type="button"
                onClick={() => onOpen('attendance', 'daily-timesheet')}
                className="btn border border-ink-600 text-slate-100 hover:border-slate-400 hover:bg-ink-800 active:bg-ink-700"
              >
                Presensi hari ini
              </button>
              <button
                type="button"
                onClick={() => {
                  load();
                  requests.reload();
                }}
                disabled={loading}
                className="btn border border-ink-600 text-slate-100 hover:border-slate-400 hover:bg-ink-800 active:bg-ink-700"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden /> Muat ulang
              </button>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-end gap-x-4 gap-y-3">
            <div>
              <span className={DARK_LABEL} id="dash-preset-label">Rentang</span>
              <div className="mt-1 inline-flex flex-wrap rounded-md border border-ink-600 bg-ink-800 p-0.5" role="group" aria-labelledby="dash-preset-label">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={activePreset === p.id}
                    onClick={() => {
                      const [f, t] = p.range();
                      setFrom(f);
                      setTo(t);
                    }}
                    className="min-h-11 rounded px-3 text-sm font-medium text-slate-300 transition-colors duration-150 hover:bg-ink-700 hover:text-white aria-pressed:bg-brand-400 aria-pressed:text-ink aria-pressed:hover:bg-brand-300 aria-pressed:hover:text-ink sm:min-h-8"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
              <div className="min-w-0">
                <label htmlFor="dash-from" className={DARK_LABEL}>Dari</label>
                <input id="dash-from" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={`${DARK_INPUT} w-full`} />
              </div>
              <div className="min-w-0">
                <label htmlFor="dash-to" className={DARK_LABEL}>Sampai</label>
                <input id="dash-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={`${DARK_INPUT} w-full`} />
              </div>
            </div>
            {outlets.length > 1 && (
              <div className="min-w-0">
                <label htmlFor="dash-outlet" className={DARK_LABEL}>Resto</label>
                <select id="dash-outlet" value={outletId} onChange={(e) => setOutletId(e.target.value)} className={`${DARK_INPUT} max-w-full`}>
                  <option value="">Semua resto</option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>{o.name}</option>
                  ))}
                </select>
              </div>
            )}
            {outletId && (
              <button
                type="button"
                onClick={() => setOutletId('')}
                className="inline-flex min-h-11 items-center gap-2 rounded-md border border-brand-400/60 bg-brand-400/10 px-3 text-sm text-brand-100 transition-colors hover:bg-brand-400/20 sm:min-h-9"
              >
                <span>
                  Fokus: <span className="font-semibold text-white">{focusName ?? 'satu resto'}</span> · kembali ke semua resto
                </span>
                <X className="h-4 w-4" aria-hidden />
              </button>
            )}
          </div>

          <div className="mt-5" aria-busy={loading}>
            {!from || !to ? (
              <p className="rounded-md border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-sm text-amber-100">
                Isi tanggal awal dan akhir untuk melihat dashboard.
              </p>
            ) : error ? (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-rose-300/40 bg-rose-300/10 px-3 py-3 text-sm text-rose-100">
                <span>Dashboard gagal dimuat: {error}</span>
                <button type="button" onClick={load} className="btn btn-primary btn-sm min-h-11 sm:min-h-8">Coba lagi</button>
              </div>
            ) : !data ? (
              <HeroSkeleton />
            ) : (
              <div className={`transition-opacity duration-200 ${loading ? 'opacity-60' : ''}`}>
                <HeroCards data={data} onPick={pickCard} />
              </div>
            )}
          </div>
        </section>

        <AwaitingPanel requests={requests} awaitingMe={awaitingMe} onOpen={onOpen} />

        <KpiScorecardCard role={role} onOpen={onOpen} />

        {from && to && !error && (
          !data ? (
            <BodySkeleton />
          ) : (
            <div key={dataKey} className={`space-y-5 transition-opacity duration-200 ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                <TrendChart data={data} onOpen={onOpen} />
                <StaffingPanel data={data} onOpen={onOpen} />
              </div>
              {showTable && (
                <OutletTable
                  data={data}
                  sort={sort}
                  onSort={setSort}
                  onFocusOutlet={(id) => {
                    setOutletId(id);
                    document.getElementById('dash-hello')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
                  }}
                />
              )}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                <KpiPanel data={data} onOpen={onOpen} />
                <BreaksPanel data={data} onOpen={onOpen} />
                <TrainingPanel data={data} onOpen={onOpen} />
              </div>
            </div>
          )
        )}
      </div>
    </FlashContext.Provider>
  );
}

/** Kerangka memuat dengan bentuk yang sama dengan isi akhirnya, agar halaman tidak melompat saat data datang. */
function HeroSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4" role="status" aria-label="Memuat ringkasan">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-[11.5rem] animate-pulse rounded-lg border border-ink-600 bg-ink-800 p-4">
          <div className="h-3 w-20 rounded bg-ink-600" />
          <div className="mt-3 h-8 w-24 rounded bg-ink-600" />
          <div className="mt-6 h-8 rounded bg-ink-700" />
        </div>
      ))}
    </div>
  );
}

function BodySkeleton() {
  const block = 'animate-pulse rounded-lg border border-slate-200 bg-white p-5';
  const bar = 'rounded bg-slate-100';
  return (
    <div className="space-y-5" aria-hidden>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className={`${block} lg:col-span-2`}>
          <div className={`${bar} h-4 w-40`} />
          <div className="mt-6 flex h-44 items-end gap-1">
            {Array.from({ length: 24 }, (_, i) => (
              <div key={i} className={`${bar} flex-1`} style={{ height: `${40 + ((i * 37) % 55)}%` }} />
            ))}
          </div>
        </div>
        <div className={block}>
          <div className={`${bar} h-4 w-36`} />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`${bar} mt-5 h-6`} />
          ))}
        </div>
      </div>
      <div className={`${block} h-56`}>
        <div className={`${bar} h-4 w-44`} />
      </div>
    </div>
  );
}

function AwaitingPanel({
  requests,
  awaitingMe,
  onOpen,
}: {
  requests: AdminRequestsStore;
  awaitingMe: AdminRequest[];
  onOpen: Props['onOpen'];
}) {
  const first = requests.loading && requests.requests.length === 0;
  const SHOWN = 3;
  return (
    <section className="card" aria-labelledby="dash-awaiting">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <h2 id="dash-awaiting" className="flex items-baseline gap-2 text-base font-semibold text-slate-900">
          Menunggu tindakan Anda
          {!first && (
            <span className={`text-lg tabular-nums ${awaitingMe.length ? 'text-amber-800' : 'text-slate-600'}`}>
              {awaitingMe.length}
              <span className="sr-only"> pengajuan</span>
            </span>
          )}
        </h2>
        <button type="button" onClick={() => onOpen('requests')} className="btn btn-secondary btn-sm min-h-11 sm:min-h-8">
          Buka Persetujuan
        </button>
      </div>
      {first ? (
        <p className="flex items-center gap-2 border-t border-slate-100 px-4 py-3 text-sm text-slate-600 sm:px-5">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat pengajuan
        </p>
      ) : requests.error && requests.requests.length === 0 ? (
        <p role="alert" className="border-t border-slate-100 px-4 py-3 text-sm text-rose-800 sm:px-5">{requests.error}</p>
      ) : awaitingMe.length === 0 ? (
        <p className="border-t border-slate-100 px-4 py-3 text-sm text-slate-600 sm:px-5">Tidak ada pengajuan yang menunggu keputusan Anda.</p>
      ) : (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {awaitingMe.slice(0, SHOWN).map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2 text-sm sm:px-5">
              <span className="min-w-0">
                <span className="font-medium text-slate-900">{r.employee.fullName}</span>
                <span className="text-slate-600"> · {r.employee.outlet.name}</span>
              </span>
              <span className="text-slate-700">
                {REQUEST_TYPE_LABEL[r.type]}, {requestDetail(r)}
                <span className="ml-2 text-xs text-slate-600">{REQUEST_STATUS_LABEL[r.status]}</span>
              </span>
            </li>
          ))}
          {awaitingMe.length > SHOWN && (
            <li className="px-4 py-2 text-xs text-slate-600 sm:px-5">dan {awaitingMe.length - SHOWN} pengajuan lainnya</li>
          )}
        </ul>
      )}
    </section>
  );
}
