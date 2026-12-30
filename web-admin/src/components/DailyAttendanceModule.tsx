'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Loader2, Pencil, Plus, RefreshCw } from 'lucide-react';
import { outletTint } from '@/components/OutletCard';
import { BAR, PageHead } from '@/components/ModulePage';
import { apiFetch } from '@/lib/api';
import ActivityPhotos, { WithActivityPhotos, activityPhotos, photoSrc, photoTime } from '@/components/ActivityPhotos';
import { REQUEST_TYPE_LABEL, type RequestType } from '@/lib/requests';
import Dialog from '@/components/Dialog';
import { PeekCard, usePeek } from '@/components/Peek';
import { flagLabel, flagsOf } from '@/lib/attendanceFlags';
import { MANUAL_REASONS, type ManualReason } from '@/lib/manualReasons';
import { runningMonth, type PayFilterProps } from '@/lib/payFilter';
import { getSessionUser } from '@/lib/auth';
import { EmployeeDayDialog } from '@/components/MonthlyAttendanceModule';

interface AttendanceRow extends WithActivityPhotos {
  employeeId: string;
  source?: 'MOBILE' | 'TABLET';
  isGuest?: boolean;
  flags?: string[];
  /** Dikirim backend bersama baris absen; dipakai untuk kru tamu yang bukan karyawan cabang ini */
  employee?: RowEmployee;
  clockInTime: string | null;
  clockOutTime: string | null;
  clockInDistanceM: number | null;
  clockOutDistanceM: number | null;
  status: string;
  lateMinutes: number;
  notes: string | null;
  scheduleId: string | null;
  outlet: { name: string; geofenceRadius: number; breakLimitMins: number };
  breaks: { id: string; startBreak: string; endBreak: string | null; isOverLimit: boolean }[];
  // Istirahat hari itu dengan denda (rumus gaji); null bila tidak istirahat
  breakDay: { breaks: { start: string; end: string | null; minutes: number }[]; lateMinutes: number; charged: number; penalty: number } | null;
}

const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;

interface ScheduleRow {
  employeeId: string;
  // Cabang penugasan hari itu; null = cabang asal
  outletId: string | null;
  startTime: string;
  endTime: string;
}

interface OutletOption {
  id: string;
  name: string;
  kind?: string;
  payrollCutoffDay?: number;
}

// AWAY = kru cabang ini yang hari itu dijadwalkan bertugas di cabang lain
// UNFILLED = tanggal sebelum hitung otomatis yang belum diisi manual
type Status = 'LATE' | 'ABSENT' | 'NOT_YET' | 'PRESENT' | 'LEAVE' | 'AWAY' | 'OFF' | 'UNFILLED';
interface ManualEntry {
  employeeId: string;
  kind: 'HADIR' | 'TELAT' | 'ALPA' | 'OFF';
  lateMinutes: number;
  clockIn: string | null;
  clockOut: string | null;
  reason: ManualReason | null;
  breakDay: AttendanceRow['breakDay'];
  breakLimitMins: number;
}

/** Kru di tabel: dari daftar karyawan cabang (punya akun) atau kru tamu dari baris absen (tanpa akun). */
interface RowEmployee {
  id: string;
  nik: string;
  fullName: string;
  officeWorkStart: string | null;
  officeWorkEnd: string | null;
  user?: { role: string; isActive: boolean };
  outlet: { id: string; name: string };
  position: { title: string } | null;
  // Hanya dari daftar karyawan: libur yang disetujui, dan hari kerja staf kantor pada tanggal itu
  leave?: RequestType | null;
  officeWorkday?: boolean;
}

interface Row {
  employee: RowEmployee;
  schedule: ScheduleRow | undefined;
  attendance: AttendanceRow | undefined;
  leave: RequestType | null | undefined;
  status: Status;
  awayOutletName?: string;
  manual?: ManualEntry;
}

const STATUS_ORDER: Status[] = ['ABSENT', 'LATE', 'NOT_YET', 'UNFILLED', 'PRESENT', 'LEAVE', 'AWAY', 'OFF'];
// Warna status, sama dengan kalender slip gaji
const TONE: Record<Status, string> = {
  ABSENT: 'bg-rose-700 text-white',
  LATE: 'bg-yellow-300 text-ink',
  NOT_YET: 'bg-slate-200 text-ink',
  PRESENT: 'bg-emerald-200 text-emerald-950',
  LEAVE: 'bg-blue-800 text-white',
  AWAY: 'bg-slate-700 text-white',
  OFF: 'bg-violet-800 text-white',
  UNFILLED: 'border border-dashed border-slate-400 bg-white text-slate-600',
};
const REST = 'bg-slate-100 text-slate-600';
const BREAK = 'bg-orange-300 text-ink';

/** Hari yang diisi manual: jam, telat, dan istirahatnya dari isian, foto dari absen bila ada. */
function manualAttendance(m: ManualEntry, a: AttendanceRow | undefined, date: string, outletName: string): AttendanceRow {
  const at = (t: string | null, after?: string | null) =>
    t ? new Date(Date.parse(`${date}T${t}:00+07:00`) + (after && t <= after ? 86_400_000 : 0)).toISOString() : null;
  return {
    ...(a ?? { employeeId: m.employeeId, notes: null, scheduleId: null, breaks: [], outlet: { name: outletName, geofenceRadius: 0, breakLimitMins: m.breakLimitMins } }),
    status: m.kind,
    flags: [],
    clockInDistanceM: null,
    clockOutDistanceM: null,
    clockInTime: at(m.clockIn),
    clockOutTime: at(m.clockOut, m.clockIn),
    lateMinutes: m.lateMinutes,
    breakDay: m.breakDay,
  };
}

function localYmd(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const timeFmt = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });
const hhmm = (iso: string | null) => (iso ? timeFmt.format(new Date(iso)) : '');

/** Jadwal tampilan: staf kantor tanpa jam pribadi tetap terjadwal pada hari kerja. */
const scheduleText = (s: ScheduleRow) => (s.startTime ? `${s.startTime}–${s.endTime}` : 'Hari kerja');

const sourceLabel = (a: AttendanceRow) => (a.source === 'TABLET' ? 'Tablet' : 'HP');

function statusLabel(r: Row) {
  switch (r.status) {
    case 'LATE':
      return `Terlambat ${r.manual ? r.manual.lateMinutes : r.attendance!.lateMinutes} mnt`;
    case 'ABSENT':
      return 'Tidak hadir';
    case 'NOT_YET':
      return 'Belum absen';
    case 'PRESENT':
      return 'Hadir';
    case 'LEAVE':
      return REQUEST_TYPE_LABEL[r.leave!];
    case 'AWAY':
      return `Bertugas di ${r.awayOutletName ?? 'cabang lain'}`;
    case 'OFF':
      return r.manual ? 'Off' : 'Libur';
    case 'UNFILLED':
      return 'Belum diisi';
  }
}

/**
 * Presensi satu hari per cabang, dari data asli: jadwal kerja, absen masuk/pulang,
 * istirahat, dan cuti/izin/sakit yang sudah disetujui.
 */
export default function DailyAttendanceModule({ filter, onFilter }: PayFilterProps) {
  const today = localYmd();
  // Dashboard mengirim tanggal yang diklik di grafik tren lewat sessionStorage (sekali pakai)
  const [date, setDate] = useState(() => {
    if (typeof window === 'undefined') return today;
    const picked = sessionStorage.getItem('hris.dailyDate');
    return picked && /^\d{4}-\d{2}-\d{2}$/.test(picked) ? picked : today;
  });
  const outletId = filter.outletId;
  const setOutletId = (id: string) => onFilter({ outletId: id });
  useEffect(() => {
    // Datang dari grafik dasbor: pakai outlet yang dibuka di sana (tidak ada = semua)
    if (sessionStorage.getItem('hris.dailyDate')) setOutletId(sessionStorage.getItem('hris.dailyOutlet') ?? '');
    sessionStorage.removeItem('hris.dailyDate');
    sessionStorage.removeItem('hris.dailyOutlet');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const peekApi = usePeek({ width: 430, min: 380, below: true });
  const [viewing, setViewing] = useState<Row | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const role = getSessionUser()?.role;
  const isHr = role === 'SUPER_ADMIN' || role === 'HR_ADMIN';
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [data, setData] = useState<{
    employees: RowEmployee[];
    attendance: AttendanceRow[];
    schedules: ScheduleRow[];
    manual: { autoStart: string | null; entries: ManualEntry[] };
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch<OutletOption[]>('/outlets').then(setOutlets).catch(() => setOutlets([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const outletQ = outletId ? `&outletId=${outletId}` : '';
      const [employees, attendance, schedules, manual] = await Promise.all([
        apiFetch<RowEmployee[]>(`/attendance/admin/roster?date=${date}${outletQ}`),
        apiFetch<AttendanceRow[]>(`/attendance/admin/daily-report?date=${date}${outletQ}`),
        apiFetch<ScheduleRow[]>(`/schedules?from=${date}&to=${date}${outletQ}`),
        apiFetch<{ autoStart: string | null; entries: ManualEntry[] }>(`/attendance-manual/day?date=${date}${outletQ}`).catch(() => ({ autoStart: null, entries: [] })),
      ]);
      setData({ employees, attendance, schedules, manual });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [date, outletId]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo<Row[] | null>(() => {
    if (!data) return null;
    const attendanceOf = new Map(data.attendance.map((a) => [a.employeeId, a]));
    const scheduleOf = new Map(data.schedules.map((s) => [s.employeeId, s]));
    const outletNameOf = new Map(outlets.map((o) => [o.id, o.name]));
    // Sebelum tanggal mulai hitung otomatis: status hanya dari isian manual HR
    const beforeAuto = !!data.manual.autoStart && date < data.manual.autoStart;
    const manualOf = new Map(data.manual.entries.map((m) => [m.employeeId, m]));
    // Kru tamu: absen tercatat di cabang ini, tetapi karyawannya terdaftar di cabang lain
    const known = new Set(data.employees.map((e) => e.id));
    const guests: RowEmployee[] = data.attendance
      .filter((a) => a.employee && !known.has(a.employeeId))
      .map((a) => a.employee!);
    return [...data.employees, ...guests]
      // Karyawan nonaktif tetap tampil bila hari itu tercatat absen
      .filter((e) => attendanceOf.has(e.id) || e.user?.isActive)
      .map((employee) => {
        const manual = manualOf.get(employee.id);
        const attendance = manual ? manualAttendance(manual, attendanceOf.get(employee.id), date, employee.outlet.name) : attendanceOf.get(employee.id);
        const schedule =
          scheduleOf.get(employee.id) ??
          (employee.officeWorkday
            ? { employeeId: employee.id, outletId: null, startTime: employee.officeWorkStart ?? '', endTime: employee.officeWorkEnd ?? '' }
            : undefined);
        const { leave } = employee;
        const clockedIn = !!attendance?.clockInTime;
        // Dilihat per cabang: kru yang hari itu ditugaskan ke cabang lain absen di sana, bukan di sini
        const away = !!outletId && !!schedule?.outletId && schedule.outletId !== outletId;
        const manualStatus: Status | null = !manual
          ? beforeAuto
            ? 'UNFILLED'
            : null
          : ({ HADIR: 'PRESENT', TELAT: 'LATE', ALPA: 'ABSENT', OFF: 'OFF' } as const)[manual.kind];
        const status: Status = manualStatus ?? (clockedIn
          ? attendance!.status === 'LATE'
            ? 'LATE'
            : 'PRESENT'
          : leave
            ? 'LEAVE'
            : away
              ? 'AWAY'
              : schedule
              ? date < today
                ? 'ABSENT'
                : 'NOT_YET'
              : 'OFF');
        return {
          manual,
          employee,
          schedule,
          attendance,
          leave,
          status,
          awayOutletName: away ? outletNameOf.get(schedule!.outletId!) : undefined,
        };
      })
      .sort(
        (a, b) =>
          STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
          a.employee.fullName.localeCompare(b.employee.fullName),
      );
  }, [data, date, today, outletId, outlets]);

  const count = (...s: Status[]) => rows?.filter((r) => s.includes(r.status)).length ?? 0;
  // Yang wajib hadir: dijadwalkan dan tidak cuti
  // Kru yang ditugaskan ke cabang lain hari itu tidak wajib hadir di cabang ini
  const autoStart = data?.manual.autoStart ?? null;
  const beforeAuto = !!autoStart && date < autoStart;
  const expected =
    rows?.filter((r) => (r.manual || beforeAuto ? r.manual && r.manual.kind !== 'OFF' : r.schedule && r.status !== 'LEAVE' && r.status !== 'AWAY')) ?? [];
  const attended = expected.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length;
  const unscheduledIn = rows?.filter((r) => !r.manual && !r.schedule && !r.attendance?.scheduleId && (r.status === 'PRESENT' || r.status === 'LATE')).length ?? 0;

  function exportCsv() {
    if (!rows) return;
    const header = ['Tanggal', 'Nama', 'NIK', 'Cabang', 'Jadwal', 'Masuk', 'Pulang', 'Terlambat (mnt)', 'Mulai istirahat', 'Selesai istirahat', 'Durasi istirahat (mnt)', 'Denda istirahat', 'Status', 'Sumber', 'Penanda'];
    const lines = rows.map((r) => [
      date,
      r.employee.fullName,
      r.employee.nik,
      r.employee.outlet.name,
      r.schedule ? scheduleText(r.schedule) : 'Libur',
      hhmm(r.attendance?.clockInTime ?? null),
      hhmm(r.attendance?.clockOutTime ?? null),
      r.attendance?.lateMinutes ?? '',
      r.attendance?.breakDay?.breaks.map((b) => b.start).join(' / ') ?? '',
      r.attendance?.breakDay?.breaks.map((b) => b.end ?? 'sedang').join(' / ') ?? '',
      r.attendance?.breakDay ? r.attendance.breakDay.breaks.reduce((n, b) => n + b.minutes, 0) : '',
      r.attendance?.breakDay?.penalty ?? '',
      statusLabel(r),
      r.attendance ? sourceLabel(r.attendance) : '',
      r.attendance ? flagsOf(r.attendance.flags, r.attendance.isGuest).map(flagLabel).join('; ') : '',
    ]);
    const csv = [header, ...lines]
      .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `presensi-${date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const timeline = rows && buildTimeline(rows, date, (now - Date.parse(`${date}T00:00:00+07:00`)) / 60_000);
  const penalty = rows?.reduce((n, r) => n + (r.attendance?.breakDay?.penalty ?? 0), 0) ?? 0;
  const onBreak = rows?.filter((r) => r.attendance?.breakDay?.breaks.some((b) => !b.end)).length ?? 0;
  const stats: [string, string][] = [
    ['Hadir', `${attended} dari ${expected.length}`],
    ['Telat', String(count('LATE'))],
    [date < today ? 'Tidak hadir' : 'Belum absen', String(count('ABSENT', 'NOT_YET'))],
    ...(date === today ? [['Sedang istirahat', String(onBreak)] as [string, string]] : []),
    ['Off, cuti, izin, sakit', String(count('LEAVE', 'OFF'))],
    ['Denda istirahat', penalty ? rupiah(penalty) : '-'],
  ];
  const saved = (text: string) => {
    setEditing(null);
    setNotice(text);
    load();
  };
  const step = (n: number) => {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    setDate(d.toISOString().slice(0, 10));
  };
  const peekRow = peekApi.peek && rows?.find((r) => r.employee.id === peekApi.peek!.id);

  const current = outlets.find((o) => o.id === outletId) ?? (outlets.length === 1 ? outlets[0] : undefined);

  return (
    <div className="-m-4 text-sm sm:-m-6 lg:flex lg:h-[calc(100%+3rem)] lg:flex-col">
      <div className={BAR}>
        <div className="flex w-full gap-1 sm:w-auto">
          <button type="button" onClick={() => step(-1)} className="btn btn-secondary px-2.5" aria-label="Hari sebelumnya">
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
          <input aria-label="Tanggal" type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className="input flex-1 font-medium sm:w-auto" />
          <button type="button" onClick={() => step(1)} disabled={date >= today} className="btn btn-secondary px-2.5" aria-label="Hari berikutnya">
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
        {outlets.length > 1 && (
          <select aria-label="Outlet" value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input font-medium sm:w-auto sm:min-w-[20rem]">
            <option value="">Semua outlet</option>
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        )}
        <div className="flex gap-2 sm:ml-auto">
          <button type="button" onClick={load} disabled={loading} className="btn btn-secondary">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden /> Muat ulang
          </button>
          <button type="button" onClick={exportCsv} disabled={!rows?.length} className="btn btn-secondary">
            <Download className="h-4 w-4" aria-hidden /> Unduh CSV
          </button>
        </div>
      </div>

      <article aria-label="Presensi harian" onScroll={peekApi.close} className="min-w-0 bg-canvas lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        <PageHead
          tint={current && outletTint(current.name)}
          title={longDate.format(new Date(`${date}T00:00:00Z`))}
          subtitle={<>
            {current?.name ?? 'Semua outlet'}
            {date === today && `, sekarang ${hhmm(new Date(now).toISOString())}`}
          </>}
          total={[stats[0][0], rows ? stats[0][1] : '…']}
          figures={stats.slice(1).map(([label, value]) => [label, rows ? value : '…'])}
        />
        {beforeAuto && autoStart && (
          <p className="border-t-2 border-ink bg-yellow-300 px-4 py-2 text-ink sm:px-8">
            Tanggal ini sebelum absen dihitung otomatis (mulai {longDate.format(new Date(`${autoStart}T00:00:00Z`))}). Statusnya dari isian manual di tab Kehadiran.
          </p>
        )}
        {!beforeAuto && unscheduledIn > 0 && (
          <p className="px-4 pt-3 text-xs text-slate-600 sm:px-8">
            {unscheduledIn} karyawan absen di luar jadwal, tidak dihitung dalam angka hadir.
          </p>
        )}

        {notice && <p role="status" className="px-4 pt-3 font-medium text-emerald-800 sm:px-8">{notice}</p>}

        {error ? (
          <p role="alert" className="alert-error m-4 sm:mx-8">Gagal memuat presensi: {error}</p>
        ) : !rows || !timeline ? (
          <p className="flex items-center justify-center gap-2 p-10 text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat presensi…
          </p>
        ) : rows.length === 0 ? (
          <p className="p-10 text-center text-slate-600">Belum ada karyawan aktif di outlet ini.</p>
        ) : (
          <>
            <div aria-hidden className={`${ROW} sticky top-0 z-20 hidden border-b-2 border-ink bg-canvas text-xs text-slate-600 sm:grid`}>
              <span className="py-2.5">Karyawan</span>
              <span className="relative">
                {timeline.ticks.map((t) => (
                  <span key={t} className="absolute bottom-2.5 -translate-x-1/2 tabular-nums" style={{ left: `${timeline.x(t)}%` }}>{clock(t)}</span>
                ))}
              </span>
              <span className="py-2.5 text-right">Denda</span>
            </div>
            <ul>
              {rows.map((r, i) => {
                const active = peekApi.peek?.id === r.employee.id;
                const flags = flagsOf(r.attendance?.flags, r.attendance?.isGuest);
                const fine = r.attendance?.breakDay?.penalty ?? 0;
                return (
                  <li
                    key={r.employee.id}
                    onClick={() => {
                      peekApi.close();
                      setViewing(r);
                    }}
                    className={`${ROW} cursor-pointer items-center border-b border-slate-200 py-2 ${active ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
                  >
                    <div className="min-w-0">
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onPointerEnter={(e) => peekApi.enter(e, r.employee.id)}
                        onPointerLeave={peekApi.leave}
                        className="group block max-w-full text-left"
                      >
                        <span className={`block truncate font-semibold leading-6 text-slate-900 underline underline-offset-4 group-hover:decoration-slate-900 ${active ? 'decoration-slate-900' : 'decoration-slate-300'}`}>{r.employee.fullName}</span>
                        <span className="sr-only">, {statusLabel(r)}</span>
                      </button>
                      <p className="truncate text-xs text-slate-600">
                        {[r.employee.position?.title, !outletId && outlets.length > 1 && r.employee.outlet.name].filter(Boolean).join(', ')}
                      </p>
                      {flags.length > 0 && <p className="truncate text-xs font-medium text-amber-800">{flags.map(flagLabel).join(', ')}</p>}
                    </div>
                    <TimeBar segs={timeline.rows[i]} x={timeline.x} now={timeline.now} />
                    <span className={`text-right font-semibold tabular-nums ${fine ? 'text-rose-700' : 'hidden text-slate-500 sm:block'}`}>
                      {fine ? <><span className="font-normal sm:hidden">Denda istirahat </span>{rupiah(fine)}</> : '-'}
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap gap-x-5 gap-y-2 px-4 py-4 text-xs text-slate-700 sm:px-8">
              {(
                [
                  [TONE.PRESENT, 'Bekerja'],
                  [TONE.LATE, 'Telat masuk'],
                  [BREAK, 'Istirahat'],
                  [TONE.ABSENT, 'Istirahat lewat batas, belum absen, atau tidak hadir'],
                  [TONE.OFF, 'Off'],
                  [TONE.LEAVE, 'Cuti, izin, sakit'],
                  [TONE.AWAY, 'Bertugas di outlet lain'],
                ] as const
              ).map(([tone, label]) => (
                <span key={label} className="flex items-center gap-1.5">
                  <span className={`h-3 w-3 rounded-sm ${tone}`} aria-hidden /> {label}
                </span>
              ))}
            </div>
          </>
        )}
      </article>

      {peekRow && (
        <PeekCard api={peekApi}>
          <DayDetail r={peekRow} beforeAuto={beforeAuto} />
        </PeekCard>
      )}
      {viewing && (
        <Dialog title={longDate.format(new Date(`${date}T00:00:00Z`))} onClose={() => setViewing(null)}>
          <div className="-mx-5 border-t border-slate-200">
            <DayDetail r={viewing} beforeAuto={beforeAuto} zoomable />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setViewing(null)} className="btn btn-secondary px-4">Tutup</button>
            {isHr && (
              <button type="button" onClick={() => { setNotice(null); setEditing(viewing); setViewing(null); }} className="btn btn-primary px-4">
                <Pencil className="h-4 w-4" aria-hidden /> Ubah presensi dan istirahat
              </button>
            )}
          </div>
        </Dialog>
      )}
      {editing && date === today && <TodayDialog r={editing} date={date} onClose={() => setEditing(null)} onSaved={saved} />}
      {editing && date < today && (
        <EmployeeDayDialog
          outletId={editing.employee.outlet.id}
          month={runningMonth(date, outlets.find((o) => o.id === editing.employee.outlet.id)?.payrollCutoffDay ?? 31)}
          employee={editing.employee}
          date={date}
          onClose={() => setEditing(null)}
          onChanged={saved}
        />
      )}
    </div>
  );
}

/** Ubah absen hari ini yang masih berjalan: jam masuk, tiap istirahat, dan pulang. Khusus HR. */
function TodayDialog({ r, date, onClose, onSaved }: { r: Row; date: string; onClose: () => void; onSaved: (notice: string) => void }) {
  const a = r.attendance;
  const input = (iso: string | null | undefined) => (iso ? wibTime.format(new Date(iso)) : '');
  const [clockIn, setClockIn] = useState(input(a?.clockInTime));
  const [clockOut, setClockOut] = useState(input(a?.clockOutTime));
  const [breaks, setBreaks] = useState(() =>
    [...(a?.breaks ?? [])].sort((x, y) => x.startBreak.localeCompare(y.startBreak)).map((b) => ({ id: b.id as string | undefined, start: input(b.startBreak), end: input(b.endBreak), ended: !!b.endBreak })),
  );
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch = (i: number, p: { start?: string; end?: string }) => setBreaks((list) => list.map((b, n) => (n === i ? { ...b, ...p } : b)));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body = { employeeId: r.employee.id, date, clockIn, clockOut: clockOut || null, breaks: breaks.map((b) => ({ id: b.id, start: b.start, end: b.end || null })), reason };
      await apiFetch('/attendance-manual/today', { method: 'PUT', body: JSON.stringify(body) });
      onSaved(`Presensi ${r.employee.fullName} tersimpan.`);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }
  const time = (label: string, value: string, onChange: (v: string) => void, required: boolean) => (
    <label className="block">
      <span className="text-slate-700">{label}</span>
      <input type="time" required={required} value={value} onChange={(e) => onChange(e.target.value)} className="input mt-1 font-semibold tabular-nums" />
    </label>
  );
  return (
    <Dialog title={`Ubah presensi ${r.employee.fullName}`} onClose={() => !saving && onClose()}>
      <form onSubmit={save} className="space-y-4 text-sm">
        <div className="grid grid-cols-2 items-end gap-3">
          {time('Masuk', clockIn, setClockIn, true)}
          {time(a?.clockOutTime ? 'Pulang' : 'Pulang (kosong bila belum)', clockOut, setClockOut, !!a?.clockOutTime)}
        </div>
        {breaks.map((b, i) => (
          <div key={b.id ?? `baru-${i}`} className="grid grid-cols-2 items-end gap-3">
            {time(`Mulai istirahat${breaks.length > 1 ? ` ${i + 1}` : ''}`, b.start, (start) => patch(i, { start }), true)}
            {time(b.ended ? 'Selesai istirahat' : 'Selesai (kosong bila masih)', b.end, (end) => patch(i, { end }), b.ended)}
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setBreaks([...breaks, { id: undefined, start: '', end: '', ended: false }])} className="btn btn-secondary">
            <Plus className="h-4 w-4" aria-hidden /> Tambah istirahat
          </button>
          {breaks.length > 0 && !breaks[breaks.length - 1].id && (
            <button type="button" onClick={() => setBreaks(breaks.slice(0, -1))} className="btn btn-ghost">Batal tambah</button>
          )}
        </div>
        <label className="block">
          <span className="text-slate-700">Alasan</span>
          <textarea required minLength={3} maxLength={300} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Misalnya: lupa menekan istirahat, dicek kepala cabang" className="input mt-1" />
        </label>
        <p className="text-xs text-slate-600">Karyawan tetap bisa absen istirahat dan pulang seperti biasa. Telat dan denda istirahat dihitung ulang dari jam baru.</p>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={saving} onClick={onClose} className="btn btn-secondary px-4">Batal</button>
          <button type="submit" disabled={saving} className="btn btn-primary px-4">
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Simpan
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// Isian jam selalu waktu cabang, apa pun zona waktu komputer
const wibTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' });
const longDate = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const ROW = 'grid grid-cols-1 gap-x-4 gap-y-1.5 px-4 sm:grid-cols-[13rem_1fr_6rem] sm:px-8';

/** Menit sejak 00.00 tanggal itu; lewat tengah malam menjadi lebih dari 1440. */
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const clock = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}.${String(Math.round(min) % 60).padStart(2, '0')}`;
const duration = (min: number) => (min < 60 ? `${Math.round(min)} mnt` : `${Math.floor(min / 60)} jam${Math.round(min) % 60 ? ` ${Math.round(min) % 60} mnt` : ''}`);

interface Seg {
  from: number;
  to: number;
  tone: string;
  text: string;
}

/** Potongan garis waktu tiap karyawan dan sumbu jam bersama. `nowMin` = menit sekarang dihitung dari tanggal itu. */
function buildTimeline(rows: Row[], date: string, nowMin: number) {
  const midnight = Date.parse(`${date}T00:00:00+07:00`);
  const at = (iso: string) => (Date.parse(iso) - midnight) / 60_000;
  const spanOf = (r: Row): [number, number] | null => {
    if (!r.schedule?.startTime || !r.schedule.endTime) return null;
    const from = minutesOf(r.schedule.startTime);
    const to = minutesOf(r.schedule.endTime);
    return [from, to <= from ? to + 1440 : to];
  };
  const spans = rows.map(spanOf).filter((s): s is [number, number] => !!s);
  const usual: [number, number] = spans.length ? [Math.min(...spans.map((s) => s[0])), Math.max(...spans.map((s) => s[1]))] : [540, 1320];

  const segments = (r: Row): Seg[] => {
    const [from, to] = spanOf(r) ?? usual;
    const a = r.attendance;
    // Status seharian tanpa jam absen: satu batang penuh
    if (!a?.clockInTime || !(r.status === 'PRESENT' || r.status === 'LATE')) {
      if (r.status !== 'NOT_YET') return [{ from, to, tone: TONE[r.status], text: statusLabel(r) }];
      if (nowMin <= from) return [{ from, to, tone: REST, text: `Mulai ${clock(from)}` }];
      const until = Math.min(nowMin, to);
      return [
        { from, to: until, tone: TONE.ABSENT, text: `Belum absen, lewat ${duration(nowMin - from)}` },
        { from: until, to, tone: REST, text: '' },
      ];
    }
    const start = at(a.clockInTime);
    const out: Seg[] = [];
    if (a.lateMinutes > 0) out.push({ from: start - a.lateMinutes, to: start, tone: TONE.LATE, text: `Telat ${a.lateMinutes} mnt` });
    let cur = start;
    let first = true;
    const work = (until: number) => {
      if (until > cur) out.push({ from: cur, to: until, tone: TONE.PRESENT, text: first ? `Masuk ${clock(start)}` : '' });
      first = false;
    };
    for (const b of a.breakDay?.breaks ?? []) {
      let s = minutesOf(b.start);
      if (s < start) s += 1440;
      const end = s + b.minutes;
      const limit = Math.min(end, s + a.outlet.breakLimitMins);
      work(s);
      out.push({ from: s, to: limit, tone: BREAK, text: `${b.end ? 'Istirahat' : 'Sedang istirahat'} ${b.minutes} mnt` });
      if (end > limit) out.push({ from: limit, to: end, tone: TONE.ABSENT, text: `+${Math.round(end - limit)}` });
      cur = Math.max(cur, end);
    }
    if (a.clockOutTime) {
      work(at(a.clockOutTime));
      return out;
    }
    // Belum absen pulang: bekerja sampai sekarang bila shift masih berjalan, selebihnya tidak diketahui
    const live = nowMin < Math.max(to, cur) + 120;
    if (live) {
      work(nowMin);
      cur = Math.max(cur, nowMin);
    } else if (cur === start) {
      work(Math.min(start + 30, to));
      cur = Math.min(start + 30, to);
    }
    if (to > cur) out.push({ from: cur, to, tone: REST, text: live ? '' : 'Tidak absen pulang' });
    return out;
  };

  const all = rows.map(segments);
  const flat = all.flat();
  const lo = Math.floor(Math.min(usual[0], ...flat.map((s) => s.from)) / 60) * 60;
  const hi = Math.ceil(Math.max(usual[1], ...flat.map((s) => s.to)) / 60) * 60;
  const every = hi - lo > 600 ? 120 : 60;
  const ticks: number[] = [];
  for (let t = lo; t <= hi; t += every) ticks.push(t);
  const x = (m: number) => ((m - lo) / (hi - lo)) * 100;
  return { rows: all, x, ticks, now: nowMin >= lo && nowMin <= hi ? nowMin : null };
}

/** Batang jam satu karyawan; tulisan hanya tampil bila muat di potongannya. */
function TimeBar({ segs, x, now }: { segs: Seg[]; x: (m: number) => number; now: number | null }) {
  const [width, setWidth] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const seen = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    seen.observe(ref.current);
    return () => seen.disconnect();
  }, []);
  return (
    <div ref={ref} className="relative h-7">
      {segs.map((s, i) => {
        const w = x(s.to) - x(s.from);
        return (
          <span key={i} title={s.text || undefined} className={`absolute inset-y-0 flex items-center overflow-hidden whitespace-nowrap px-1.5 text-xs font-semibold tabular-nums ${s.tone}`} style={{ left: `${x(s.from)}%`, width: `${w}%`, minWidth: 3, paddingInline: w * width < 1200 ? 0 : undefined }}>
            {(w * width) / 100 >= s.text.length * 6.6 + 12 ? s.text : ''}
          </span>
        );
      })}
      {now !== null && <span aria-hidden className="absolute -inset-y-2 z-10 w-0.5 bg-ink" style={{ left: `${x(now)}%` }} />}
    </div>
  );
}

// Tetap dapat uang makan walau telat (docs/payroll-rules.md)
const MEAL_ALWAYS = ['AREA_MANAGER', 'ASST_SPV_PRODUCTION', 'ASST_SPV_SERVICE'];

/** Rincian satu karyawan satu hari: dipakai kartu sorot dan dialog. */
function DayDetail({ r, beforeAuto, zoomable = false }: { r: Row; beforeAuto: boolean; zoomable?: boolean }) {
  const a = r.attendance;
  const brk = a?.breakDay;
  const fine = brk?.penalty ?? 0;
  const photos = a ? activityPhotos(a) : [];
  const far = (d: number | null | undefined) => (d == null || !a ? '' : `, ${Math.round(d)} m dari outlet${d > a.outlet.geofenceRadius ? ' (di luar batas)' : ''}`);
  const lostMeal = r.status === 'LATE' && !!r.employee.user && !MEAL_ALWAYS.includes(r.employee.user.role) && !r.employee.officeWorkStart;
  const lines: [string, string][] = [
    ['Jadwal', r.schedule ? scheduleText(r.schedule).replace(/:/g, '.').replace('–', ' sampai ') : 'Tidak dijadwalkan'],
    ...(a?.clockInTime ? [['Masuk', `${hhmm(a.clockInTime)}${far(a.clockInDistanceM)}`] as [string, string]] : []),
    ...(brk?.breaks.map((b): [string, string] => ['Istirahat', `${b.start.replace(':', '.')} sampai ${b.end?.replace(':', '.') ?? 'sekarang'}, ${b.minutes} dari ${a!.outlet.breakLimitMins} mnt`]) ?? []),
    ...(a?.clockOutTime ? [['Pulang', `${hhmm(a.clockOutTime)}${far(a.clockOutDistanceM)}`] as [string, string]] : []),
    ...(brk && brk.lateMinutes > 0
      ? [['Lewat batas istirahat', brk.penalty > 0 ? `${brk.lateMinutes} mnt, ${brk.charged} mnt didenda` : `${brk.lateMinutes} mnt, masuk toleransi`] as [string, string]]
      : []),
    ...(lostMeal ? [['Akibat ke gaji', 'Tanpa uang makan'] as [string, string]] : []),
    ...(r.manual ? [['Diisi manual', r.manual.reason ? MANUAL_REASONS[r.manual.reason][0] : 'Tanpa alasan tercatat'] as [string, string]] : a ? [['Absen lewat', sourceLabel(a)] as [string, string]] : []),
  ];
  const notes = [
    ...(a ? flagsOf(a.flags, a.isGuest).map(flagLabel) : []),
    ...(!beforeAuto && !r.manual && a?.clockInTime && !r.schedule && !a.scheduleId ? ['Di luar jadwal'] : []),
    ...(a?.notes?.includes('Koreksi presensi') ? ['Hasil koreksi'] : []),
  ];
  if (notes.length) lines.push(['Catatan', notes.join(', ')]);
  return (
    <>
      <div className="flex bg-ink text-white">
        <div className="min-w-0 flex-1 px-4 py-3">
          <p className="text-lg font-bold leading-6">{r.employee.fullName}</p>
          <p className="text-slate-200">{r.employee.position?.title}, {r.employee.outlet.name}</p>
        </div>
        <div className={`flex w-40 shrink-0 flex-col justify-end px-4 py-3 ${TONE[r.status]}`}>
          <p className={fine ? 'text-xs' : 'font-bold leading-5'}>{statusLabel(r)}</p>
          {fine > 0 && <p className="whitespace-nowrap font-bold">Denda {rupiah(fine)}</p>}
        </div>
      </div>
      {photos.length > 0 && (
        <div className="px-4 pt-3">
          {zoomable ? (
            <ActivityPhotos row={a!} name={r.employee.fullName} size="lg" />
          ) : (
            <ul className="grid grid-cols-4 gap-2">
              {photos.slice(0, 4).map((p, i) => (
                <li key={i}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoSrc(p.url)} alt="" className="h-24 w-full rounded bg-slate-200 object-cover" />
                  <p className="mt-1 text-xs leading-4 text-slate-600">{p.label}</p>
                  <p className="font-bold tabular-nums text-slate-900">{photoTime(p.at)}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <dl className="px-4 py-2">
        {lines.map(([k, v], i) => (
          <div key={i} className="flex justify-between gap-4 border-b border-slate-200 py-1.5 last:border-0">
            <dt className="shrink-0 text-slate-600">{k}</dt>
            <dd className="text-right font-medium text-slate-900">{v}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
