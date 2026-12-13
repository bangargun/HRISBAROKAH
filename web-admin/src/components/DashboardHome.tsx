'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import { AdminRequest, AdminRequestsStore, REQUEST_STATUS_LABEL, REQUEST_TYPE_LABEL, actionFor } from '@/lib/requests';

interface Ranked {
  rank: number;
  employeeId: string;
  fullName: string;
  outlet: string;
  score: number;
  grade: string | null;
}
interface Counts {
  absent: number;
  leave: number;
  off: number;
}
interface Turnover {
  exits: number;
  averageHeadcount: number;
  percent: number;
}

interface DashboardData {
  range: { from: string; to: string };
  previous: { from: string; to: string };
  outlets: { id: string; name: string }[];
  headcount: {
    outletId: string;
    name: string;
    actual: number;
    ideal: number;
    positions: { positionId: string; title: string; actual: number; ideal: number }[];
  }[];
  absence: { current: Counts; previous: Counts };
  turnover: { current: Turnover; previous: Turnover };
  breaksOver: {
    days: number;
    penalty: number;
    top: { employeeId: string; fullName: string; outlet: string; days: number; lateMinutes: number; penalty: number }[];
  };
  trainings: {
    id: string;
    title: string;
    date: string;
    startTime: string;
    endTime: string;
    mode: string;
    location: string | null;
    trainerName: string;
    participants: number;
  }[];
  kpi: {
    periods: { start: string; end: string }[];
    byOutlet: { outletId: string; name: string; average: number | null; crew: number }[];
    ranking: Ranked[];
    bottom: Ranked[];
    incomplete: number;
  };
}

// Tautan teks: setinggi 44px di layar sentuh
const LINK = 'link inline-flex min-h-11 items-center text-sm sm:min-h-0';

// Sama dengan @Roles di dashboard.controller.ts
const DASHBOARD_VIEWERS = ['SUPER_ADMIN', 'HR_ADMIN', 'AREA_MANAGER', 'STORE_MANAGER'];

const num = new Intl.NumberFormat('id-ID');
const oneDecimal = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const dayMonth = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' });
const weekdayDate = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Tanggal YYYY-MM-DD dibaca sebagai tanggal lokal (bukan UTC) agar tidak bergeser sehari
const parseYmd = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};
const rangeLabel = (from: string, to: string) =>
  from === to ? dayMonth.format(parseYmd(from)) : `${dayMonth.format(parseYmd(from))} s.d. ${dayMonth.format(parseYmd(to))}`;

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
  const role = getSessionUser()?.role;
  const canSeeDashboard = !!role && DASHBOARD_VIEWERS.includes(role);
  const awaitingMe = requests.requests.filter((r) => actionFor(r, role));

  const [from, setFrom] = useState(() => PRESETS[0].range()[0]);
  const [to, setTo] = useState(() => PRESETS[0].range()[1]);
  const [outletId, setOutletId] = useState('');
  const [outlets, setOutlets] = useState<{ id: string; name: string }[]>([]);
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(canSeeDashboard);
  const latest = useRef(0);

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

  const activePreset = PRESETS.find((p) => {
    const [f, t] = p.range();
    return f === from && t === to;
  })?.id;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <AwaitingPanel requests={requests} awaitingMe={awaitingMe} onOpen={onOpen} />

      {canSeeDashboard && (
        <>
          <div className="card flex flex-wrap items-end gap-x-4 gap-y-3 p-4">
            <div>
              <span className="field-label" id="dash-preset-label">Rentang</span>
              <div className="segmented mt-1 flex-wrap" role="group" aria-labelledby="dash-preset-label">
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
                    className="segmented-item min-h-11 sm:min-h-0"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <div>
                <label htmlFor="dash-from" className="field-label">Dari</label>
                <input id="dash-from" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="input mt-1 w-auto" />
              </div>
              <div>
                <label htmlFor="dash-to" className="field-label">Sampai</label>
                <input id="dash-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="input mt-1 w-auto" />
              </div>
            </div>
            {outlets.length > 1 && (
              <div>
                <label htmlFor="dash-outlet" className="field-label">Resto</label>
                <select id="dash-outlet" value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input mt-1 w-auto">
                  <option value="">Semua resto</option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>{o.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-3">
              {loading && data && (
                <span role="status" className="text-sm text-slate-600">Memperbarui…</span>
              )}
              <button type="button" onClick={() => onOpen('attendance', 'daily-timesheet')} className={LINK}>
                Lihat presensi hari ini
              </button>
              <button
                type="button"
                onClick={() => {
                  load();
                  requests.reload();
                }}
                disabled={loading}
                className="btn btn-secondary"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden /> Muat ulang
              </button>
            </div>
          </div>

          {(!from || !to) && <p className="alert-warning">Isi tanggal awal dan akhir untuk melihat dashboard.</p>}

          {error ? (
            <div role="alert" className="alert-error flex flex-wrap items-center justify-between gap-2">
              <span>Dashboard gagal dimuat: {error}</span>
              <button type="button" onClick={load} className="btn btn-secondary btn-sm">Coba lagi</button>
            </div>
          ) : !data ? (
            <div className="card">
              <PanelLoading />
            </div>
          ) : (
            <div className="space-y-5" aria-busy={loading}>
              <HeadcountPanel data={data} onOpen={onOpen} />
              <div className="grid gap-5 lg:grid-cols-3">
                <AbsencePanel data={data} />
                <TurnoverPanel data={data} />
              </div>
              <div className="grid gap-5 lg:grid-cols-2">
                <BreaksPanel data={data} onOpen={onOpen} />
                <TrainingPanel data={data} onOpen={onOpen} />
              </div>
              <KpiPanel data={data} onOpen={onOpen} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PanelLoading() {
  return (
    <p className="flex items-center justify-center gap-2 p-8 text-sm text-slate-600">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat…
    </p>
  );
}

function Panel({
  id,
  title,
  note,
  action,
  className = '',
  children,
}: {
  id: string;
  title: string;
  note?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`card ${className}`} aria-labelledby={id}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 border-b border-slate-200 px-4 py-3">
        <div>
          <h2 id={id} className="text-sm font-semibold text-slate-900">{title}</h2>
          {note && <p className="mt-0.5 text-xs text-slate-600">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Perubahan dibanding rentang sebelumnya. Untuk angka di sini, naik berarti memburuk. */
function Change({ now, prev, unit = '', decimals = false }: { now: number; prev: number; unit?: string; decimals?: boolean }) {
  const fmt = (n: number) => (decimals ? oneDecimal : num).format(n);
  const diff = Math.round((now - prev) * 10) / 10;
  if (diff === 0) return <span className="text-slate-600">sama dengan sebelumnya ({fmt(prev)}{unit})</span>;
  return (
    <span className={diff > 0 ? 'text-rose-700' : 'text-emerald-700'}>
      {diff > 0 ? 'naik' : 'turun'} {fmt(Math.abs(diff))}
      {decimals ? ' poin' : ''} dari {fmt(prev)}{unit}
    </span>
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
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <h2 id="dash-awaiting" className="flex items-baseline gap-2 text-sm font-semibold text-slate-900">
          Menunggu tindakan Anda
          {!first && (
            <span className={`text-lg tabular-nums ${awaitingMe.length ? 'text-amber-800' : 'text-slate-600'}`}>
              {awaitingMe.length}
              <span className="sr-only"> pengajuan</span>
            </span>
          )}
        </h2>
        <button type="button" onClick={() => onOpen('requests')} className="btn btn-secondary btn-sm">
          Buka Persetujuan
        </button>
      </div>
      {first ? (
        <PanelLoading />
      ) : requests.error && requests.requests.length === 0 ? (
        <p role="alert" className="border-t border-slate-100 px-4 py-3 text-sm text-rose-800">{requests.error}</p>
      ) : awaitingMe.length === 0 ? (
        <p className="border-t border-slate-100 px-4 py-3 text-sm text-slate-600">Tidak ada pengajuan yang menunggu keputusan Anda.</p>
      ) : (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {awaitingMe.slice(0, SHOWN).map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2 text-sm">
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
            <li className="px-4 py-2 text-xs text-slate-600">dan {awaitingMe.length - SHOWN} pengajuan lainnya</li>
          )}
        </ul>
      )}
    </section>
  );
}

function HeadcountPanel({ data, onOpen }: { data: DashboardData; onOpen: Props['onOpen'] }) {
  const rows = data.headcount
    .map((o) => {
      const short = o.positions.filter((p) => p.ideal > 0 && p.actual < p.ideal);
      return { ...o, short, gap: short.reduce((n, p) => n + p.ideal - p.actual, 0) };
    })
    .sort((a, b) => b.gap - a.gap || a.name.localeCompare(b.name, 'id'));
  const totalGap = rows.reduce((n, r) => n + r.gap, 0);
  const restosShort = rows.filter((r) => r.gap > 0).length;
  const anyIdeal = rows.some((r) => r.ideal > 0);
  const setIdeal = (
    <button type="button" onClick={() => onOpen('outlets', 'outlet-master')} className={LINK}>
      Atur jumlah ideal
    </button>
  );

  return (
    <Panel id="dash-headcount" title="Karyawan dibanding jumlah ideal" note="Karyawan aktif saat ini per jabatan." action={anyIdeal ? setIdeal : undefined}>
      {rows.length === 0 ? (
        <p className="empty-state">Belum ada resto aktif.</p>
      ) : !anyIdeal ? (
        <div className="p-4 text-sm text-slate-700">
          <p>Jumlah ideal per jabatan belum diisi untuk resto mana pun, jadi kekurangan karyawan belum bisa dihitung.</p>
          <p className="mt-1">
            Isi di menu Cabang, bagian &ldquo;Jumlah ideal per jabatan&rdquo;.{' '}
            <button type="button" onClick={() => onOpen('outlets', 'outlet-master')} className="link">
              Buka menu Cabang
            </button>
          </p>
        </div>
      ) : (
        <>
          <div className="border-b border-slate-100 px-4 py-4">
            {totalGap > 0 ? (
              <p className="text-slate-700">
                <span className="text-3xl font-semibold tabular-nums text-rose-700">Kurang {num.format(totalGap)} orang</span>
                <span className="ml-2 text-sm">
                  di {restosShort} dari {rows.length} resto
                </span>
              </p>
            ) : (
              <p className="text-lg font-semibold text-slate-900">Semua jabatan sudah terisi sesuai jumlah ideal.</p>
            )}
          </div>
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => (
              <li key={r.outletId} className="grid gap-x-6 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
                <div>
                  <p className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-medium text-slate-900">{r.name}</span>
                    <span className="shrink-0 text-sm tabular-nums text-slate-700">
                      {r.ideal > 0 ? `${r.actual}/${r.ideal}` : r.actual}
                    </span>
                  </p>
                  {r.ideal > 0 && <FillBar actual={r.actual} ideal={r.ideal} />}
                </div>
                <div className="text-sm">
                  {r.ideal === 0 ? (
                    <p className="text-slate-600">Jumlah ideal belum diisi.</p>
                  ) : r.short.length === 0 ? (
                    <p className="text-slate-600">Tidak ada jabatan yang kurang.</p>
                  ) : (
                    <ul className="flex flex-wrap gap-x-4 gap-y-1">
                      {r.short.map((p) => (
                        <li key={p.positionId} className="text-slate-800">
                          {p.title} <span className="tabular-nums">{p.actual}/{p.ideal}</span>
                          <span className="font-medium text-rose-700"> · kurang {p.ideal - p.actual}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

/** Batang terisi = karyawan ada, sisa merah = kekurangan. Angka di sebelahnya tetap jadi sumber utama. */
function FillBar({ actual, ideal }: { actual: number; ideal: number }) {
  const filled = Math.min(100, (actual / ideal) * 100);
  return (
    <div className="mt-1.5 flex h-2 overflow-hidden rounded-sm bg-slate-100" aria-hidden>
      <div className="bg-ink-700" style={{ width: `${filled}%` }} />
      {filled < 100 && <div className="flex-1 bg-rose-500" />}
    </div>
  );
}

function AbsencePanel({ data }: { data: DashboardData }) {
  const { current: c, previous: p } = data.absence;
  return (
    <Panel
      id="dash-absence"
      title="Tidak hadir"
      note={`Hari-orang, ${rangeLabel(data.range.from, data.range.to)}. Dibanding ${rangeLabel(data.previous.from, data.previous.to)}.`}
      className="lg:col-span-2"
    >
      <div className="grid gap-4 p-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div>
          <p className="text-sm font-medium text-slate-700">Alpa (tanpa pengajuan)</p>
          <p className="mt-1 text-4xl font-semibold tabular-nums text-slate-900">{num.format(c.absent)}</p>
          <p className="mt-1 text-sm">
            <Change now={c.absent} prev={p.absent} />
          </p>
        </div>
        <dl className="space-y-3 text-sm sm:border-l sm:border-slate-100 sm:pl-4">
          <div>
            <dt className="text-slate-700">Cuti, izin, sakit</dt>
            <dd className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-xl font-semibold tabular-nums text-slate-900">{num.format(c.leave)}</span>
              <Change now={c.leave} prev={p.leave} />
            </dd>
          </div>
          <div>
            <dt className="text-slate-700">Off disetujui</dt>
            <dd className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-xl font-semibold tabular-nums text-slate-900">{num.format(c.off)}</span>
              <span className="text-slate-600">sebelumnya {num.format(p.off)}</span>
            </dd>
          </div>
        </dl>
      </div>
    </Panel>
  );
}

function TurnoverPanel({ data }: { data: DashboardData }) {
  const { current: c, previous: p } = data.turnover;
  return (
    <Panel id="dash-turnover" title="Turnover" note="Karyawan keluar dibagi rata-rata jumlah karyawan.">
      <div className="p-4">
        <p className="text-3xl font-semibold tabular-nums text-slate-900">{oneDecimal.format(c.percent)}%</p>
        <p className="mt-1 text-sm text-slate-700">
          {num.format(c.exits)} keluar dari rata-rata {oneDecimal.format(c.averageHeadcount)} orang
        </p>
        <p className="mt-2 text-sm">
          <Change now={c.percent} prev={p.percent} unit="%" decimals />
        </p>
      </div>
    </Panel>
  );
}

function BreaksPanel({ data, onOpen }: { data: DashboardData; onOpen: Props['onOpen'] }) {
  const b = data.breaksOver;
  return (
    <Panel
      id="dash-breaks"
      title="Istirahat lewat batas"
      action={
        <button type="button" onClick={() => onOpen('attendance', 'break-recap')} className={LINK}>
          Rekap istirahat
        </button>
      }
    >
      {b.days === 0 ? (
        <p className="p-4 text-sm text-slate-600">Tidak ada yang telat kembali dari istirahat di rentang ini.</p>
      ) : (
        <>
          <p className="px-4 pt-3 text-sm text-slate-700">
            <span className="text-xl font-semibold tabular-nums text-slate-900">{num.format(b.days)}</span> hari telat kembali, denda{' '}
            <span className="font-semibold tabular-nums text-slate-900">{rupiah.format(b.penalty)}</span>
          </p>
          <ol className="mt-2 divide-y divide-slate-100 border-t border-slate-100">
            {b.top.slice(0, 5).map((e) => (
              <li key={e.employeeId} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <span className="min-w-0">
                  <span className="block truncate text-slate-900">{e.fullName}</span>
                  <span className="block truncate text-xs text-slate-600">{e.outlet}</span>
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  <span className="block text-slate-900">{e.days} hari · {e.lateMinutes} menit</span>
                  <span className="block text-xs text-slate-600">{rupiah.format(e.penalty)}</span>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </Panel>
  );
}

function TrainingPanel({ data, onOpen }: { data: DashboardData; onOpen: Props['onOpen'] }) {
  const open = () => onOpen('development', 'training-schedules');
  return (
    <Panel
      id="dash-training"
      title="Training mendatang"
      action={
        data.trainings.length > 0 ? (
          <button type="button" onClick={open} className={LINK}>Jadwal pelatihan</button>
        ) : undefined
      }
    >
      {data.trainings.length === 0 ? (
        <p className="p-4 text-sm text-slate-600">
          Belum ada training terjadwal.{' '}
          <button type="button" onClick={open} className="link">Buat jadwal pelatihan</button>
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.trainings.map((t) => (
            <li key={t.id} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 px-4 py-2.5 text-sm">
              <span className="tabular-nums">
                <span className="block font-medium text-slate-900">{weekdayDate.format(parseYmd(t.date))}</span>
                <span className="block text-xs text-slate-600">{t.startTime}–{t.endTime}</span>
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium text-slate-900">{t.title}</span>
                <span className="block text-xs text-slate-600">
                  {t.trainerName} · {t.participants} peserta · {t.mode === 'ONLINE' ? 'Online' : t.location || 'Lokasi belum diisi'}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function KpiPanel({ data, onOpen }: { data: DashboardData; onOpen: Props['onOpen'] }) {
  const k = data.kpi;
  const noneEnded = k.periods.every((p) => p.end > data.range.to);
  const periodNote =
    k.periods.length === 0
      ? 'Belum ada periode gaji yang selesai di rentang ini.'
      : `Periode gaji ${k.periods
          .map((p) => `${rangeLabel(p.start, p.end)}${p.end > data.range.to ? ' (berjalan)' : ''}`)
          .join(', ')}.${noneEnded ? ' Belum ada periode gaji yang selesai di rentang ini.' : ''}`;

  return (
    <Panel
      id="dash-kpi"
      title="KPI kru"
      note={periodNote}
      action={
        <button type="button" onClick={() => onOpen('performance', 'kpi-matrix')} className={LINK}>
          Buka KPI Kru
        </button>
      }
    >
      {k.byOutlet.length === 0 && k.ranking.length === 0 ? (
        <p className="p-4 text-sm text-slate-600">Belum ada nilai KPI di rentang ini.</p>
      ) : (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="border-b border-slate-100 p-4 lg:border-b-0 lg:border-r">
            <h3 className="text-sm font-medium text-slate-700">Rata-rata per resto</h3>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {k.byOutlet.map((o) => (
                <li key={o.outletId} className="flex items-baseline justify-between gap-3 py-1.5">
                  <span className="min-w-0 truncate text-slate-900">{o.name}</span>
                  <span className="shrink-0 tabular-nums">
                    {o.average === null ? (
                      <span className="text-slate-600">belum ada</span>
                    ) : (
                      <span className="font-semibold text-slate-900">{oneDecimal.format(o.average)}</span>
                    )}
                    <span className="ml-2 text-xs text-slate-600">{o.crew} kru</span>
                  </span>
                </li>
              ))}
            </ul>
            {k.incomplete > 0 && (
              <p className="mt-3 text-sm text-amber-800">{k.incomplete} kru KPI-nya belum lengkap, tidak masuk peringkat.</p>
            )}
          </div>
          <div className="grid gap-x-6 gap-y-4 p-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <RankList title="10 teratas" rows={k.ranking} empty="Belum ada kru dengan KPI lengkap." />
            {k.bottom.length > 0 && <RankList title="5 terbawah" rows={k.bottom} />}
          </div>
        </div>
      )}
    </Panel>
  );
}

function RankList({ title, rows, empty }: { title: string; rows: Ranked[]; empty?: string }) {
  return (
    <div>
      <h3 className="text-sm font-medium text-slate-700">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">{empty}</p>
      ) : (
        <ol className="mt-2 space-y-1 text-sm">
          {rows.map((r) => (
            <li key={r.employeeId} className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-baseline gap-2">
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
      )}
    </div>
  );
}
