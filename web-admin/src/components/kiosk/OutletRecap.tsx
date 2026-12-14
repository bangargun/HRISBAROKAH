'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, LayoutDashboard, Loader2, RefreshCw, Share2, X } from 'lucide-react';
import { kioskFetch } from '@/lib/kiosk/api';
import { panel } from './ui';
import { downloadBlob, renderRecapPng } from '@/lib/kiosk/recapImage';
import type { BreakSession } from '@/lib/kiosk/types';

// Kembali ke Dashboard bila tidak disentuh selama ini
const IDLE_MS = 60_000;

type AwayKind = 'SAKIT_INAP' | 'SAKIT_JALAN' | 'SAKIT_TANPA_SURAT' | 'IZIN' | 'CUTI' | 'OFF';
const AWAY_LABEL: Record<AwayKind, string> = {
  SAKIT_INAP: 'Sakit rawat inap',
  SAKIT_JALAN: 'Sakit rawat jalan',
  SAKIT_TANPA_SURAT: 'Sakit tanpa surat',
  IZIN: 'Izin',
  CUTI: 'Cuti',
  OFF: 'Off',
};
const STATUS_LABEL: Record<string, string> = {
  PENDING_STORE_MANAGER: 'Menunggu Kepala Cabang',
  PENDING_HR: 'Menunggu HR',
  APPROVED: 'Disetujui',
};

interface TodayRow {
  employeeId: string;
  fullName: string;
  position: string;
  status: 'ON_TIME' | 'LATE' | 'AWAY' | 'NOT_YET' | 'NO_NOTICE' | 'NOT_SCHEDULED';
  clockIn?: string;
  clockOut?: string | null;
  lateMinutes?: number;
  reason?: AwayKind;
}
interface PeriodRow {
  employeeId: string;
  fullName: string;
  present: number;
  lateDays: number;
  lateMinutes: number;
  SAKIT_INAP: number;
  SAKIT_JALAN: number;
  SAKIT_TANPA_SURAT: number;
  IZIN: number;
  CUTI: number;
  OFF: number;
  noNotice: number;
}
interface BreakRow {
  breakId: string;
  employeeId: string;
  fullName: string;
  session: string | null;
  start: string;
  end: string | null;
  countedUntil: string | null;
  minutes: number;
  lateMinutes: number;
  charged: number;
  tolerated: number;
  autoStarted: boolean;
}
interface BreakSummary {
  employeeId: string;
  fullName: string;
  days: number;
  lateMinutes: number;
  tolerated: number;
  charged: number;
  autoStarted: number;
}
interface Recap {
  outlet: { name: string; breakLimitMins: number };
  today: string;
  period: { start: string; end: string };
  attendance: { today: TodayRow[]; period: PeriodRow[] };
  breaks: { today: BreakRow[]; period: BreakSummary[]; rules: { dailyTolerance: number; monthlyTolerance: number } };
  leave: {
    offQuota: number;
    crew: { employeeId: string; fullName: string; offTaken: number; leaveBalance: number; hasRoster: boolean }[];
    upcoming: { fullName: string; kind: AwayKind | null; status: string; startDate: string; endDate: string; totalDays: number | null }[];
  };
}

type Tab = 'attendance' | 'breaks' | 'leave';
type Range = 'today' | 'period';

const dayFmt = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
const day = (ymd: string) => dayFmt.format(new Date(`${ymd}T00:00:00Z`));
const seg = (on: boolean) => `min-h-12 rounded-md px-4 text-base font-semibold ${on ? 'bg-brand-400 text-ink' : 'text-slate-300 hover:bg-ink-700'}`;
const th = 'px-3 py-2 text-left text-sm font-medium text-slate-400';
const td = 'px-3 py-2.5 text-base text-slate-200 tabular-nums';
const num = (n: number, tone = 'text-slate-200') => <span className={n ? tone : 'text-slate-600'}>{n || '–'}</span>;

/** Rekapan cabang di tablet: Kehadiran, Istirahat, Off & cuti. Butuh internet, tanpa angka gaji. */
export default function OutletRecap({
  outletName,
  deviceName,
  breakRoster,
  onDashboard,
}: {
  outletName: string;
  deviceName: string;
  // Pembagian sesi istirahat dari bootstrap tablet (untuk gambar rekap harian)
  breakRoster: { date: string; sessions: BreakSession[] } | null;
  onDashboard: () => void;
}) {
  const [tab, setTab] = useState<Tab>('attendance');
  const [range, setRange] = useState<Range>('today');
  const [data, setData] = useState<Recap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const idle = useRef<ReturnType<typeof setTimeout>>();
  const [saving, setSaving] = useState<string | null>(null);
  // Gambar rekap yang sudah dibuat, ditampilkan di layar: tablet mode layar penuh tidak menampilkan unduhan
  const [image, setImage] = useState<{ url: string; file: File } | null>(null);
  const closeImage = () => {
    if (image) URL.revokeObjectURL(image.url);
    setImage(null);
  };
  const canShare = !!image && typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [image.file] });

  async function shareImage() {
    if (!image) return;
    try {
      await navigator.share({ files: [image.file], title: image.file.name });
    } catch (e) {
      // Batal dari menu bagikan bukan kesalahan
      if ((e as Error).name !== 'AbortError') setSaving('Gagal membagikan. Tekan Simpan gambar, atau tekan lama gambarnya.');
    }
  }

  // Gambar rekap hari ini (jam masuk, telat, sesi istirahat) untuk dikirim ke grup WhatsApp
  async function downloadToday() {
    if (!data) return;
    setSaving('Membuat gambar…');
    try {
      const sessions = breakRoster && breakRoster.date === data.today && breakRoster.sessions.length > 0 ? breakRoster.sessions : null;
      const blob = await renderRecapPng({
        outletName: data.outlet.name,
        date: data.today,
        generatedAt: new Date(),
        rows: data.attendance.today.map((r) => ({ ...r, reasonLabel: r.reason ? AWAY_LABEL[r.reason] : undefined })),
        sessions,
      });
      const slug = data.outlet.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const file = new File([blob], `rekap-${slug}-${data.today}.png`, { type: 'image/png' });
      setImage({ url: URL.createObjectURL(blob), file });
      setSaving(null);
    } catch (e) {
      setSaving((e as Error).message || 'Gagal membuat gambar');
      setTimeout(() => setSaving(null), 4000);
    }
  }

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await kioskFetch('/kiosk/outlet-recap');
      if (!res.ok) throw new Error();
      setData((await res.json()) as Recap);
    } catch {
      setError('Rekapan butuh internet. Sambungkan tablet lalu muat ulang.');
    } finally {
      setLoading(false);
    }
  }, []);

  const touch = useCallback(() => {
    clearTimeout(idle.current);
    idle.current = setTimeout(onDashboard, IDLE_MS);
  }, [onDashboard]);

  useEffect(() => {
    void load();
    touch();
    return () => clearTimeout(idle.current);
  }, [load, touch]);

  return (
    <div className="flex min-h-screen flex-col" onPointerDown={touch}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-700 px-4 py-3 sm:px-6">
        <div>
          <h1 className="text-lg font-semibold text-white">{outletName}</h1>
          <p className="text-xs text-slate-400">{deviceName}</p>
        </div>
        <nav aria-label="Menu tablet" className="flex gap-1 rounded-lg border border-ink-700 bg-ink-900 p-1">
          <button type="button" onClick={onDashboard} className={seg(false)}>
            <LayoutDashboard className="mr-2 inline h-5 w-5" aria-hidden />
            Dashboard
          </button>
          <button type="button" aria-current="page" className={seg(true)}>
            Rekapan
          </button>
        </nav>
      </header>

      {image && (
        <div role="dialog" aria-modal="true" aria-label="Gambar rekap hari ini" className="fixed inset-0 z-50 flex flex-col gap-3 bg-ink/95 p-4">
          <div className="flex flex-wrap items-center justify-end gap-2">
            {canShare && (
              <button type="button" onClick={() => void shareImage()} className="flex min-h-12 items-center gap-2 rounded-lg bg-brand-400 px-4 text-base font-semibold text-ink">
                <Share2 className="h-5 w-5" aria-hidden /> Bagikan (WhatsApp)
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                downloadBlob(image.file, image.file.name);
                setSaving('Gambar disimpan ke folder Unduhan (Download)');
                setTimeout(() => setSaving(null), 4000);
              }}
              className="flex min-h-12 items-center gap-2 rounded-lg border border-ink-700 bg-ink-800 px-4 text-base font-semibold text-slate-100"
            >
              <Download className="h-5 w-5" aria-hidden /> Simpan gambar
            </button>
            <button type="button" onClick={closeImage} className="flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-ink-700 bg-ink-800 text-slate-100" aria-label="Tutup gambar">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
          {saving && <p role="status" className="rounded-lg bg-ink-800 px-4 py-2 text-base text-slate-200">{saving}</p>}
          <div className="min-h-0 flex-1 overflow-auto rounded-lg bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image.url} alt="Rekap absen hari ini" className="mx-auto w-full max-w-3xl" />
          </div>
          <p className="text-center text-sm text-slate-400">Bila tombol tidak berfungsi di tablet ini, tekan lama gambarnya lalu pilih Simpan atau Bagikan gambar.</p>
        </div>
      )}

      <main className="flex flex-1 flex-col gap-4 px-4 py-5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Rekapan" className="flex gap-1 rounded-lg border border-ink-700 bg-ink-800 p-1">
            {(
              [
                ['attendance', 'Kehadiran'],
                ['breaks', 'Istirahat'],
                ['leave', 'Off & cuti'],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={seg(tab === id)}>
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {tab !== 'leave' && (
              <div role="group" aria-label="Rentang" className="flex gap-1 rounded-lg border border-ink-700 bg-ink-800 p-1">
                <button type="button" aria-pressed={range === 'today'} onClick={() => setRange('today')} className={seg(range === 'today')}>
                  Hari ini
                </button>
                <button type="button" aria-pressed={range === 'period'} onClick={() => setRange('period')} className={seg(range === 'period')}>
                  Periode ini
                </button>
              </div>
            )}
            <button type="button" onClick={() => void downloadToday()} disabled={!data || saving === 'Membuat gambar…'} className="flex min-h-12 items-center gap-2 rounded-lg bg-brand-400 px-4 text-base font-semibold text-ink disabled:opacity-50">
              <Download className="h-5 w-5" aria-hidden />
              Unduh rekap hari ini
            </button>
            <button type="button" onClick={() => void load()} disabled={loading} className="flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-ink-700 bg-ink-800 text-slate-200 hover:bg-ink-700" aria-label="Muat ulang rekapan">
              {loading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <RefreshCw className="h-5 w-5" aria-hidden />}
            </button>
          </div>
        </div>

        {saving && (
          <p role="status" className="rounded-lg bg-ink-800 px-4 py-2 text-base text-slate-200">
            {saving}
          </p>
        )}
        {data && (
          <p className="text-sm text-slate-400">
            {range === 'today' || tab === 'leave' ? `Hari ini, ${day(data.today)}` : `Periode gaji ${day(data.period.start)} – ${day(data.period.end)}, sampai hari ini`}
          </p>
        )}

        {error ? (
          <p className={`${panel} p-8 text-center text-lg text-slate-300`}>{error}</p>
        ) : !data ? (
          <p className={`${panel} flex items-center justify-center gap-2 p-8 text-lg text-slate-400`}>
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Memuat rekapan…
          </p>
        ) : tab === 'attendance' ? (
          range === 'today' ? <AttendanceToday rows={data.attendance.today} /> : <AttendancePeriod rows={data.attendance.period} />
        ) : tab === 'breaks' ? (
          range === 'today' ? <BreaksToday rows={data.breaks.today} limit={data.outlet.breakLimitMins} /> : <BreaksPeriod rows={data.breaks.period} rules={data.breaks.rules} />
        ) : (
          <Leave leave={data.leave} />
        )}
      </main>
    </div>
  );
}

function Section({ title, count, tone, children }: { title: string; count: number; tone: string; children: React.ReactNode }) {
  return (
    <section className={`${panel} flex min-h-40 flex-col p-4`}>
      <h2 className="flex items-baseline justify-between gap-2 text-base font-semibold text-white">
        {title}
        <span className={`text-3xl font-bold tabular-nums ${tone}`}>{count}</span>
      </h2>
      <ul className="mt-3 space-y-2 overflow-y-auto">{children}</ul>
    </section>
  );
}

function Line({ name, right, sub, tone = 'text-slate-300' }: { name: string; right: string; sub?: string; tone?: string }) {
  return (
    <li className="flex items-start justify-between gap-3 rounded-md bg-ink-900/60 px-3 py-2">
      <span className="min-w-0">
        <span className="block truncate text-base font-medium text-white">{name}</span>
        {sub && <span className="block text-sm text-slate-400">{sub}</span>}
      </span>
      <span className={`flex-none text-sm font-semibold tabular-nums ${tone}`}>{right}</span>
    </li>
  );
}

function AttendanceToday({ rows }: { rows: TodayRow[] }) {
  const onTime = rows.filter((r) => r.status === 'ON_TIME');
  const late = rows.filter((r) => r.status === 'LATE');
  const away = rows.filter((r) => r.status === 'AWAY' || r.status === 'NO_NOTICE' || r.status === 'NOT_YET');
  const empty = <li className="text-sm text-slate-500">Tidak ada</li>;
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Section title="Hadir tepat waktu" count={onTime.length} tone="text-emerald-300">
        {onTime.length ? onTime.map((r) => <Line key={r.employeeId} name={r.fullName} sub={r.position} right={`Masuk ${r.clockIn}`} />) : empty}
      </Section>
      <Section title="Hadir telat" count={late.length} tone="text-orange-300">
        {late.length ? late.map((r) => <Line key={r.employeeId} name={r.fullName} sub={`Masuk ${r.clockIn}`} right={`${r.lateMinutes} menit`} tone="text-orange-300" />) : empty}
      </Section>
      <Section title="Tidak masuk" count={away.filter((r) => r.status !== 'NOT_YET').length} tone="text-rose-300">
        {away.length
          ? away.map((r) => (
              <Line
                key={r.employeeId}
                name={r.fullName}
                sub={r.position}
                right={r.status === 'AWAY' ? AWAY_LABEL[r.reason!] : r.status === 'NO_NOTICE' ? 'Tanpa keterangan' : 'Belum absen'}
                tone={r.status === 'NOT_YET' ? 'text-slate-400' : r.status === 'NO_NOTICE' ? 'text-rose-300' : 'text-brand-200'}
              />
            ))
          : empty}
      </Section>
    </div>
  );
}

function AttendancePeriod({ rows }: { rows: PeriodRow[] }) {
  const cols: [keyof PeriodRow, string, string][] = [
    ['present', 'Hadir', 'text-emerald-300'],
    ['lateDays', 'Telat', 'text-orange-300'],
    ['SAKIT_INAP', 'Sakit inap', 'text-brand-200'],
    ['SAKIT_JALAN', 'Sakit jalan', 'text-brand-200'],
    ['SAKIT_TANPA_SURAT', 'Sakit tanpa surat', 'text-rose-300'],
    ['IZIN', 'Izin', 'text-brand-200'],
    ['CUTI', 'Cuti', 'text-brand-200'],
    ['OFF', 'Off', 'text-slate-300'],
    ['noNotice', 'Tanpa ket.', 'text-rose-300'],
  ];
  const total = (k: keyof PeriodRow) => rows.reduce((n, r) => n + Number(r[k]), 0);
  return (
    <div className={`${panel} overflow-x-auto`}>
      <table className="w-full min-w-[900px]">
        <thead className="border-b border-ink-700">
          <tr>
            <th scope="col" className={th}>Kru</th>
            {cols.map(([, label]) => (
              <th key={label} scope="col" className={`${th} text-right`}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-700/60">
          {rows.map((r) => (
            <tr key={r.employeeId}>
              <th scope="row" className="px-3 py-2.5 text-left text-base font-medium text-white">{r.fullName}</th>
              {cols.map(([k, label, tone]) => (
                <td key={label} className={`${td} text-right`}>
                  {num(Number(r[k]), tone)}
                  {k === 'lateDays' && r.lateMinutes > 0 && <span className="block text-xs text-slate-400">{r.lateMinutes} mnt</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-ink-600">
          <tr>
            <th scope="row" className="px-3 py-2.5 text-left text-base font-semibold text-white">Total</th>
            {cols.map(([k, label]) => (
              <td key={label} className={`${td} text-right font-semibold text-white`}>{total(k)}</td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function BreaksToday({ rows, limit }: { rows: BreakRow[]; limit: number }) {
  if (!rows.length) return <p className={`${panel} p-8 text-center text-lg text-slate-400`}>Belum ada istirahat hari ini.</p>;
  const sessions = Array.from(new Set(rows.map((r) => r.session ?? 'Tanpa sesi'))).sort();
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {sessions.map((s) => {
        const list = rows.filter((r) => (r.session ?? 'Tanpa sesi') === s);
        return (
          <Section key={s} title={s === 'Tanpa sesi' ? s : `Sesi ${s}`} count={list.length} tone="text-brand-200">
            {list.map((r) => (
              <Line
                key={r.breakId}
                name={r.fullName}
                sub={`${r.start} – ${r.end ?? `belum kembali (dihitung s.d. ${r.countedUntil})`} · ${r.minutes} mnt dari ${limit}${r.autoStarted ? ' · mulai otomatis' : ''}`}
                right={r.lateMinutes ? `telat ${r.lateMinutes} mnt${r.charged ? `, ${r.charged} dipotong` : ''}` : 'tepat'}
                tone={r.charged ? 'text-rose-300' : r.lateMinutes ? 'text-orange-300' : 'text-emerald-300'}
              />
            ))}
          </Section>
        );
      })}
    </div>
  );
}

function BreaksPeriod({ rows, rules }: { rows: BreakSummary[]; rules: { dailyTolerance: number; monthlyTolerance: number } }) {
  if (!rows.length) return <p className={`${panel} p-8 text-center text-lg text-slate-400`}>Belum ada istirahat di periode ini.</p>;
  return (
    <div className={`${panel} overflow-x-auto`}>
      <p className="px-4 pt-3 text-sm text-slate-400">Toleransi terlambat kembali {rules.dailyTolerance} menit per hari dan {rules.monthlyTolerance} menit per periode.</p>
      <table className="w-full min-w-[720px]">
        <thead className="border-b border-ink-700">
          <tr>
            <th scope="col" className={th}>Kru</th>
            <th scope="col" className={`${th} text-right`}>Hari istirahat</th>
            <th scope="col" className={`${th} text-right`}>Terlambat</th>
            <th scope="col" className={`${th} text-right`}>Ditoleransi</th>
            <th scope="col" className={`${th} text-right`}>Dipotong</th>
            <th scope="col" className={`${th} text-right`}>Mulai otomatis</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-700/60">
          {rows.map((r) => (
            <tr key={r.employeeId}>
              <th scope="row" className="px-3 py-2.5 text-left text-base font-medium text-white">{r.fullName}</th>
              <td className={`${td} text-right`}>{r.days}</td>
              <td className={`${td} text-right`}>{num(r.lateMinutes, 'text-orange-300')}{r.lateMinutes ? ' mnt' : ''}</td>
              <td className={`${td} text-right`}>{num(r.tolerated)}{r.tolerated ? ' mnt' : ''}</td>
              <td className={`${td} text-right`}>{num(r.charged, 'font-semibold text-rose-300')}{r.charged ? ' mnt' : ''}</td>
              <td className={`${td} text-right`}>{num(r.autoStarted)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Leave({ leave }: { leave: Recap['leave'] }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className={`${panel} p-4`}>
        <h2 className="text-base font-semibold text-white">Jatah off periode ini & sisa cuti</h2>
        <ul className="mt-3 space-y-2">
          {leave.crew.map((c) => (
            <li key={c.employeeId} className="flex items-center justify-between gap-3 rounded-md bg-ink-900/60 px-3 py-2">
              <span className="truncate text-base font-medium text-white">{c.fullName}</span>
              <span className="flex flex-none gap-4 text-sm tabular-nums">
                <span className={c.offTaken > leave.offQuota ? 'font-semibold text-rose-300' : 'text-slate-300'}>
                  {c.hasRoster ? `Off ${c.offTaken}/${leave.offQuota}` : 'Jadwal belum dibuat'}
                </span>
                <span className="text-brand-200">Cuti {c.leaveBalance} hari</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className={`${panel} p-4`}>
        <h2 className="text-base font-semibold text-white">Pengajuan berjalan & 14 hari ke depan</h2>
        {leave.upcoming.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Tidak ada pengajuan.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {leave.upcoming.map((u, i) => (
              <li key={i} className="flex items-start justify-between gap-3 rounded-md bg-ink-900/60 px-3 py-2">
                <span>
                  <span className="block text-base font-medium text-white">{u.fullName}</span>
                  <span className="block text-sm text-slate-400">
                    {u.kind ? AWAY_LABEL[u.kind] : '-'} · {day(u.startDate)}{u.endDate !== u.startDate ? ` – ${day(u.endDate)}` : ''}
                  </span>
                </span>
                <span className={`flex-none text-sm font-semibold ${u.status === 'APPROVED' ? 'text-emerald-300' : 'text-brand-200'}`}>{STATUS_LABEL[u.status] ?? u.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
