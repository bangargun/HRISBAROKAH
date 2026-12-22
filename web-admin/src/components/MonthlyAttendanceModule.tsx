'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, Loader2, RefreshCw, Save } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import ActivityPhotos, { WithActivityPhotos } from '@/components/ActivityPhotos';
import { getSessionUser } from '@/lib/auth';
import Dialog from '@/components/Dialog';
import { flagClass, flagLabel, flagsOf } from '@/lib/attendanceFlags';
import { MONTHS, type PayFilterProps } from '@/lib/payFilter';

type Kind = 'HADIR' | 'TELAT' | 'MANGKIR' | 'OFF' | 'BELUM' | 'CUTI_TAHUNAN' | 'CUTI_KHUSUS' | 'IZIN' | 'SAKIT';

interface DayAttendance extends WithActivityPhotos {
  clockInTime: string | null;
  clockOutTime: string | null;
  lateMinutes: number;
  flags?: string[];
  isGuest?: boolean;
  notes: string | null;
  outlet: { name: string; breakLimitMins: number };
  breakDay: { breaks: { start: string; end: string | null; minutes: number }[]; lateMinutes: number; charged: number; penalty: number } | null;
}

interface DayCorrection {
  id: string;
  type: 'CLOCK_OUT' | 'BOTH';
  clockIn: string | null;
  clockOut: string;
  reason: string;
  status: 'PENDING' | 'APPROVED';
}

interface DayCell {
  kind: Kind | null;
  attendance: DayAttendance | null;
  correction: DayCorrection | null;
  // Nama cabang tempat bertugas hari itu, bila bukan cabang ini
  awayOutlet?: string | null;
}

interface EmployeeMonth {
  id: string;
  fullName: string;
  nik: string;
  position: { title: string } | null;
  days: Record<string, DayCell>;
}

interface MonthData {
  month: string;
  days: string[];
  today: string;
  autoStart?: string | null;
  employees: EmployeeMonth[];
}

type ManualKind = 'HADIR' | 'TELAT' | 'ALPA' | 'OFF';
interface ManualCell {
  kind: ManualKind;
  lateMinutes: number;
  breakStart?: string | null;
  breakEnd?: string | null;
  // Diperintah tidak istirahat: jam lembur tunai
  skipBreakHours?: number | null;
}
interface ManualGrid {
  employees: { id: string; fullName: string; joinDate: string; position: string | null; lockedDates: string[] }[];
  entries: (ManualCell & { employeeId: string; date: string })[];
}

/** Kode sel: huruf, nama, warna. Warna sama dengan kalender slip gaji. */
const CODES = {
  H: ['H', 'Hadir', 'bg-emerald-100 text-emerald-950'],
  T: ['T', 'Telat', 'bg-yellow-300 text-ink'],
  A: ['A', 'Alpa', 'bg-rose-700 text-white'],
  O: ['O', 'Off', 'bg-violet-800 text-white'],
  C: ['C', 'Cuti', 'bg-blue-800 text-white'],
  I: ['I', 'Izin', 'bg-blue-800 text-white'],
  S: ['S', 'Sakit', 'bg-blue-800 text-white'],
  B: ['B', 'Bertugas di outlet lain', 'bg-slate-700 text-white'],
  J: ['', 'Jadwal masuk', 'border border-emerald-600 bg-white'],
  K: ['', 'Belum diisi', 'border border-dashed border-slate-400 bg-white'],
  N: ['', 'Tidak ada jadwal', 'bg-slate-50'],
} as const;
type Code = keyof typeof CODES;
const CODE_OF: Record<Kind | ManualKind, Code> = {
  HADIR: 'H',
  TELAT: 'T',
  MANGKIR: 'A',
  ALPA: 'A',
  OFF: 'O',
  BELUM: 'J',
  CUTI_TAHUNAN: 'C',
  CUTI_KHUSUS: 'C',
  IZIN: 'I',
  SAKIT: 'S',
};
const LEGEND: Code[] = ['H', 'T', 'A', 'O', 'C', 'I', 'S', 'B', 'J', 'K'];
const TOTALS: [string, Code[]][] = [
  ['Hadir', ['H', 'T']],
  ['Telat', ['T']],
  ['Alpa', ['A']],
  ['C/I/S', ['C', 'I', 'S']],
  ['Off', ['O']],
];

type Brush = ManualKind | 'BREAK' | 'SKIP' | 'CLEAR';
const BRUSHES: [Brush, string][] = [
  ['HADIR', 'H Hadir'],
  ['TELAT', 'T Telat'],
  ['ALPA', 'A Alpa'],
  ['OFF', 'O Off'],
  ['BREAK', 'Istirahat'],
  ['SKIP', 'Tanpa istirahat'],
  ['CLEAR', 'Kosongkan'],
];
const BRUSH_HINT: Partial<Record<Brush, string>> = {
  BREAK: 'Klik kotak H atau T. Kosongkan kedua jam lalu klik untuk menghapus.',
  SKIP: 'Klik kotak H atau T. Lembur dibayar tunai kasir, tidak masuk gaji. 0 jam untuk menghapus.',
};
const worked = (v: ManualCell | null | undefined) => v?.kind === 'HADIR' || v?.kind === 'TELAT';
const manualText = (v: ManualCell) =>
  [
    v.kind === 'TELAT' ? `telat ${v.lateMinutes} mnt` : null,
    v.breakStart && v.breakEnd ? `istirahat ${v.breakStart} sampai ${v.breakEnd}` : null,
    v.skipBreakHours ? `tanpa istirahat, lembur ${v.skipBreakHours} jam` : null,
  ]
    .filter(Boolean)
    .join(', ');

// Sama dengan @Roles PUT /schedules di backend
const ASSIGNERS = ['SUPER_ADMIN', 'HR_ADMIN', 'AREA_MANAGER', 'STORE_MANAGER'];

const TYPE_LABEL = { CLOCK_OUT: 'Lupa absen pulang', BOTH: 'Lupa absen masuk & pulang' };
const hhmm = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(iso)) : '–';
const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
const utc = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const dateFmt = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('id-ID', { ...o, timeZone: 'UTC' });
  return (ymd: string) => f.format(utc(ymd));
};
const dayLabel = dateFmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortDate = dateFmt({ day: 'numeric', month: 'short' });
const fullDate = dateFmt({ day: 'numeric', month: 'short', year: 'numeric' });
const weekday = dateFmt({ weekday: 'narrow' });
const keyOf = (employeeId: string, date: string) => `${employeeId}|${date}`;

/**
 * Satu periode gaji per cabang dalam satu tabel: isian manual (sebelum absen dihitung otomatis),
 * hasil absen, lalu jadwal hari mendatang. Klik kotak untuk rincian dan koreksi, tanggal untuk daftar
 * hari itu; saat mengisi manual, klik mengisi kotak, satu tanggal, atau satu baris.
 */
export default function MonthlyAttendanceModule({ filter, onFilter }: PayFilterProps) {
  const role = getSessionUser()?.role ?? '';
  const isHr = role === 'SUPER_ADMIN' || role === 'HR_ADMIN';
  const canCorrect = isHr || role === 'STORE_MANAGER';
  const [outlets, setOutlets] = useState<{ id: string; name: string; kind?: string }[] | null>(null);
  const [data, setData] = useState<MonthData | null>(null);
  const [grid, setGrid] = useState<ManualGrid | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<{ emp: EmployeeMonth; date: string } | null>(null);
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [settingStart, setSettingStart] = useState(false);
  // Isian manual: null = klik hanya melihat rincian
  const [brush, setBrush] = useState<Brush | null>(null);
  const [changes, setChanges] = useState<Map<string, ManualCell | null>>(new Map());
  const [lateMinutes, setLateMinutes] = useState(15);
  const [breakStart, setBreakStart] = useState('14:00');
  const [breakEnd, setBreakEnd] = useState('15:00');
  const [skipHours, setSkipHours] = useState(1);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch<{ id: string; name: string; kind?: string }[]>('/outlets')
      .then(setOutlets)
      .catch((e) => setError((e as Error).message));
  }, []);

  // Tabel ini selalu satu outlet; "Semua outlet" di tab lain berarti outlet pertama di sini
  const outlet = outlets?.find((o) => o.id === filter.outletId) ?? outlets?.[0];
  const outletId = outlet?.id ?? '';

  const fetchAll = useCallback(async () => {
    const q = `outletId=${outletId}&by=period${filter.month ? `&month=${filter.month}` : ''}`;
    return Promise.all([
      apiFetch<MonthData>(`/attendance/admin/monthly?${q}`),
      // Akses isian manual bisa dicabut dari peran; tabel tetap tampil tanpa bisa diisi
      apiFetch<ManualGrid>(`/attendance-manual?${q}`).catch(() => null),
    ]);
  }, [outletId, filter.month]);

  const load = useCallback(async () => {
    if (!outletId) return;
    setLoading(true);
    try {
      const [d, g] = await fetchAll();
      setData(d);
      setGrid(g);
      setChanges(new Map());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [outletId, fetchAll]);

  useEffect(() => {
    if (!outletId) return;
    let stale = false;
    setData(null);
    setGrid(null);
    setChanges(new Map());
    setError(null);
    setBrush(null);
    fetchAll()
      .then(([d, g]) => {
        if (stale) return;
        setData(d);
        setGrid(g);
      })
      .catch((e) => !stale && setError((e as Error).message));
    return () => {
      stale = true;
    };
  }, [outletId, fetchAll]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  const autoStart = data?.autoStart ?? null;
  const beforeAuto = useCallback((d: string) => !!autoStart && d < autoStart, [autoStart]);
  const infoOf = useMemo(() => new Map((grid?.employees ?? []).map((e) => [e.id, e])), [grid]);
  const saved = useMemo(() => new Map((grid?.entries ?? []).map((e) => [keyOf(e.employeeId, e.date), e as ManualCell])), [grid]);
  const manualOf = (id: string, d: string) => (changes.has(keyOf(id, d)) ? changes.get(keyOf(id, d)) : saved.get(keyOf(id, d))) ?? null;

  // Karyawan yang sudah keluar tetap tampil bila punya isian manual di periode ini
  const people = useMemo<EmployeeMonth[]>(() => {
    if (!data) return [];
    const active = new Set(data.employees.map((e) => e.id));
    const filled = new Set((grid?.entries ?? []).map((e) => e.employeeId));
    const left = (grid?.employees ?? [])
      .filter((e) => !active.has(e.id) && filled.has(e.id))
      .map((e) => ({ id: e.id, fullName: e.fullName, nik: '', position: { title: `${e.position ?? ''} (nonaktif)`.trim() }, days: {} }));
    return [...data.employees, ...left].sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [data, grid]);

  const codeOf = (emp: EmployeeMonth, d: string): Code => {
    if (beforeAuto(d) && grid) {
      const v = manualOf(emp.id, d);
      if (v) return CODE_OF[v.kind];
      return d < (infoOf.get(emp.id)?.joinDate ?? '') ? 'N' : 'K';
    }
    const cell = emp.days[d];
    if (cell?.awayOutlet && cell.kind !== 'HADIR' && cell.kind !== 'TELAT') return 'B';
    return cell?.kind ? CODE_OF[cell.kind] : 'N';
  };
  const lockReason = (emp: EmployeeMonth, d: string) => {
    const info = infoOf.get(emp.id);
    if (!info) return 'tidak bisa diisi';
    return d < info.joinDate ? 'belum bergabung' : info.lockedDates.includes(d) ? 'gaji sudah final' : null;
  };

  const days = data?.days ?? [];
  const manualDays = days.filter(beforeAuto);
  const painting = isHr && brush !== null;

  const paint = (cells: [EmployeeMonth, string][]) => {
    if (!painting) return;
    setNotice(null);
    if (brush === 'BREAK' && (!breakStart !== !breakEnd || (breakStart && breakStart === breakEnd))) {
      setError('Isi jam mulai dan selesai istirahat yang berbeda, atau kosongkan keduanya untuk menghapus.');
      return;
    }
    setError(null);
    setChanges((prev) => {
      const next = new Map(prev);
      for (const [emp, date] of cells) {
        if (!beforeAuto(date) || lockReason(emp, date)) continue;
        const k = keyOf(emp.id, date);
        const cur = next.has(k) ? next.get(k) : saved.get(k) ?? null;
        if (brush === 'BREAK') {
          // Jam istirahat hanya untuk hari Hadir/Telat; kedua jam kosong = hapus jam istirahat
          if (cur && worked(cur)) next.set(k, { ...cur, breakStart: breakStart || null, breakEnd: breakEnd || null, skipBreakHours: breakStart ? null : cur.skipBreakHours });
        } else if (brush === 'SKIP') {
          // Tanpa istirahat: jam istirahat dihapus; 0 jam = hapus tanda tanpa istirahat
          if (cur && worked(cur)) next.set(k, { ...cur, breakStart: skipHours ? null : cur.breakStart, breakEnd: skipHours ? null : cur.breakEnd, skipBreakHours: skipHours || null });
        } else if (brush === 'CLEAR') {
          if (saved.has(k)) next.set(k, null);
          else next.delete(k);
        } else if (brush) {
          const keep = (brush === 'HADIR' || brush === 'TELAT') && worked(cur) ? cur : null;
          next.set(k, {
            kind: brush,
            lateMinutes: brush === 'TELAT' ? lateMinutes : 0,
            breakStart: keep?.breakStart ?? null,
            breakEnd: keep?.breakEnd ?? null,
            skipBreakHours: keep?.skipBreakHours ?? null,
          });
        }
      }
      return next;
    });
  };

  async function save() {
    if (!changes.size) return;
    setSaving(true);
    setError(null);
    try {
      const entries = Array.from(changes, ([k, v]) => {
        const [employeeId, date] = k.split('|');
        return v
          ? {
              employeeId,
              date,
              kind: v.kind,
              ...(v.kind === 'TELAT' ? { lateMinutes: v.lateMinutes } : {}),
              breakStart: v.breakStart || null,
              breakEnd: v.breakEnd || null,
              skipBreakHours: v.skipBreakHours || null,
            }
          : { employeeId, date, kind: null };
      });
      await apiFetch('/attendance-manual', { method: 'PUT', body: JSON.stringify({ outletId, entries }) });
      await load();
      setNotice(`${entries.length} isian tersimpan.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  /** Ganti outlet, bulan, atau muat ulang membuang isian yang belum disimpan, jadi ditanya dulu. */
  const leave = (act: () => void) => {
    if (changes.size && !window.confirm(`${changes.size} isian belum disimpan. Buang isian itu?`)) return;
    act();
  };

  const [year, month] = (data?.month ?? filter.month ?? '').split('-').map(Number);
  const thisYear = new Date().getFullYear();
  const setPeriod = (y: number, m: number) => leave(() => onFilter({ month: `${y}-${String(m).padStart(2, '0')}` }));
  const total = (codes: Code[], emp?: EmployeeMonth) =>
    (emp ? [emp] : people).reduce((n, e) => n + days.filter((d) => codes.includes(codeOf(e, d))).length, 0);
  const auto = days.filter((d) => !beforeAuto(d));
  const zones: [string, number, string][] = (
    [
      ['Isian manual', manualDays.length, 'bg-yellow-100'],
      ['Dari absen', auto.filter((d) => d <= data!.today).length, 'bg-emerald-50'],
      ['Jadwal', auto.filter((d) => d > data!.today).length, 'bg-slate-100'],
    ] as [string, number, string][]
  ).filter(([, n]) => n > 0);
  const zoneStart = new Set([days[0], auto[0], auto.find((d) => d > (data?.today ?? ''))]);

  return (
    <div className="-m-4 text-sm sm:-m-6 lg:flex lg:h-[calc(100%+3rem)] lg:flex-col">
      <div className="flex shrink-0 flex-wrap gap-2 border-b border-slate-200 bg-white px-4 py-4 sm:px-8">
        <div className="flex w-full gap-2 sm:w-auto">
          <select aria-label="Bulan gaji" value={month || ''} onChange={(e) => setPeriod(year, Number(e.target.value))} disabled={!month || saving} className="input flex-1 font-medium sm:w-40">
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>{m}</option>
            ))}
          </select>
          <select aria-label="Tahun" value={year || ''} onChange={(e) => setPeriod(Number(e.target.value), month)} disabled={!month || saving} className="input w-auto font-medium">
            {[thisYear - 1, thisYear, thisYear + 1].map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
        {outlets && outlets.length > 1 && (
          <select aria-label="Outlet" value={outletId} onChange={(e) => leave(() => onFilter({ outletId: e.target.value }))} disabled={saving} className="input font-medium sm:w-auto sm:min-w-[20rem]">
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        )}
        <div className="flex gap-2 sm:ml-auto">
          {data && !days.includes(data.today) && (
            <button type="button" onClick={() => leave(() => onFilter({ month: null }))} className="btn btn-secondary">Periode berjalan</button>
          )}
          <button type="button" onClick={() => leave(load)} disabled={loading || saving} className="btn btn-secondary">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden /> Muat ulang
          </button>
        </div>
      </div>

      {data && outlet && (
        <header className="flex shrink-0 flex-wrap items-end justify-between gap-x-8 gap-y-3 bg-blue-800 px-4 py-4 text-white sm:px-8">
          <div>
            <h2 className="text-balance text-2xl font-bold tracking-tight">{outlet.name}</h2>
            <p className="mt-1">
              Periode gaji {shortDate(days[0])} sampai {fullDate(days[days.length - 1])}, {people.length} karyawan
            </p>
            {isHr && (
              <button type="button" onClick={() => setSettingStart(true)} className="mt-1 inline-flex items-center gap-1.5 text-left underline decoration-white/50 underline-offset-4 hover:decoration-white">
                <CalendarClock className="h-4 w-4 shrink-0" aria-hidden />
                {autoStart ? `Absen dihitung otomatis sejak ${fullDate(autoStart)}` : 'Semua tanggal dihitung otomatis'}
              </button>
            )}
          </div>
          <dl className="flex flex-wrap gap-x-7 gap-y-2">
            {[...TOTALS, ...(manualDays.length ? [['Belum diisi', ['K']] as [string, Code[]]] : [])].map(([label, codes]) => (
              <div key={label}>
                <dt className="text-xs">{label}</dt>
                <dd className="text-lg font-bold tabular-nums">{total(codes)}</dd>
              </div>
            ))}
          </dl>
        </header>
      )}

      {isHr && grid && manualDays.length > 0 && (
        <div role="group" aria-label="Isi manual" className={`${brush ? 'sticky' : ''} top-0 z-30 flex shrink-0 flex-wrap items-center gap-2 bg-yellow-300 px-4 py-2.5 text-ink sm:px-8 lg:static`}>
          <span className="mr-1 font-bold">Isi manual</span>
          {([[null, 'Lihat saja'], ...BRUSHES] as [Brush | null, string][]).map(([b, label]) => (
            <button
              key={label}
              type="button"
              aria-pressed={brush === b}
              onClick={() => setBrush(b)}
              className={`rounded px-2.5 py-1.5 font-medium ${brush === b ? 'bg-ink text-white' : 'bg-white/70 hover:bg-white'}`}
            >
              {label}
            </button>
          ))}
          {brush === 'TELAT' && (
            <label className="flex items-center gap-1.5">
              <input type="number" min={1} max={1440} value={lateMinutes} onChange={(e) => setLateMinutes(Math.max(1, Math.min(1440, Number(e.target.value) || 1)))} className="input w-20 py-1" />
              menit
            </label>
          )}
          {brush === 'BREAK' && (
            <span className="flex items-center gap-1.5">
              <input aria-label="Mulai istirahat" type="time" value={breakStart} onChange={(e) => setBreakStart(e.target.value)} className="input w-28 py-1" />
              sampai
              <input aria-label="Selesai istirahat" type="time" value={breakEnd} onChange={(e) => setBreakEnd(e.target.value)} className="input w-28 py-1" />
            </span>
          )}
          {brush === 'SKIP' && (
            <label className="flex items-center gap-1.5">
              <input type="number" min={0} max={12} value={skipHours} onChange={(e) => setSkipHours(Math.max(0, Math.min(12, Math.round(Number(e.target.value) || 0))))} className="input w-20 py-1" />
              jam lembur
            </label>
          )}
          <button type="button" onClick={save} disabled={!changes.size || saving} className="btn btn-dark ml-auto">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
            Simpan{changes.size ? ` (${changes.size})` : ''}
          </button>
          <p className="basis-full text-xs">
            {!brush ? 'Pilih status, lalu klik kotak yang mau diisi.' : BRUSH_HINT[brush] ?? 'Klik satu kotak, tanggal untuk semua karyawan, atau nama untuk semua tanggal manual.'}
          </p>
        </div>
      )}

      {error && <p role="alert" className="alert-error mx-4 mt-3 shrink-0 sm:mx-8">{error}</p>}
      {notice && <p role="status" className="alert-success mx-4 mt-3 shrink-0 sm:mx-8">{notice}</p>}

      <div className="min-w-0 overflow-x-auto bg-white lg:min-h-0 lg:flex-1 lg:overflow-auto">
        {!data ? (
          !error && (
            <p className="flex items-center justify-center gap-2 p-10 text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {outlets?.length === 0 ? 'Belum ada outlet aktif.' : 'Memuat kehadiran…'}
            </p>
          )
        ) : people.length === 0 ? (
          <p className="p-10 text-center text-slate-600">Belum ada karyawan aktif di outlet ini.</p>
        ) : (
          <>
            <table className="w-full min-w-[76rem] table-fixed border-separate border-spacing-0 text-center tabular-nums lg:min-w-[64rem]">
              <colgroup>
                <col className="w-36 sm:w-48" />
                {days.map((d) => (
                  <col key={d} />
                ))}
                {TOTALS.map(([h]) => (
                  <col key={h} className="w-11" />
                ))}
              </colgroup>
              <thead className="sticky top-0 z-20 bg-white">
                <tr className="text-xs font-semibold text-slate-800">
                  <td className="sticky left-0 z-10 bg-white" />
                  {zones.map(([label, n, tone]) => (
                    <th key={label} scope="colgroup" colSpan={n} className={`overflow-hidden whitespace-nowrap border-l-2 border-ink py-1 font-semibold ${tone}`}>
                      {n > 2 ? label : ''}
                    </th>
                  ))}
                  <td colSpan={TOTALS.length} className="border-l-2 border-ink" />
                </tr>
                <tr className="text-xs text-slate-700">
                  <th scope="col" className="sticky left-0 z-10 border-b-2 border-ink bg-white py-1.5 pl-4 text-left font-medium sm:pl-8">Karyawan</th>
                  {days.map((d) => (
                    <th key={d} scope="col" className="border-b-2 border-ink p-0 font-medium">
                      <button
                        type="button"
                        onClick={() => (painting && beforeAuto(d) ? paint(people.map((e) => [e, d])) : setOpenDate(d))}
                        aria-label={painting && beforeAuto(d) ? `Isi semua karyawan ${dayLabel(d)}` : `Daftar karyawan ${dayLabel(d)}`}
                        className={`w-full py-1 ${d === data.today ? 'bg-ink text-white' : utc(d).getUTCDay() === 0 ? 'text-rose-700 hover:bg-slate-200' : 'hover:bg-slate-200'}`}
                      >
                        <span className="block text-[10px] leading-3">{weekday(d)}</span>
                        {Number(d.slice(8))}
                      </button>
                    </th>
                  ))}
                  {TOTALS.map(([h]) => (
                    <th key={h} scope="col" className="border-b-2 border-ink font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {people.map((emp) => (
                  <tr key={emp.id} className="group">
                    <th scope="row" className="sticky left-0 z-10 border-b border-slate-200 bg-white py-1.5 pl-4 pr-2 text-left font-normal group-hover:bg-slate-100 sm:pl-8">
                      {painting ? (
                        <button type="button" onClick={() => paint(manualDays.map((d) => [emp, d]))} aria-label={`Isi semua tanggal manual untuk ${emp.fullName}`} className="block max-w-full truncate font-semibold text-slate-900 underline decoration-slate-400 underline-offset-4 hover:decoration-slate-900">
                          {emp.fullName}
                        </button>
                      ) : (
                        <span title={emp.fullName} className="block truncate font-semibold text-slate-900">{emp.fullName}</span>
                      )}
                      <span className="block truncate text-xs text-slate-600">{emp.position?.title ?? emp.nik}</span>
                    </th>
                    {days.map((d) => {
                      const code = codeOf(emp, d);
                      const [letter, name, tone] = CODES[code];
                      const cell = emp.days[d];
                      const manual = beforeAuto(d) ? manualOf(emp.id, d) : null;
                      const pending = cell?.correction?.status === 'PENDING';
                      const locked = painting && beforeAuto(d) ? lockReason(emp, d) : null;
                      const info = [name, manual && manualText(manual), cell?.awayOutlet, pending && 'koreksi menunggu HR', locked].filter(Boolean).join(', ');
                      return (
                        <td key={d} className={`border-b border-slate-200 p-px group-hover:bg-slate-100 ${zoneStart.has(d) ? 'border-l-2 border-l-ink' : ''}`}>
                          <button
                            type="button"
                            disabled={!!locked || (!cell && !painting)}
                            onClick={() => (painting && beforeAuto(d) ? paint([[emp, d]]) : cell && setOpen({ emp, date: d }))}
                            title={info}
                            aria-label={`${emp.fullName}, ${dayLabel(d)}: ${info}`}
                            className={`relative flex h-7 w-full items-center justify-center rounded text-xs font-semibold hover:ring-2 hover:ring-ink disabled:cursor-not-allowed disabled:hover:ring-0 ${tone} ${
                              changes.has(keyOf(emp.id, d)) ? 'ring-2 ring-inset ring-ink' : pending ? 'ring-[3px] ring-inset ring-orange-500' : ''
                            } ${locked ? 'opacity-40' : ''}`}
                          >
                            {letter}
                            {manual?.breakStart && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-blue-700" aria-hidden />}
                            {manual?.skipBreakHours ? <span className="absolute bottom-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-violet-700" aria-hidden /> : null}
                          </button>
                        </td>
                      );
                    })}
                    {TOTALS.map(([h, codes], i) => {
                      const n = total(codes, emp);
                      return (
                        <td key={h} className={`border-b border-slate-200 font-semibold group-hover:bg-slate-100 ${i === 0 ? 'border-l-2 border-l-ink' : ''} ${h === 'Alpa' && n ? 'text-rose-700' : n ? 'text-slate-900' : 'text-slate-400'}`}>{n}</td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="sticky left-0 flex max-w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-4 text-xs text-slate-700 sm:px-8">
              {LEGEND.map((c) => (
                <span key={c} className="flex items-center gap-1.5">
                  <span className={`inline-flex h-5 w-5 items-center justify-center rounded font-semibold ${CODES[c][2]}`} aria-hidden>{CODES[c][0]}</span>
                  {CODES[c][1]}
                </span>
              ))}
              <span className="flex items-center gap-1.5">
                <span className="h-5 w-5 rounded ring-[3px] ring-inset ring-orange-500" aria-hidden /> Koreksi menunggu HR
              </span>
              {manualDays.length > 0 && (
                <>
                  <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-blue-700" aria-hidden /> Ada jam istirahat</span>
                  <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-violet-700" aria-hidden /> Tanpa istirahat</span>
                  <p className="basis-full">Kotak manual yang belum diisi tidak dihitung di gaji: bukan alpa, bukan off.</p>
                </>
              )}
              <p className="basis-full">
                {outlet?.kind === 'KANTOR'
                  ? 'Kantor memakai jadwal yang disusun manual.'
                  : 'Semua kru dijadwalkan masuk setiap hari. Off, cuti, izin, dan sakit hanya lewat pengajuan yang disetujui; tidak masuk tanpa pengajuan dihitung alpa.'}
              </p>
            </div>
          </>
        )}
      </div>

      {open && data && (
        <DayDialog
          emp={open.emp}
          date={open.date}
          cell={open.emp.days[open.date]}
          code={codeOf(open.emp, open.date)}
          manual={beforeAuto(open.date) ? manualOf(open.emp.id, open.date) : null}
          today={data.today}
          beforeAuto={beforeAuto(open.date)}
          isHr={isHr}
          canEdit={canCorrect}
          onClose={() => setOpen(null)}
          onChanged={() => {
            setOpen(null);
            load();
          }}
        />
      )}
      {openDate && data && (
        <DateDialog
          date={openDate}
          groups={LEGEND.concat('N').map((c) => [c, people.filter((e) => codeOf(e, openDate) === c)] as [Code, EmployeeMonth[]]).filter(([, l]) => l.length)}
          outlets={ASSIGNERS.includes(role) && outlet?.kind !== 'KANTOR' && openDate >= data.today ? (outlets ?? []).filter((o) => o.id !== outletId) : []}
          onClose={() => setOpenDate(null)}
          onSaved={() => {
            setOpenDate(null);
            load();
          }}
        />
      )}
      {settingStart && (
        <StartDialog
          autoStart={autoStart}
          onClose={() => setSettingStart(false)}
          onSaved={(date) => {
            setSettingStart(false);
            load();
            setNotice(date ? `Absen dihitung otomatis sejak ${fullDate(date)}.` : 'Semua tanggal kini dihitung otomatis.');
          }}
        />
      )}
    </div>
  );
}

/** Daftar karyawan satu tanggal; untuk hari ini dan mendatang kru bisa ditugaskan ke outlet lain. */
function DateDialog({ date, groups, outlets, onClose, onSaved }: { date: string; groups: [Code, EmployeeMonth[]][]; outlets: { id: string; name: string }[]; onClose: () => void; onSaved: () => void }) {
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
    <Dialog wide title={dayLabel(date)} onClose={() => !saving && onClose()}>
      {groups.map(([c, list]) => (
        <section key={c}>
          <h3 className={`flex justify-between rounded px-3 py-1.5 font-semibold ${CODES[c][2]}`}>
            <span>{CODES[c][1]}</span> <span className="tabular-nums">{list.length}</span>
          </h3>
          <ul className="divide-y divide-slate-200">
            {list.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span>
                  <span className="font-medium text-slate-900">{e.fullName}</span>
                  <span className="block text-xs text-slate-600">{e.days[date]?.awayOutlet ?? e.position?.title}</span>
                </span>
                {outlets.length > 0 && (c === 'J' || c === 'B') && (
                  <select
                    aria-label={`Outlet tugas ${e.fullName}`}
                    disabled={saving}
                    defaultValue=""
                    onChange={(ev) => assign(e.id, ev.target.value === 'HOME' ? '' : ev.target.value)}
                    className="input w-auto max-w-full py-1 text-xs"
                  >
                    <option value="" disabled>{c === 'B' ? 'Ubah penugasan…' : 'Tugaskan ke outlet lain…'}</option>
                    {c === 'B' && <option value="HOME">Kembalikan ke outlet asal</option>}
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
      <p className="text-xs text-slate-600">Off, cuti, izin, dan sakit diajukan kru lewat aplikasi HP atau tablet outlet.</p>
      {error && <p role="alert" className="alert-error">{error}</p>}
      <div className="flex justify-end">
        <button type="button" onClick={onClose} disabled={saving} className="btn btn-secondary px-4">Tutup</button>
      </div>
    </Dialog>
  );
}

/** Tanggal mulai absen dihitung otomatis, berlaku untuk semua outlet. */
function StartDialog({ autoStart, onClose, onSaved }: { autoStart: string | null; onClose: () => void; onSaved: (date: string | null) => void }) {
  const [date, setDate] = useState(autoStart ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  async function save(value: string | null) {
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/attendance-manual/start', { method: 'PUT', body: JSON.stringify({ date: value }) });
      onSaved(value);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }
  return (
    <Dialog title="Mulai hitung absen otomatis" onClose={() => !saving && onClose()}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (date) save(date);
        }}
      >
        <p className="text-slate-600">
          Tanggal sebelum ini diisi manual, sejak tanggal ini dihitung dari absen. Berlaku untuk semua outlet. Karyawan baru tetap dihitung sejak tanggal bergabung.
        </p>
        <label className="block space-y-1">
          <span className="text-slate-700">Tanggal mulai</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" />
        </label>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {autoStart && <button type="button" disabled={saving} onClick={() => save(null)} className="btn btn-secondary px-4">Hapus tanggal</button>}
          <button type="button" disabled={saving} onClick={onClose} className="btn btn-ghost px-4">Batal</button>
          <button type="submit" disabled={saving || !date || date === autoStart} className="btn btn-primary px-4">Simpan</button>
        </div>
      </form>
    </Dialog>
  );
}

function DayDialog({
  emp,
  date,
  cell,
  code,
  manual,
  today,
  beforeAuto,
  isHr,
  canEdit,
  onClose,
  onChanged,
}: {
  code: Code;
  manual: ManualCell | null;
  beforeAuto: boolean;
  emp: EmployeeMonth;
  date: string;
  cell: DayCell;
  today: string;
  isHr: boolean;
  canEdit: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const a = cell.attendance;
  const c = cell.correction;
  // Jenis koreksi mengikuti absen yang ada; absen lengkap atau yang sudah dikoreksi tidak bisa diubah di sini
  // Sebelum hitung otomatis tidak dikoreksi di sini: diisi lewat baris Isi manual
  const type: 'CLOCK_OUT' | 'BOTH' | null = c || date > today || beforeAuto ? null : !a?.clockInTime ? 'BOTH' : !a.clockOutTime ? 'CLOCK_OUT' : null;
  const [form, setForm] = useState({ clockIn: '', clockOut: '', witness: '', reason: '' });
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value });

  async function run(fn: () => Promise<unknown>) {
    setSaving(true);
    setError(null);
    try {
      await fn();
      onChanged();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { employeeId: emp.id, date, type, clockOut: form.clockOut, reason: form.reason, witness: form.witness, ...(type === 'BOTH' && { clockIn: form.clockIn }) };
    run(() => apiFetch('/attendance-corrections', { method: 'POST', body: JSON.stringify(body) }));
  };
  const decide = (decision: 'APPROVED' | 'REJECTED') => {
    if (decision === 'REJECTED' && !note.trim()) return setError('Tulis alasan penolakan untuk pengaju.');
    run(() => apiFetch(`/attendance-corrections/${c!.id}/decision`, { method: 'POST', body: JSON.stringify({ decision, note }) }));
  };

  return (
    <Dialog wide title={`${emp.fullName} · ${dayLabel(date)}`} onClose={() => !saving && onClose()}>
      <div className="space-y-4 text-sm">
        <p>
          <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${CODES[code][2]}`}>{CODES[code][1]}</span>
          {cell.awayOutlet && <span className="ml-2 text-slate-700">{cell.awayOutlet}</span>}
          {beforeAuto && (
            <span className="ml-2 text-xs text-slate-600">
              {[manual ? 'isian manual' : null, manual && manualText(manual), isHr ? 'ubah lewat baris kuning Isi manual' : null].filter(Boolean).join(', ')}
            </span>
          )}
          {date > today && !beforeAuto && <span className="ml-2 text-xs text-slate-600">Klik tanggalnya di kepala tabel untuk menugaskan ke outlet lain.</span>}
        </p>

        {a && (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
            <div><dt className="text-xs text-slate-500">Masuk</dt><dd className="font-mono text-slate-900">{hhmm(a.clockInTime)}</dd></div>
            <div><dt className="text-xs text-slate-500">Pulang</dt><dd className="font-mono text-slate-900">{hhmm(a.clockOutTime)}</dd></div>
            <div><dt className="text-xs text-slate-500">Telat masuk</dt><dd className={a.lateMinutes > 0 ? 'text-amber-800' : 'text-slate-900'}>{a.lateMinutes > 0 ? `${a.lateMinutes} mnt` : '–'}</dd></div>
            <div><dt className="text-xs text-slate-500">Cabang</dt><dd className="text-slate-900">{a.outlet.name}</dd></div>
            <div className="col-span-2 sm:col-span-4">
              <dt className="text-xs text-slate-500">Istirahat (batas {a.outlet.breakLimitMins} mnt)</dt>
              <dd className="text-slate-900">
                {a.breakDay
                  ? a.breakDay.breaks.map((b) => `${b.start}–${b.end ?? 'sedang'} (${b.minutes} mnt)`).join(', ')
                  : '–'}
                {a.breakDay && a.breakDay.lateMinutes > 0 && (
                  <span className={a.breakDay.penalty > 0 ? ' text-rose-700' : ' text-slate-500'}>
                    {' '}· telat {a.breakDay.lateMinutes} mnt, {a.breakDay.penalty > 0 ? `denda ${rupiah(a.breakDay.penalty)}` : 'masuk toleransi'}
                  </span>
                )}
              </dd>
            </div>
            <div className="col-span-2 sm:col-span-4">
              <dt className="mb-1 text-xs text-slate-500">Foto tiap aktivitas</dt>
              <dd>
                <ActivityPhotos row={a} name={emp.fullName} size="lg" />
              </dd>
            </div>
            {flagsOf(a.flags, a.isGuest).length > 0 && (
              <div className="col-span-2 flex flex-wrap gap-1 sm:col-span-4">
                {flagsOf(a.flags, a.isGuest).map((f) => (
                  <span key={f} className={flagClass(f)}>{flagLabel(f)}</span>
                ))}
              </div>
            )}
          </dl>
        )}

        {c && (
          <div className={`rounded-lg border p-3 ${c.status === 'PENDING' ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}>
            <p className="font-medium text-slate-900">
              {c.status === 'PENDING' ? 'Koreksi menunggu persetujuan HR' : 'Sudah dikoreksi'} · {TYPE_LABEL[c.type]}
            </p>
            <p className="text-slate-700">
              {c.clockIn ? `${c.clockIn} – ${c.clockOut}` : `Pulang ${c.clockOut}`} · {c.reason}
            </p>
            {c.status === 'PENDING' && isHr && (
              <div className="mt-3 space-y-2">
                <label className="block space-y-1">
                  <span className="text-slate-700">Catatan (wajib bila ditolak)</span>
                  <textarea maxLength={500} rows={2} value={note} onChange={(e) => setNote(e.target.value)} className="input" />
                </label>
                <div className="flex justify-end gap-2">
                  <button type="button" disabled={saving} onClick={() => decide('REJECTED')} className="btn btn-danger px-4">Tolak</button>
                  <button type="button" disabled={saving} onClick={() => decide('APPROVED')} className="btn btn-primary px-4">
                    {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Setujui
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {canEdit && type && (
          <form onSubmit={submit} className="space-y-3 border-t border-slate-100 pt-3">
            <p className="font-medium text-slate-900">Ubah absen · {TYPE_LABEL[type]}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {type === 'BOTH' && (
                <label className="block space-y-1">
                  <span className="text-slate-700">Jam masuk sebenarnya</span>
                  <input required type="time" value={form.clockIn} onChange={set('clockIn')} className="input" />
                </label>
              )}
              <label className="block space-y-1">
                <span className="text-slate-700">Jam pulang sebenarnya</span>
                <input required type="time" value={form.clockOut} onChange={set('clockOut')} className="input" />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-700">Saksi (opsional)</span>
                <input maxLength={100} value={form.witness} onChange={set('witness')} className="input" />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-slate-700">Alasan</span>
              <textarea required maxLength={500} rows={2} value={form.reason} onChange={set('reason')} className="input" />
            </label>
            <p className="text-xs text-slate-500">
              {isHr ? 'Perubahan langsung berlaku dan tercatat atas nama Anda.' : 'Perubahan dikirim ke HR untuk disetujui.'} Tanggal yang gajinya
              sudah final tidak bisa diubah. Jam pulang lebih awal dari jam masuk dianggap lewat tengah malam.
            </p>
            <div className="flex justify-end">
              <button type="submit" disabled={saving} className="btn btn-primary px-4">
                {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                {isHr ? 'Simpan' : 'Kirim ke HR'}
              </button>
            </div>
          </form>
        )}

        {error && <p role="alert" className="alert-error">{error}</p>}
      </div>
    </Dialog>
  );
}
