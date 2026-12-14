'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Loader2, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import ActivityPhotos, { WithActivityPhotos } from '@/components/ActivityPhotos';
import { AdminRequest, REQUEST_TYPE_LABEL, RequestType } from '@/lib/requests';
import type { EmployeeRecord } from '@/components/EmployeeDialog';
import { flagClass, flagLabel, flagsOf } from '@/lib/attendanceFlags';

interface AttendanceRow extends WithActivityPhotos {
  employeeId: string;
  source?: 'MOBILE' | 'TABLET';
  isGuest?: boolean;
  flags?: string[];
  /** Dikirim backend bersama baris absen; dipakai untuk kru tamu yang bukan karyawan cabang ini */
  employee?: Pick<EmployeeRecord, 'id' | 'nik' | 'fullName' | 'user' | 'outlet' | 'position'>;
  clockInTime: string | null;
  clockOutTime: string | null;
  clockInDistanceM: number | null;
  clockOutDistanceM: number | null;
  status: string;
  lateMinutes: number;
  notes: string | null;
  scheduleId: string | null;
  outlet: { name: string; geofenceRadius: number; breakLimitMins: number };
  breaks: { startBreak: string; endBreak: string | null; isOverLimit: boolean }[];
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
}

// AWAY = kru cabang ini yang hari itu dijadwalkan bertugas di cabang lain
// UNFILLED = tanggal sebelum hitung otomatis yang belum diisi manual
type Status = 'LATE' | 'ABSENT' | 'NOT_YET' | 'PRESENT' | 'LEAVE' | 'AWAY' | 'OFF' | 'UNFILLED';
interface ManualEntry {
  employeeId: string;
  kind: 'HADIR' | 'TELAT' | 'ALPA' | 'OFF';
  lateMinutes: number;
}

/** Kru di tabel: dari daftar karyawan cabang (punya akun) atau kru tamu dari baris absen (tanpa akun). */
type RowEmployee = Pick<EmployeeRecord, 'id' | 'nik' | 'fullName' | 'position' | 'outlet'> &
  Partial<Pick<EmployeeRecord, 'officeWorkStart' | 'officeWorkEnd'>> & { user?: EmployeeRecord['user'] };

interface Row {
  employee: RowEmployee;
  schedule: ScheduleRow | undefined;
  attendance: AttendanceRow | undefined;
  leave: AdminRequest | undefined;
  status: Status;
  awayOutletName?: string;
  manual?: ManualEntry;
}

// Cuti, izin dan sakit yang disetujui menutup kewajiban hadir hari itu
const ABSENCE_TYPES: RequestType[] = ['CUTI_TAHUNAN', 'CUTI_KHUSUS', 'IZIN', 'SAKIT'];
const STATUS_ORDER: Status[] = ['ABSENT', 'LATE', 'NOT_YET', 'UNFILLED', 'PRESENT', 'LEAVE', 'AWAY', 'OFF'];
const STATUS_STYLE: Record<Status, string> = {
  ABSENT: 'bg-rose-50 text-rose-800 border-rose-200',
  LATE: 'bg-amber-50 text-amber-800 border-amber-200',
  NOT_YET: 'bg-slate-50 text-slate-700 border-slate-200',
  PRESENT: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  LEAVE: 'bg-sky-50 text-sky-800 border-sky-200',
  AWAY: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  OFF: 'bg-slate-50 text-slate-500 border-slate-200',
  UNFILLED: 'bg-white text-slate-500 border-dashed border-slate-300',
};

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
      return REQUEST_TYPE_LABEL[r.leave!.type];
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
export default function DailyAttendanceModule({ requests }: { requests: AdminRequest[] }) {
  const today = localYmd();
  // Dashboard mengirim tanggal yang diklik di grafik tren lewat sessionStorage (sekali pakai)
  const [date, setDate] = useState(() => {
    if (typeof window === 'undefined') return today;
    const picked = sessionStorage.getItem('hris.dailyDate');
    return picked && /^\d{4}-\d{2}-\d{2}$/.test(picked) ? picked : today;
  });
  const [outletId, setOutletId] = useState(() => (typeof window === 'undefined' ? '' : sessionStorage.getItem('hris.dailyOutlet') ?? ''));
  useEffect(() => {
    sessionStorage.removeItem('hris.dailyDate');
    sessionStorage.removeItem('hris.dailyOutlet');
  }, []);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [data, setData] = useState<{
    employees: EmployeeRecord[];
    attendance: AttendanceRow[];
    schedules: ScheduleRow[];
    holidays: { date: string; religious: boolean }[];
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
      const [employees, attendance, schedules, holidays, manual] = await Promise.all([
        apiFetch<EmployeeRecord[]>(`/employees${outletId ? `?outletId=${outletId}` : ''}`),
        apiFetch<AttendanceRow[]>(`/attendance/admin/daily-report?date=${date}${outletQ}`),
        apiFetch<ScheduleRow[]>(`/schedules?from=${date}&to=${date}${outletQ}`),
        apiFetch<{ date: string; religious: boolean }[]>(`/holidays?year=${date.slice(0, 4)}`).catch(() => []),
        apiFetch<{ autoStart: string | null; entries: ManualEntry[] }>(`/attendance-manual/day?date=${date}${outletQ}`).catch(() => ({ autoStart: null, entries: [] })),
      ]);
      setData({ employees, attendance, schedules, holidays, manual });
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
    const officeIds = new Set(outlets.filter((o) => o.kind === 'KANTOR').map((o) => o.id));
    // Staf kantor tidak memakai Jadwal Kerja: masuk Senin-Sabtu kecuali tanggal merah keagamaan (sama dengan server)
    const officeWorkday =
      new Date(`${date}T00:00:00Z`).getUTCDay() !== 0 && !data.holidays.some((h) => h.religious && h.date.slice(0, 10) === date);
    const leaveOf = new Map(
      requests
        .filter(
          (r) =>
            r.status === 'APPROVED' &&
            ABSENCE_TYPES.includes(r.type) &&
            r.startDate &&
            localYmd(new Date(r.startDate)) <= date &&
            localYmd(new Date(r.endDate ?? r.startDate)) >= date,
        )
        .map((r) => [r.employee.id, r]),
    );
    // Kru tamu: absen tercatat di cabang ini, tetapi karyawannya terdaftar di cabang lain
    const known = new Set(data.employees.map((e) => e.id));
    const guests: RowEmployee[] = data.attendance
      .filter((a) => a.employee && !known.has(a.employeeId))
      .map((a) => a.employee!);
    return [...data.employees, ...guests]
      // Karyawan nonaktif tetap tampil bila hari itu tercatat absen
      .filter((e) => attendanceOf.has(e.id) || e.user?.isActive)
      .map((employee) => {
        const attendance = attendanceOf.get(employee.id);
        const schedule =
          scheduleOf.get(employee.id) ??
          (officeIds.has(employee.outlet.id) && officeWorkday
            ? { employeeId: employee.id, outletId: null, startTime: employee.officeWorkStart ?? '', endTime: employee.officeWorkEnd ?? '' }
            : undefined);
        const leave = leaveOf.get(employee.id);
        const clockedIn = !!attendance?.clockInTime;
        // Dilihat per cabang: kru yang hari itu ditugaskan ke cabang lain absen di sana, bukan di sini
        const away = !!outletId && !!schedule?.outletId && schedule.outletId !== outletId;
        const manual = beforeAuto ? manualOf.get(employee.id) : undefined;
        const manualStatus: Status | null = !beforeAuto
          ? null
          : !manual
            ? 'UNFILLED'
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
  }, [data, requests, date, today, outletId, outlets]);

  const count = (...s: Status[]) => rows?.filter((r) => s.includes(r.status)).length ?? 0;
  // Yang wajib hadir: dijadwalkan dan tidak cuti
  // Kru yang ditugaskan ke cabang lain hari itu tidak wajib hadir di cabang ini
  const autoStart = data?.manual.autoStart ?? null;
  const beforeAuto = !!autoStart && date < autoStart;
  const expected =
    rows?.filter((r) => (beforeAuto ? r.manual && r.manual.kind !== 'OFF' : r.schedule && r.status !== 'LEAVE' && r.status !== 'AWAY')) ?? [];
  const attended = expected.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length;
  const rate = expected.length ? Math.round((attended / expected.length) * 1000) / 10 : null;
  const unscheduledIn = rows?.filter((r) => !r.schedule && !r.attendance?.scheduleId && (r.status === 'PRESENT' || r.status === 'LATE')).length ?? 0;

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

  const stats: [string, string, string?][] = [
    ['Tingkat kehadiran', rate === null ? '–' :`${rate}%`, `${attended} dari ${expected.length} yang wajib hadir`],
    ['Terlambat', String(count('LATE'))],
    [date < today ? 'Tidak hadir' : 'Belum absen', String(count('ABSENT', 'NOT_YET'))],
    ['Cuti / izin / sakit', String(count('LEAVE'))],
  ];

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2">
            <span className="text-slate-600">Tanggal</span>
            <input
              type="date"
              value={date}
              max={today}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="input w-auto py-1.5"
            />
          </label>
          {outlets.length > 1 && (
            <>
              <label className="sr-only" htmlFor="att-outlet">Cabang</label>
              <select
                id="att-outlet"
                value={outletId}
                onChange={(e) => setOutletId(e.target.value)}
                className="input w-auto"
              >
                <option value="">Semua cabang</option>
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            </>
          )}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="btn btn-secondary"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden /> Muat ulang
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!rows?.length}
            className="btn btn-secondary"
          >
            <Download className="h-4 w-4" aria-hidden /> Unduh CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([label, value, hint]) => (
          <div key={label} className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-0.5 text-xl font-semibold text-slate-900">{rows ? value : '…'}</p>
            {hint && rows && <p className="text-xs text-slate-500">{hint}</p>}
          </div>
        ))}
      </div>
      {beforeAuto && autoStart && (
        <p className="rounded-md border border-dashed border-slate-300 bg-white px-3 py-2 text-xs text-slate-600">
          Tanggal ini sebelum absensi dihitung otomatis (mulai{' '}
          {new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${autoStart}T00:00:00Z`))}): status
          diambil dari tab Isian Manual.
        </p>
      )}
      {!beforeAuto && unscheduledIn > 0 && (
        <p className="text-xs text-slate-500">
          {unscheduledIn} karyawan absen di luar jadwal (tidak dijadwalkan masuk hari ini); tidak dihitung dalam tingkat kehadiran.
        </p>
      )}

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {error ? (
          <p role="alert" className="p-10 text-center text-rose-700">Gagal memuat presensi: {error}</p>
        ) : rows === null ? (
          <p className="flex items-center justify-center gap-2 p-10 text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat presensi…
          </p>
        ) : rows.length === 0 ? (
          <p className="p-10 text-center text-slate-600">Belum ada karyawan aktif di cabang ini.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="table-head">
                  <th scope="col" className="px-4 py-3">Karyawan</th>
                  <th scope="col" className="px-4 py-3">Jadwal</th>
                  <th scope="col" className="px-4 py-3">Masuk</th>
                  <th scope="col" className="px-4 py-3">Pulang</th>
                  <th scope="col" className="px-4 py-3">Mulai istirahat</th>
                  <th scope="col" className="px-4 py-3">Selesai</th>
                  <th scope="col" className="px-4 py-3">Durasi</th>
                  <th scope="col" className="px-4 py-3">Denda istirahat</th>
                  <th scope="col" className="px-4 py-3">Foto</th>
                  <th scope="col" className="px-4 py-3">Sumber</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const a = r.attendance;
                  const far = (d: number | null) => d !== null && a && d > a.outlet.geofenceRadius;
                  return (
                    <tr key={r.employee.id} className="align-top hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{r.employee.fullName}</p>
                        <p className="text-xs text-slate-500">{r.employee.position.title} · {r.employee.outlet.name}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-700">
                        {r.schedule ? scheduleText(r.schedule) : <span className="font-sans text-slate-400">Libur</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <p className="font-mono text-slate-800">{hhmm(a?.clockInTime ?? null) || '–'}</p>
                        {a?.clockInDistanceM != null && (
                          <p className={`text-xs ${far(a.clockInDistanceM) ? 'font-medium text-rose-700' : 'text-slate-500'}`}>
                            {Math.round(a.clockInDistanceM)} m dari cabang
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <p className="font-mono text-slate-800">{hhmm(a?.clockOutTime ?? null) || '–'}</p>
                        {a?.clockOutDistanceM != null && (
                          <p className={`text-xs ${far(a.clockOutDistanceM) ? 'font-medium text-rose-700' : 'text-slate-500'}`}>
                            {Math.round(a.clockOutDistanceM)} m dari cabang
                          </p>
                        )}
                      </td>
                      {a?.breakDay ? (
                        <>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-800">
                            {a.breakDay.breaks.map((b, i) => <p key={i}>{b.start}</p>)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-800">
                            {a.breakDay.breaks.map((b, i) => <p key={i}>{b.end ?? <span className="font-sans text-amber-700">sedang</span>}</p>)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            {a.breakDay.breaks.map((b, i) => (
                              <p key={i} className={b.minutes > a.outlet.breakLimitMins ? 'font-medium text-rose-700' : 'text-slate-800'}>{b.minutes} mnt</p>
                            ))}
                            <p className="text-xs text-slate-500">batas {a.outlet.breakLimitMins} mnt</p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            {beforeAuto ? (
                              <span className="text-xs text-slate-500">tidak dihitung (sebelum hitung otomatis)</span>
                            ) : a.breakDay.penalty > 0 ? (
                              <>
                                <p className="font-medium text-rose-700">{rupiah(a.breakDay.penalty)}</p>
                                <p className="text-xs text-slate-500">{a.breakDay.charged} dari {a.breakDay.lateMinutes} mnt telat</p>
                              </>
                            ) : a.breakDay.lateMinutes > 0 ? (
                              <p className="text-xs text-slate-500">{a.breakDay.lateMinutes} mnt telat, masuk toleransi</p>
                            ) : (
                              <span className="text-slate-400">–</span>
                            )}
                          </td>
                        </>
                      ) : (
                        <td colSpan={4} className="px-4 py-3 text-slate-400">–</td>
                      )}
                      <td className="min-w-[8rem] px-4 py-3">
                        {a ? <ActivityPhotos row={a} name={r.employee.fullName} /> : <span className="text-slate-400">–</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-800">
                        {a ? sourceLabel(a) : <span className="text-slate-400">–</span>}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-block rounded border px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[r.status]}`}>
                          {statusLabel(r)}
                        </span>
                        {r.manual && <p className="mt-1 text-xs text-slate-500">isian manual</p>}
                        {!beforeAuto && a?.clockInTime && !r.schedule && !a.scheduleId && <p className="mt-1 text-xs text-slate-500">di luar jadwal</p>}
                        {a && flagsOf(a.flags, a.isGuest).length > 0 && (
                          <div className="mt-1 flex max-w-[16rem] flex-wrap gap-1">
                            {flagsOf(a.flags, a.isGuest).map((f) => (
                              <span key={f} className={flagClass(f)}>{flagLabel(f)}</span>
                            ))}
                          </div>
                        )}
                        {a?.notes?.includes('Koreksi presensi') && <p className="mt-1 text-xs text-slate-500">hasil koreksi</p>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
