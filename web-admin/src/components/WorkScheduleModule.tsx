'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import Dialog from '@/components/Dialog';

type Kind = 'HADIR' | 'TELAT' | 'MANGKIR' | 'OFF' | 'BELUM' | 'CUTI_TAHUNAN' | 'CUTI_KHUSUS' | 'IZIN' | 'SAKIT';
type Group = 'MASUK' | 'HADIR' | 'TELAT' | 'MANGKIR' | 'OFF' | 'CUTI' | 'IZIN' | 'SAKIT' | 'AWAY';

interface DayCell {
  kind: Kind | null;
  awayOutlet: string | null;
}

interface EmployeeMonth {
  id: string;
  fullName: string;
  position: { title: string } | null;
  days: Record<string, DayCell>;
}

interface MonthData {
  days: string[];
  today: string;
  employees: EmployeeMonth[];
}

// Urutan tampil, nama, dan warna tiap status
const GROUPS: [Group, string, string][] = [
  ['MASUK', 'Dijadwalkan masuk', 'bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-300'],
  ['HADIR', 'Hadir', 'bg-emerald-600 text-white'],
  ['TELAT', 'Telat', 'bg-amber-400 text-amber-950'],
  ['MANGKIR', 'Alpa (tanpa pengajuan)', 'bg-rose-600 text-white'],
  ['OFF', 'Off disetujui', 'bg-slate-200 text-slate-700'],
  ['CUTI', 'Cuti', 'bg-sky-200 text-sky-900'],
  ['IZIN', 'Izin', 'bg-violet-200 text-violet-900'],
  ['SAKIT', 'Sakit', 'bg-teal-200 text-teal-900'],
  ['AWAY', 'Tugas di cabang lain', 'bg-indigo-200 text-indigo-900'],
];
const STYLE = Object.fromEntries(GROUPS.map(([g, , c]) => [g, c])) as Record<Group, string>;
const LABEL = Object.fromEntries(GROUPS.map(([g, l]) => [g, l])) as Record<Group, string>;

function groupOf(cell: DayCell): Group | null {
  if (cell.awayOutlet && cell.kind !== 'HADIR' && cell.kind !== 'TELAT') return 'AWAY';
  switch (cell.kind) {
    case 'BELUM':
      return 'MASUK';
    case 'CUTI_TAHUNAN':
    case 'CUTI_KHUSUS':
      return 'CUTI';
    case null:
      return null;
    default:
      return cell.kind;
  }
}

// Sama dengan @Roles PUT /schedules di backend
const EDITORS = ['SUPER_ADMIN', 'HR_ADMIN', 'AREA_MANAGER', 'STORE_MANAGER'];
const DAY_NAMES = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const monthFmt = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayFmt = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function shiftMonth(month: string, n: number) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

function localMonth(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Kalender jadwal kerja per cabang. Kru resto dijadwalkan masuk setiap hari secara otomatis;
 * off, cuti, izin, dan sakit hanya lewat pengajuan yang disetujui. Tidak masuk tanpa pengajuan = alpa.
 */
export default function WorkScheduleModule() {
  const canEdit = EDITORS.includes(getSessionUser()?.role ?? '');
  const [month, setMonth] = useState(localMonth());
  const [outletId, setOutletId] = useState('');
  const [outlets, setOutlets] = useState<{ id: string; name: string; kind?: string }[] | null>(null);
  const [data, setData] = useState<MonthData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [openDate, setOpenDate] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ id: string; name: string; kind?: string }[]>('/outlets')
      .then((o) => {
        setOutlets(o);
        if (o.length) setOutletId((cur) => cur || o[0].id);
      })
      .catch((e) => setError((e as Error).message));
  }, []);

  const load = useCallback(async () => {
    if (!outletId) return;
    setLoading(true);
    try {
      setData(await apiFetch<MonthData>(`/attendance/admin/monthly?outletId=${outletId}&month=${month}`));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [outletId, month]);

  useEffect(() => {
    load();
  }, [load]);

  const people = (date: string) => {
    const out = new Map<Group, EmployeeMonth[]>();
    for (const e of data?.employees ?? []) {
      const g = groupOf(e.days[date]);
      if (g) out.set(g, [...(out.get(g) ?? []), e]);
    }
    return out;
  };

  // Sel kosong sebelum tanggal 1 agar kolom mulai hari Senin
  const lead = data ? (new Date(`${data.days[0]}T00:00:00Z`).getUTCDay() + 6) % 7 : 0;
  const isOffice = outlets?.find((o) => o.id === outletId)?.kind === 'KANTOR';

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} className="btn btn-ghost px-2" aria-label="Bulan sebelumnya">
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
          <p className="min-w-[9rem] text-center text-base font-semibold text-slate-900">{monthFmt.format(new Date(`${month}-01T00:00:00Z`))}</p>
          <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} className="btn btn-ghost px-2" aria-label="Bulan berikutnya">
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
          {outlets && outlets.length > 1 && (
            <>
              <label className="sr-only" htmlFor="sched-outlet">Cabang</label>
              <select id="sched-outlet" value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input w-auto">
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            </>
          )}
        </div>
        <button type="button" onClick={load} disabled={loading} className="btn btn-secondary">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden /> Muat ulang
        </button>
      </div>

      <p className="text-slate-600">
        {isOffice
          ? 'Cabang kantor memakai jadwal yang disusun manual.'
          : 'Semua kru dijadwalkan masuk setiap hari sampai akhir periode gaji. Off, cuti, izin, dan sakit hanya lewat pengajuan yang disetujui; tidak masuk tanpa pengajuan dihitung alpa.'}
      </p>

      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">
        {GROUPS.map(([g, label]) => (
          <span key={g} className="flex items-center gap-1.5">
            <span className={`inline-block h-3.5 w-3.5 rounded ${STYLE[g]}`} /> {label}
          </span>
        ))}
      </div>

      {error && <p role="alert" className="alert-error">{error}</p>}

      {!data ? (
        <p className="flex items-center justify-center gap-2 p-10 text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat jadwal…
        </p>
      ) : (
        <div className="grid grid-cols-7 gap-1.5">
          {DAY_NAMES.map((d) => (
            <p key={d} className="px-1 text-xs font-medium uppercase tracking-wide text-slate-500">{d}</p>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <span key={`lead-${i}`} />
          ))}
          {data.days.map((date) => {
            const groups = people(date);
            const isToday = date === data.today;
            return (
              <button
                key={date}
                type="button"
                onClick={() => setOpenDate(date)}
                className={`flex min-h-[6.5rem] flex-col gap-1 rounded-lg border bg-white p-1.5 text-left hover:border-slate-400 ${isToday ? 'border-slate-900' : 'border-slate-200'}`}
              >
                <span className={`text-xs font-semibold ${isToday ? 'text-slate-900' : 'text-slate-500'}`}>{Number(date.slice(8))}</span>
                <span className="flex flex-wrap gap-1">
                  {GROUPS.filter(([g]) => groups.has(g)).map(([g, label]) => (
                    <span key={g} title={label} className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${STYLE[g]}`}>
                      {groups.get(g)!.length}
                    </span>
                  ))}
                </span>
                {groups.has('MANGKIR') && (
                  <span className="mt-auto truncate text-[11px] text-rose-700">{groups.get('MANGKIR')!.map((e) => e.fullName.split(' ')[0]).join(', ')}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {openDate && data && (
        <DayDialog
          date={openDate}
          today={data.today}
          groups={people(openDate)}
          canAssign={canEdit && !isOffice && openDate >= data.today && (outlets?.length ?? 0) > 1}
          outlets={(outlets ?? []).filter((o) => o.id !== outletId)}
          onClose={() => setOpenDate(null)}
          onSaved={() => {
            setOpenDate(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function DayDialog({
  date,
  groups,
  canAssign,
  outlets,
  onClose,
  onSaved,
}: {
  date: string;
  today: string;
  groups: Map<Group, EmployeeMonth[]>;
  canAssign: boolean;
  outlets: { id: string; name: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Penugasan ke cabang lain hari itu; kosong = kembali ke cabang asal
  async function assign(employeeId: string, target: string) {
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/schedules', { method: 'PUT', body: JSON.stringify({ entries: [{ employeeId, date, working: true, outletId: target || null }] }) });
      onSaved();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <Dialog wide title={dayFmt.format(new Date(`${date}T00:00:00Z`))} onClose={() => !saving && onClose()}>
      <div className="space-y-4 text-sm">
        {groups.size === 0 && <p className="text-slate-600">Belum ada jadwal di tanggal ini.</p>}
        {GROUPS.filter(([g]) => groups.has(g)).map(([g, label]) => (
          <section key={g} className="space-y-1.5">
            <h3 className="flex items-center gap-2 font-medium text-slate-900">
              <span className={`inline-block h-3.5 w-3.5 rounded ${STYLE[g]}`} /> {label} · {groups.get(g)!.length}
            </h3>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {groups.get(g)!.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span>
                    <span className="font-medium text-slate-900">{e.fullName}</span>
                    <span className="text-slate-500"> · {e.days[date].awayOutlet ?? e.position?.title ?? ''}</span>
                  </span>
                  {canAssign && (g === 'MASUK' || g === 'AWAY') && (
                    <select
                      aria-label={`Cabang tugas ${e.fullName}`}
                      disabled={saving}
                      defaultValue=""
                      onChange={(ev) => assign(e.id, ev.target.value === 'HOME' ? '' : ev.target.value)}
                      className="input w-auto py-1 text-xs"
                    >
                      <option value="" disabled>{g === 'AWAY' ? 'Ubah penugasan…' : 'Tugaskan ke cabang lain…'}</option>
                      {g === 'AWAY' && <option value="HOME">Kembalikan ke cabang asal</option>}
                      {outlets.map((o) => (
                        <option key={o.id} value={o.id}>{o.name}</option>
                      ))}
                    </select>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p className="text-xs text-slate-500">Untuk off, cuti, izin, atau sakit, kru mengajukan lewat aplikasi HP atau tablet cabang.</p>
        {error && <p role="alert" className="alert-error">{error}</p>}
      </div>
    </Dialog>
  );
}
