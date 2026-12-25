'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import { LIMITED_MENUS } from '@/lib/navigation';
import type { Inbox } from '@/lib/inbox';
import type { AdminRequestsStore } from '@/lib/requests';
import { DashboardData, FlashContext, dayMonth, num, parseYmd, prefersReducedMotion, rangeLabel, ymd } from './dashboard/shared';
import BandStats, { StatId } from './dashboard/BandStats';
import ActionList from './dashboard/ActionList';
import TrendChart from './dashboard/TrendChart';
import StaffingPanel from './dashboard/StaffingPanel';
import OutletTable, { Sort } from './dashboard/OutletTable';
import BreaksPanel from './dashboard/BreaksPanel';
import CalendarPanel from './dashboard/CalendarPanel';
import CrewPanel from './dashboard/CrewPanel';
import InboxPanel from './dashboard/InboxPanel';
import HeadsPanel from './dashboard/HeadsPanel';
import KpiCharts, { KPI_VIEWERS } from './dashboard/KpiCharts';
import type { KpiSummaryData } from './kpi/KpiSummary';
import SalesCard from './dashboard/sales/SalesCard';
import LateCrewPanel from './dashboard/LateCrewPanel';

// Sama dengan @Roles di dashboard.controller.ts
const DASHBOARD_VIEWERS = ['SUPER_ADMIN', 'OWNER', 'HR_ADMIN', 'AREA_MANAGER', 'STORE_MANAGER', 'ASST_SPV_SERVICE'];

const back = (days: number) => {
  const now = new Date();
  return ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
};
const PRESETS: { id: string; label: string; range: () => [string, string] }[] = [
  { id: 'today', label: 'Hari ini', range: () => [back(0), back(0)] },
  { id: 'last-7', label: '7 hari', range: () => [back(6), back(0)] },
  { id: 'this-month', label: 'Bulan ini', range: () => [`${back(0).slice(0, 8)}01`, back(0)] },
  {
    id: 'last-month',
    label: 'Bulan lalu',
    range: () => {
      const now = new Date();
      return [ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), ymd(new Date(now.getFullYear(), now.getMonth(), 0))];
    },
  },
];
const START = PRESETS[2];

const BAND = 'pita -mx-4 -mt-4 bg-ink px-4 pb-24 pt-6 text-white sm:-mx-6 sm:-mt-6 sm:px-8 sm:pt-8';
const WIDTH = 'mx-auto max-w-[88rem]';

function greeting() {
  const h = new Date().getHours();
  return h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam';
}

interface Props {
  requests: AdminRequestsStore;
  inbox: Inbox;
  /** Peran ini boleh melihat penjualan outlet (Hak Akses, fitur outlet-sales). */
  showSales: boolean;
  /** Formulir data dan perubahan rekening yang menunggu diperiksa. */
  profiles: number;
  /** Membuka Persetujuan, opsional menyorot satu pengajuan. */
  onOpenRequest: (id: string | null) => void;
  /** Membuka modul lain di halaman admin, opsional langsung ke sub-tab tertentu. */
  onOpen: (menu: string, subTab?: string) => void;
}

export default function DashboardHome({ requests, inbox, showSales, profiles, onOpenRequest, onOpen: openMenu }: Props) {
  const user = getSessionUser();
  const role = user?.role;
  const canSeeDashboard = !!role && DASHBOARD_VIEWERS.includes(role);
  // Owner dan Asisten SPV tidak memutuskan pengajuan dan tidak punya menu tujuan tautannya
  const limited = !!LIMITED_MENUS[role ?? ''];
  const onOpen = limited ? undefined : openMenu;
  const salesCard = showSales && <SalesCard />;
  const inboxPanel = !limited && <InboxPanel store={requests} inbox={inbox} role={role} onOpen={onOpenRequest} />;

  const [from, setFrom] = useState(() => START.range()[0]);
  const [to, setTo] = useState(() => START.range()[1]);
  const [outletId, setOutletId] = useState('');
  const [outlets, setOutlets] = useState<{ id: string; name: string }[]>([]);
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(canSeeDashboard);
  const [sort, setSort] = useState<Sort>({ key: 'rate', dir: 'desc' });
  const [flash, setFlash] = useState<string | null>(null);
  // undefined = sedang dimuat, null = tidak boleh atau gagal dibaca
  const [kpi, setKpi] = useState<KpiSummaryData | null | undefined>(role && KPI_VIEWERS.includes(role) ? undefined : null);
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

  useEffect(() => {
    if (!role || !KPI_VIEWERS.includes(role)) return;
    const d = new Date();
    apiFetch<KpiSummaryData>(`/kpi-scorecards/summary?year=${d.getFullYear()}&month=${d.getMonth() + 1}`)
      .then(setKpi)
      .catch(() => setKpi(null));
  }, [role]);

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
  const pickStat = (id: StatId) => {
    if (id === 'tasks') return openMenu('tasks', 'tasks-crew');
    if (id === 'absent' && showTable) {
      setSort({ key: 'absent', dir: 'desc' });
      return goTo('dash-compare');
    }
    goTo(id === 'breaks' ? 'dash-breaks' : id === 'sales' ? 'dash-sales' : 'dash-trend');
  };

  // Panel dengan keadaan sendiri (baris terbuka) dimulai ulang tiap filter berganti
  const dataKey = data ? `${data.range.from}-${data.range.to}-${outletId}` : '';

  const hello = `${greeting()}${user?.fullName || user?.username ? `, ${user!.fullName || user!.username}` : ''}`;

  if (!canSeeDashboard) {
    return (
      <div>
        <section className={BAND}>
          <div className={WIDTH}>
            <h2 className="text-3xl font-bold tracking-tight">{hello}</h2>
            {!limited && <p className="mt-2 text-slate-300">{inbox.awaiting.length ? `${num.format(inbox.awaiting.length)} pengajuan menunggu keputusan Anda` : 'Tidak ada pengajuan yang menunggu'}</p>}
          </div>
        </section>
        <div className={`${WIDTH} relative -mt-16 space-y-5 sm:px-2`}>
          <LateCrewPanel role={role} />
          {salesCard}
          {inboxPanel}
        </div>
      </div>
    );
  }

  // Angka besar: orang yang hadir pada hari terakhir rentang yang sudah berjalan
  const last = data?.lastDay ? data.daily.find((d) => d.date === data.lastDay) : undefined;
  const staff = data?.headcount.reduce((n, o) => n + o.actual, 0) ?? 0;
  const dayBefore = last && data ? (data.range.from === data.range.to ? data.attendance.previous : data.daily[data.daily.indexOf(last) - 1]) : undefined;
  const isToday = last?.date === ymd(new Date());

  return (
    <FlashContext.Provider value={flash}>
      <div>
        <section aria-labelledby="dash-hello" className={BAND}>
          <div className={WIDTH}>
            <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-6">
              <div className="min-w-0">
                <h2 id="dash-hello" className="font-sans text-base font-semibold">
                  {last && !isToday ? `Hadir ${dayMonth.format(parseYmd(last.date))}` : 'Hadir hari ini'}
                </h2>
                <p className={`mt-1 flex flex-wrap items-baseline gap-x-3 transition-opacity ${loading && data ? 'opacity-60' : ''}`}>
                  <span className="font-judul text-5xl font-bold tabular-nums leading-none tracking-tight sm:text-6xl">{last ? num.format(last.present) : '–'}</span>
                  {data && <span className="font-judul text-xl font-bold">dari {num.format(staff)} karyawan aktif</span>}
                </p>
                <p className="mt-3 text-sm text-slate-300">
                  {dayBefore && <span className="font-semibold text-brand-300">{isToday ? 'Kemarin' : 'Sehari sebelumnya'} {num.format(dayBefore.present)} orang. </span>}
                  {from && to ? `Angka di bawah untuk ${rangeLabel(from, to)}` : 'Isi tanggal awal dan akhir'}
                  {data && `, dibanding ${rangeLabel(data.previous.from, data.previous.to)}`}.
                </p>
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto xl:items-end">
                <div className="flex w-full flex-wrap gap-2 sm:w-auto xl:justify-end">
                  <div className="grid w-full grid-cols-4 rounded-xl bg-ink-800 p-1 sm:w-auto" role="group" aria-label="Rentang">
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
                        className="min-h-11 whitespace-nowrap rounded-lg px-2 text-sm font-semibold text-slate-300 transition-colors hover:text-white aria-pressed:bg-white aria-pressed:text-ink-800 sm:min-h-9 sm:px-3.5"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  {outlets.length > 1 && (
                    <select aria-label="Cabang" value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input font-semibold sm:w-auto sm:max-w-[16rem]">
                      <option value="">Semua cabang</option>
                      {outlets.map((o) => (
                        <option key={o.id} value={o.id}>{o.name}</option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="flex w-full items-center gap-2 text-sm text-slate-300 sm:w-auto">
                  <input aria-label="Dari tanggal" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="input min-w-0 sm:w-auto" />
                  <span aria-hidden>–</span>
                  <input aria-label="Sampai tanggal" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="input min-w-0 sm:w-auto" />
                  <button
                    type="button"
                    onClick={() => {
                      load();
                      requests.reload();
                    }}
                    disabled={loading}
                    aria-label="Muat ulang"
                    title="Muat ulang"
                    className="btn btn-secondary w-11 shrink-0 px-0 sm:w-10"
                  >
                    <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden />
                  </button>
                </div>
              </div>
            </div>
            <div className="mt-9" aria-busy={loading}>
              {!from || !to ? (
                <p className="font-semibold text-brand-300">Isi tanggal awal dan akhir untuk melihat angkanya.</p>
              ) : error ? (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ink-800 px-4 py-3 text-sm">
                  <span>Dasbor gagal dimuat: {error}</span>
                  <button type="button" onClick={load} className="btn btn-primary btn-sm min-h-11 sm:min-h-8">Coba lagi</button>
                </div>
              ) : !data ? (
                <div role="status" aria-label="Memuat ringkasan" className="h-20 animate-pulse rounded-xl bg-ink-800" />
              ) : (
                <div className={`transition-opacity duration-200 ${loading ? 'opacity-60' : ''}`}>
                  <BandStats data={data} outletId={outletId} showSales={showSales} onPick={pickStat} canOpenTasks={!limited} />
                </div>
              )}
            </div>
          </div>
        </section>

        <div className={`${WIDTH} relative -mt-16 space-y-5 sm:px-2`}>
        <LateCrewPanel role={role} />
        <div className={showTable && !error ? 'grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]' : ''}>
          {data && !error && showTable && (
            <OutletTable
              data={data}
              sort={sort}
              onSort={setSort}
              onFocusOutlet={(id) => {
                setOutletId(id);
                document.getElementById('dash-hello')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
              }}
            />
          )}
          <ActionList
            data={error ? null : data}
            role={role}
            waiting={limited ? 0 : inbox.awaiting.length}
            profiles={profiles}
            outletId={outletId}
            onOpen={onOpen}
            onOpenRequests={() => onOpenRequest(null)}
            onStaffing={() => goTo('dash-staffing')}
          />
        </div>

        {salesCard}

        {inboxPanel}

        {kpi !== null && <KpiCharts data={kpi ?? null} role={role} onOpen={onOpen} />}

        {from && to && !error && (
          !data ? (
            <BodySkeleton />
          ) : (
            <div key={dataKey} className={`space-y-5 transition-opacity duration-200 ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
              {kpi ? (
                <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                  <HeadsPanel data={outletId ? { ...kpi, outlets: kpi.outlets.filter((o) => o.scopeId === outletId) } : kpi} onOpen={onOpen} />
                  <CrewPanel data={data} onOpen={onOpen} narrow />
                </div>
              ) : <CrewPanel data={data} onOpen={onOpen} />}
              <CalendarPanel outletId={outletId} onOpen={onOpen} />
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                <TrendChart data={data} onOpen={onOpen} />
                <div className="space-y-5">
                  <StaffingPanel data={data} onOpen={onOpen} />
                  <BreaksPanel data={data} onOpen={onOpen} />
                </div>
              </div>
            </div>
          )
        )}
        </div>
      </div>
    </FlashContext.Provider>
  );
}

/** Kerangka memuat dengan bentuk yang sama dengan isi akhirnya, agar halaman tidak melompat saat data datang. */
function BodySkeleton() {
  const block = 'animate-pulse card p-5';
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
