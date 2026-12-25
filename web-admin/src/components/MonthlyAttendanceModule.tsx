'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Loader2, Plus, RefreshCw } from 'lucide-react';
import { outletTint } from '@/components/OutletCard';
import { BAR, PageHead } from '@/components/ModulePage';
import { apiFetch } from '@/lib/api';
import ActivityPhotos, { WithActivityPhotos } from '@/components/ActivityPhotos';
import BreakRecapModule from '@/components/BreakRecapModule';
import { getSessionUser } from '@/lib/auth';
import Dialog from '@/components/Dialog';
import LeaveDialog from '@/components/LeaveDialog';
import { flagClass, flagLabel, flagsOf } from '@/lib/attendanceFlags';
import { MANUAL_REASONS, type ManualReason } from '@/lib/manualReasons';
import { periodRange, runningMonth, shiftMonth, type PayFilterProps } from '@/lib/payFilter';
import { REQUEST_TYPE_LABEL, canManageLeave, type RequestType } from '@/lib/requests';
import { todayYmd } from '@/lib/ymd';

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

type ManualKind = 'HADIR' | 'TELAT' | 'ALPA' | 'OFF';
interface ManualDay {
  kind: ManualKind;
  lateMinutes: number;
  breakStart?: string | null;
  breakEnd?: string | null;
  // Diperintah tidak istirahat: jam lembur tunai
  skipBreakHours?: number | null;
  clockIn?: string | null;
  clockOut?: string | null;
  // Kosong = isian lama, sebelum alasan dicatat
  reason?: ManualReason | null;
  enteredBy?: string;
  updatedAt?: string;
}

interface DayCell {
  kind: Kind | null;
  manual: { kind: ManualKind; lateMinutes: number } | null;
  attendance: DayAttendance | null;
  correction: DayCorrection | null;
  // Nama cabang tempat bertugas hari itu, bila bukan cabang ini
  awayOutlet?: string | null;
  // Pengajuan off, cuti, izin, atau sakit yang belum disetujui
  pendingLeave?: RequestType | null;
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

interface ManualGrid {
  employees: { id: string; fullName: string; joinDate: string; position: string | null; lockedDates: string[] }[];
  entries: (ManualDay & { employeeId: string; date: string })[];
}
interface Breaks {
  rows: { employeeId: string; date: string; lateMinutes: number }[];
  summary: { employeeId: string; lateMinutes: number; penalty: number }[];
}
interface Outlet {
  id: string;
  name: string;
  kind?: string;
  payrollCutoffDay: number;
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
  P: ['?', 'Pengajuan belum disetujui', 'bg-[repeating-linear-gradient(45deg,#ddd6fe_0_4px,#fff_4px_8px)] text-violet-900'],
  J: ['', 'Jadwal masuk', 'bg-slate-200'],
  K: ['', 'Belum diisi', 'border border-dashed border-slate-500 bg-white'],
  N: ['', 'Tidak ada jadwal', ''],
} as const;
type Code = keyof typeof CODES;
const MANUAL_TONE = 'bg-cyan-300 text-ink';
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
const ORDER = Object.keys(CODES) as Code[];
const TOTALS: [string, Code[]][] = [
  ['Hadir', ['H', 'T']],
  ['Telat', ['T']],
  ['Alpa', ['A']],
];
const LEAVE_CODES: Code[] = ['C', 'I', 'S'];

// Sama dengan @Roles PUT /schedules di backend
const ASSIGNERS = ['SUPER_ADMIN', 'HR_ADMIN', 'AREA_MANAGER', 'STORE_MANAGER'];

const TYPE_LABEL = { CLOCK_OUT: 'Lupa absen pulang', BOTH: 'Lupa absen masuk & pulang' };
const hhmm = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(iso)) : '–';
const inputTime = (iso: string | null | undefined) => (iso ? hhmm(iso).replace('.', ':') : '');
const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
const utc = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const dateFmt = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('id-ID', { ...o, timeZone: 'UTC' });
  return (ymd: string) => f.format(utc(ymd));
};
const dayLabel = dateFmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortDay = dateFmt({ weekday: 'long', day: 'numeric', month: 'short' });
const fullDate = dateFmt({ day: 'numeric', month: 'short', year: 'numeric' });
const weekday = dateFmt({ weekday: 'narrow' });
const keyOf = (employeeId: string, date: string) => `${employeeId}|${date}`;
type Target = [EmployeeMonth, string];

/** Kode satu hari dari absen, isian manual dan jadwal. */
function dayCode(cell: DayCell | undefined, manual: ManualDay | null, d: string, autoStart: string | null, joinDate: string): Code {
  const byKind = cell?.kind ? CODE_OF[cell.kind] : 'N';
  // Cuti, izin, dan sakit yang disetujui tetap berlaku di atas isian alpa
  if (manual) return LEAVE_CODES.includes(byKind) ? byKind : CODE_OF[manual.kind];
  if (autoStart && d < autoStart) return d < joinDate ? 'N' : 'K';
  if (cell?.awayOutlet && cell.kind !== 'HADIR' && cell.kind !== 'TELAT') return 'B';
  if (cell?.pendingLeave && (byKind === 'J' || byKind === 'N')) return 'P';
  return byKind;
}

/** Sebab satu hari tidak bisa diisi manual; null = bisa. */
function dayLock(info: ManualGrid['employees'][number] | undefined, d: string) {
  if (!info) return 'Isian manual tidak tersedia untuk karyawan ini.';
  if (d < info.joinDate) return 'Karyawan belum bergabung di tanggal ini.';
  return info.lockedDates.includes(d) ? 'Gaji periode ini sudah final, jadi tidak bisa diedit.' : null;
}

/**
 * Satu periode gaji per cabang dalam satu tabel: absen, isian manual, dan jadwal hari mendatang, dengan
 * istirahat yang lewat batas. Klik kotak untuk rincian dan edit, tanggal untuk daftar hari itu.
 */
export default function MonthlyAttendanceModule({ filter, onFilter, onLeaveAdded }: PayFilterProps & { onLeaveAdded: () => void }) {
  const role = getSessionUser()?.role ?? '';
  const isHr = role === 'SUPER_ADMIN' || role === 'HR_ADMIN';
  const [outlets, setOutlets] = useState<Outlet[] | null>(null);
  const [data, setData] = useState<MonthData | null>(null);
  const [grid, setGrid] = useState<ManualGrid | null>(null);
  const [breaks, setBreaks] = useState<Breaks | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<{ cells: Target[]; anchor: DOMRect | null } | null>(null);
  const [openDate, setOpenDate] = useState<string | null>(null);
  // Rincian istirahat: '' = semua karyawan
  const [breakOf, setBreakOf] = useState<string | null>(null);
  const [addingLeave, setAddingLeave] = useState(false);
  const [settingStart, setSettingStart] = useState(false);

  useEffect(() => {
    apiFetch<Outlet[]>('/outlets')
      .then(setOutlets)
      .catch((e) => setError((e as Error).message));
  }, []);

  // Tabel ini selalu satu outlet; "Semua outlet" di tab lain berarti outlet pertama di sini
  const outlet = outlets?.find((o) => o.id === filter.outletId) ?? outlets?.[0];
  const outletId = outlet?.id ?? '';
  const cutoff = outlet?.payrollCutoffDay ?? 31;
  const running = runningMonth(todayYmd(), cutoff);
  const month = filter.month ?? running;

  const fetchAll = useCallback(async () => {
    const q = `outletId=${outletId}&by=period&month=${month}`;
    const [y, m] = month.split('-').map(Number);
    return Promise.all([
      apiFetch<MonthData>(`/attendance/admin/monthly?${q}`),
      // Akses isian manual atau rekap istirahat bisa dicabut dari peran; tabel tetap tampil
      apiFetch<ManualGrid>(`/attendance-manual?${q}`).catch(() => null),
      apiFetch<Breaks>(`/break-recap?outletId=${outletId}&year=${y}&month=${m}`).catch(() => null),
    ]);
  }, [outletId, month]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [d, g, b] = await fetchAll();
      setData(d);
      setGrid(g);
      setBreaks(b);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [fetchAll]);

  useEffect(() => {
    if (!outletId) return;
    let stale = false;
    setData(null);
    setGrid(null);
    setBreaks(null);
    setError(null);
    fetchAll()
      .then(([d, g, b]) => {
        if (stale) return;
        setData(d);
        setGrid(g);
        setBreaks(b);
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
  const infoOf = useMemo(() => new Map((grid?.employees ?? []).map((e) => [e.id, e])), [grid]);
  const saved = useMemo(() => new Map((grid?.entries ?? []).map((e) => [keyOf(e.employeeId, e.date), e as ManualDay])), [grid]);
  const manualOf = (emp: EmployeeMonth, d: string): ManualDay | null => saved.get(keyOf(emp.id, d)) ?? emp.days[d]?.manual ?? null;
  const breakLate = useMemo(() => {
    const out = new Map<string, number>();
    for (const r of breaks?.rows ?? []) out.set(keyOf(r.employeeId, r.date), (out.get(keyOf(r.employeeId, r.date)) ?? 0) + r.lateMinutes);
    return out;
  }, [breaks]);
  const fineOf = useMemo(() => new Map((breaks?.summary ?? []).map((x) => [x.employeeId, x])), [breaks]);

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

  const codeOf = (emp: EmployeeMonth, d: string) => dayCode(emp.days[d], manualOf(emp, d), d, autoStart, infoOf.get(emp.id)?.joinDate ?? '');
  const lockReason = (emp: EmployeeMonth, d: string) => dayLock(infoOf.get(emp.id), d);

  const days = data?.days ?? [];
  const today = data?.today ?? todayYmd();
  const total = (codes: Code[], emp?: EmployeeMonth) =>
    (emp ? [emp] : people).reduce((n, e) => n + days.filter((d) => codes.includes(codeOf(e, d))).length, 0);
  const empty = total(['K']);
  const emptyCells = (list: EmployeeMonth[], dates: string[]) =>
    !isHr ? [] : list.flatMap((e) => dates.filter((d) => d < today && codeOf(e, d) === 'K' && !lockReason(e, d)).map((d): Target => [e, d]));
  const fine = (breaks?.summary ?? []).reduce((n, x) => ({ late: n.late + x.lateMinutes, penalty: n.penalty + x.penalty }), { late: 0, penalty: 0 });
  const used = new Set(people.flatMap((e) => days.map((d) => codeOf(e, d))));
  const anyManual = people.some((e) => days.some((d) => manualOf(e, d)));
  const anyPending = people.some((e) => days.some((d) => e.days[d]?.correction?.status === 'PENDING'));

  const rangeText = (m: string) => {
    const { start, end } = periodRange(m, cutoff);
    return `${fullDate(start)} sampai ${fullDate(end)}`;
  };
  const months = Array.from({ length: 14 }, (_, i) => shiftMonth(running, 1 - i));
  if (!months.includes(month)) months.push(month);
  const setMonth = (m: string) => onFilter({ month: m });

  function exportCsv() {
    const header = ['Nama', 'Jabatan', ...days, 'Hadir', 'Telat', 'Alpa', 'Off', 'Cuti, izin, sakit', 'Istirahat lewat (mnt)', 'Denda istirahat'];
    const lines = people.map((e) => [
      e.fullName,
      e.position?.title ?? '',
      ...days.map((d) => {
        const late = breakLate.get(keyOf(e.id, d));
        return [CODES[codeOf(e, d)][1], manualOf(e, d) && 'manual', late && `istirahat +${late}`].filter(Boolean).join(', ');
      }),
      ...TOTALS.map(([, codes]) => total(codes, e)),
      total(['O'], e),
      total(LEAVE_CODES, e),
      fineOf.get(e.id)?.lateMinutes ?? 0,
      fineOf.get(e.id)?.penalty ?? 0,
    ]);
    const csv = [header, ...lines].map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `kehadiran-${days[0]}-${days[days.length - 1]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const stats: [string, React.ReactNode][] = [
    ...TOTALS.map(([label, codes]): [string, number] => [label, total(codes)]),
    ...(empty ? [['Belum diisi', empty] as [string, number]] : []),
    ...(breaks
      ? ([
          ['Istirahat lewat', `${fine.late} mnt`],
          [
            'Denda istirahat',
            <button key="fine" type="button" onClick={() => setBreakOf('')} className="underline decoration-white/50 underline-offset-4 hover:decoration-white">
              {rupiah(fine.penalty)}
            </button>,
          ],
        ] as [string, React.ReactNode][])
      : []),
  ];

  return (
    <div className="-m-4 text-sm sm:-m-6 lg:flex lg:h-[calc(100%+3rem)] lg:flex-col">
      <div className={BAR}>
        <div className="flex w-full gap-1 sm:w-auto">
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} className="btn btn-secondary px-2.5" aria-label="Periode sebelumnya">
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
          <select aria-label="Rentang tanggal" value={month} onChange={(e) => setMonth(e.target.value)} disabled={!outlet} className="input flex-1 font-medium sm:w-72">
            {months.map((m) => (
              <option key={m} value={m}>{rangeText(m)}</option>
            ))}
          </select>
          <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month > running} className="btn btn-secondary px-2.5" aria-label="Periode berikutnya">
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
        {outlets && outlets.length > 1 && (
          <select aria-label="Outlet" value={outletId} onChange={(e) => onFilter({ outletId: e.target.value })} className="input font-medium sm:w-auto sm:min-w-[20rem]">
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        )}
        <div className="flex gap-2 sm:ml-auto">
          <button type="button" onClick={load} disabled={loading || !data} className="btn btn-secondary px-2.5" aria-label="Muat ulang" title="Muat ulang">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden />
          </button>
          <button type="button" onClick={exportCsv} disabled={!people.length} className="btn btn-secondary">
            <Download className="h-4 w-4" aria-hidden /> Unduh rekap
          </button>
          {canManageLeave(role) && (
            <button type="button" onClick={() => setAddingLeave(true)} className="btn btn-primary">
              <Plus className="h-4 w-4" aria-hidden /> Tambah libur
            </button>
          )}
        </div>
      </div>

      {addingLeave && (
        <LeaveDialog
          outletId={outletId}
          onClose={() => setAddingLeave(false)}
          onSaved={(text) => {
            setAddingLeave(false);
            setNotice(text);
            load();
            onLeaveAdded();
          }}
        />
      )}
      {data && outlet && (
        <PageHead
          className="shrink-0"
          tint={outletTint(outlet.name)}
          title={outlet.name}
          subtitle={`${people.length} karyawan${days.includes(today) ? `, hari ini ${shortDay(today)}` : ''}`}
          figures={stats}
        />
      )}

      {error && <p role="alert" className="alert-error mx-4 mt-3 shrink-0 sm:mx-8">{error}</p>}
      {notice && <p role="status" className="alert-success mx-4 mt-3 shrink-0 sm:mx-8">{notice}</p>}

      <div className="min-w-0 overflow-x-auto bg-canvas lg:min-h-0 lg:flex-1 lg:overflow-auto">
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
                {breaks && <col className="w-20" />}
              </colgroup>
              <thead className="sticky top-0 z-20 bg-canvas">
                <tr className="text-xs text-slate-700">
                  <th scope="col" className="sticky left-0 z-10 border-b-2 border-ink bg-canvas py-1.5 pl-4 text-left font-medium sm:pl-8">Karyawan</th>
                  {days.map((d) => (
                    <th key={d} scope="col" className="border-b-2 border-ink p-0 font-medium">
                      <button
                        type="button"
                        onClick={() => setOpenDate(d)}
                        aria-label={`Daftar karyawan ${dayLabel(d)}`}
                        className={`w-full py-1.5 ${d === today ? 'bg-ink text-white' : utc(d).getUTCDay() === 0 ? 'text-rose-700 hover:bg-slate-200' : 'hover:bg-slate-200'}`}
                      >
                        <span className="block text-[11px] leading-3">{weekday(d)}</span>
                        {Number(d.slice(8))}
                      </button>
                    </th>
                  ))}
                  {TOTALS.map(([h]) => (
                    <th key={h} scope="col" className="border-b-2 border-ink font-medium">{h}</th>
                  ))}
                  {breaks && <th scope="col" className="border-b-2 border-ink pr-3 text-right font-medium leading-tight">Denda istirahat</th>}
                </tr>
              </thead>
              <tbody>
                {people.map((emp) => {
                  const blanks = emptyCells([emp], days);
                  const crewFine = fineOf.get(emp.id);
                  return (
                    <tr key={emp.id} className="group">
                      <th scope="row" className="sticky left-0 z-10 border-b border-slate-200 bg-canvas py-1.5 pl-4 pr-2 text-left font-normal group-hover:bg-slate-100 sm:pl-8">
                        {blanks.length ? (
                          <button
                            type="button"
                            onClick={(e) => setOpen({ cells: blanks, anchor: e.currentTarget.getBoundingClientRect() })}
                            title={`Isi ${blanks.length} tanggal yang kosong`}
                            aria-label={`${emp.fullName}, isi ${blanks.length} tanggal yang kosong`}
                            className="block max-w-full truncate font-semibold text-slate-900 underline decoration-slate-400 underline-offset-4 hover:decoration-slate-900"
                          >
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
                        const manual = manualOf(emp, d);
                        const late = breakLate.get(keyOf(emp.id, d)) ?? 0;
                        const pending = cell?.correction?.status === 'PENDING';
                        const info = [
                          name,
                          code === 'P' && REQUEST_TYPE_LABEL[cell.pendingLeave!],
                          manual && 'diisi manual',
                          late > 0 && `istirahat lewat ${late} menit`,
                          cell?.awayOutlet,
                          pending && 'koreksi menunggu HR',
                        ].filter(Boolean).join(', ');
                        const selected = open?.cells.length === 1 && open.cells[0][0].id === emp.id && open.cells[0][1] === d;
                        return (
                          <td key={d} className="border-b border-slate-200 p-px group-hover:bg-slate-100">
                            <button
                              type="button"
                              disabled={!cell && !manual}
                              onClick={(e) => setOpen({ cells: [[emp, d]], anchor: e.currentTarget.getBoundingClientRect() })}
                              title={info}
                              aria-label={`${emp.fullName}, ${dayLabel(d)}: ${info}`}
                              className={`flex h-8 w-full flex-col items-center justify-center overflow-hidden rounded text-xs font-bold leading-3 hover:ring-2 hover:ring-ink disabled:hover:ring-0 ${
                                manual ? `${MANUAL_TONE} ${code === 'A' ? 'text-rose-800' : ''}` : tone
                              } ${selected ? 'ring-2 ring-ink' : pending ? 'ring-[3px] ring-inset ring-orange-500' : ''}`}
                            >
                              {letter}
                              {late > 0 && <span className={`text-[11px] leading-[10px] ${manual ? 'text-rose-800' : 'text-rose-700'}`}>+{late}</span>}
                            </button>
                          </td>
                        );
                      })}
                      {TOTALS.map(([h, codes]) => {
                        const n = total(codes, emp);
                        return (
                          <td key={h} className={`border-b border-slate-200 font-semibold group-hover:bg-slate-100 ${h === 'Alpa' && n ? 'text-rose-700' : n ? 'text-slate-900' : 'text-slate-500'}`}>{n || '-'}</td>
                        );
                      })}
                      {breaks && (
                        <td className="border-b border-slate-200 pr-3 text-right group-hover:bg-slate-100">
                          {crewFine ? (
                            <button
                              type="button"
                              onClick={() => setBreakOf(emp.id)}
                              aria-label={`Rincian istirahat ${emp.fullName}`}
                              className={`py-1.5 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900 ${crewFine.penalty ? 'font-semibold text-rose-700' : 'text-slate-700'}`}
                            >
                              {crewFine.penalty.toLocaleString('id-ID')}
                            </button>
                          ) : (
                            <span className="text-slate-500">-</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="sticky left-0 flex max-w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-4 text-xs text-slate-700 sm:px-8">
              {ORDER.filter((c) => c !== 'N' && used.has(c)).map((c) => (
                <span key={c} className="flex items-center gap-1.5">
                  <span className={`inline-flex h-5 w-5 items-center justify-center rounded font-bold ${CODES[c][2]}`} aria-hidden>{CODES[c][0]}</span>
                  {CODES[c][1]}
                </span>
              ))}
              {anyManual && <span className="flex items-center gap-1.5"><span className={`h-5 w-5 rounded ${MANUAL_TONE}`} aria-hidden /> Diisi manual</span>}
              {fine.late > 0 && <span className="flex items-center gap-1.5"><b className="text-rose-700">+12</b> Istirahat lewat 12 menit</span>}
              {anyPending && <span className="flex items-center gap-1.5"><span className="h-5 w-5 rounded ring-[3px] ring-inset ring-orange-500" aria-hidden /> Koreksi menunggu HR</span>}
              {isHr && (
                <button type="button" onClick={() => setSettingStart(true)} className="ml-auto underline underline-offset-4 hover:text-slate-900">
                  {autoStart ? `Absen dihitung sejak ${fullDate(autoStart)}` : 'Atur tanggal mulai absen'}
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {open && data && (
        <DayDialog
          key={open.cells.map(([e, d]) => keyOf(e.id, d)).join()}
          outletId={outletId}
          cells={open.cells}
          anchor={open.anchor}
          code={codeOf(...open.cells[0])}
          manual={manualOf(...open.cells[0])}
          today={today}
          isHr={isHr}
          canCorrect={isHr || role === 'STORE_MANAGER'}
          locked={isHr ? lockReason(...open.cells[0]) : null}
          onClose={() => setOpen(null)}
          onChanged={(text) => {
            setOpen(null);
            setNotice(text);
            load();
          }}
        />
      )}
      {openDate && data && (
        <DateDialog
          date={openDate}
          groups={ORDER.map((c) => [c, people.filter((e) => codeOf(e, openDate) === c)] as [Code, EmployeeMonth[]]).filter(([, l]) => l.length)}
          outlets={ASSIGNERS.includes(role) && outlet?.kind !== 'KANTOR' && openDate >= today ? (outlets ?? []).filter((o) => o.id !== outletId) : []}
          blanks={emptyCells(people, [openDate]).length}
          onFill={() => {
            setOpen({ cells: emptyCells(people, [openDate]), anchor: null });
            setOpenDate(null);
          }}
          onClose={() => setOpenDate(null)}
          onSaved={() => {
            setOpenDate(null);
            load();
          }}
        />
      )}
      {breakOf !== null && (
        <Dialog
          wide="full"
          title={`Rincian istirahat, ${rangeText(month)}`}
          onClose={() => {
            // Istirahat bisa diubah di dalamnya
            setBreakOf(null);
            load();
          }}
        >
          <BreakRecapModule fixed={{ outletId, month, employeeId: breakOf || undefined }} />
        </Dialog>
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

/** Rincian dan edit satu hari milik satu karyawan, dibuka dari luar tabel Kehadiran (dialog Ubah gaji). Khusus HR. */
export function EmployeeDayDialog({ outletId, month, employee, date, onClose, onChanged }: { outletId: string; month: string; employee: { id: string; fullName: string; nik: string }; date: string; onClose: () => void; onChanged: (notice: string) => void }) {
  const [loaded, setLoaded] = useState<[MonthData, ManualGrid] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const q = `outletId=${outletId}&by=period&month=${month}`;
    Promise.all([apiFetch<MonthData>(`/attendance/admin/monthly?${q}`), apiFetch<ManualGrid>(`/attendance-manual?${q}`)])
      .then(setLoaded)
      .catch((e) => setError((e as Error).message));
  }, [outletId, month]);
  if (!loaded) {
    return (
      <Dialog title={`${employee.fullName}, ${dayLabel(date)}`} onClose={onClose}>
        {error ? <p role="alert" className="alert-error">{error}</p> : <p className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat absen hari ini…</p>}
        <div className="flex justify-end"><button type="button" onClick={onClose} className="btn btn-secondary px-4">Tutup</button></div>
      </Dialog>
    );
  }
  const [data, grid] = loaded;
  const emp = data.employees.find((e) => e.id === employee.id) ?? { ...employee, position: null, days: {} };
  const info = grid.employees.find((e) => e.id === employee.id);
  const manual = grid.entries.find((e) => e.employeeId === employee.id && e.date === date) ?? emp.days[date]?.manual ?? null;
  return (
    <DayDialog
      outletId={outletId}
      cells={[[emp, date]]}
      anchor={null}
      code={dayCode(emp.days[date], manual, date, data.autoStart ?? null, info?.joinDate ?? '')}
      manual={manual}
      today={data.today}
      isHr
      canCorrect
      locked={dayLock(info, date)}
      onClose={onClose}
      onChanged={onChanged}
    />
  );
}

/** Rincian satu hari dan formulir edit. Beberapa kotak sekaligus hanya untuk mengisi yang masih kosong. */
function DayDialog({
  outletId,
  cells,
  anchor,
  code,
  manual,
  today,
  isHr,
  canCorrect,
  locked,
  onClose,
  onChanged,
}: {
  outletId: string;
  cells: Target[];
  anchor: DOMRect | null;
  code: Code;
  manual: ManualDay | null;
  today: string;
  isHr: boolean;
  canCorrect: boolean;
  locked: string | null;
  onClose: () => void;
  onChanged: (notice: string) => void;
}) {
  const many = cells.length > 1;
  const [emp, date] = cells[0];
  const cell = many ? undefined : emp.days[date];
  const a = cell?.attendance ?? null;
  const c = cell?.correction ?? null;
  const past = date < today;
  const editable = isHr && past && !locked;
  // HR mengedit hari yang sudah lewat lewat isian manual; koreksi absen untuk Kepala Cabang dan absen hari ini
  const type: 'CLOCK_OUT' | 'BOTH' | null =
    !canCorrect || (isHr && past) || manual || c || code === 'K' || date > today ? null : !a?.clockInTime ? 'BOTH' : !a.clockOutTime ? 'CLOCK_OUT' : null;
  const [form, setForm] = useState({ clockIn: '', clockOut: '', witness: '', reason: '' });
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value });

  // Isian hanya menampung satu istirahat: ambil yang terlama
  const longest = a?.breakDay?.breaks.reduce((x, b) => (b.minutes > x.minutes ? b : x));
  const [day, setDay] = useState(() => ({
    kind: (manual?.kind ?? (code === 'T' ? 'TELAT' : code === 'A' ? 'ALPA' : code === 'O' ? 'OFF' : 'HADIR')) as ManualKind,
    lateMinutes: String((manual ? manual.lateMinutes : a?.lateMinutes) || ''),
    clockIn: (manual ? manual.clockIn : inputTime(a?.clockInTime)) ?? '',
    clockOut: (manual ? manual.clockOut : inputTime(a?.clockOutTime)) ?? '',
    breakStart: (manual ? manual.breakStart : longest?.start) ?? '',
    breakEnd: (manual ? manual.breakEnd : longest?.end) ?? '',
    skip: !!manual?.skipBreakHours,
    skipHours: String(manual?.skipBreakHours ?? 1),
    reason: (manual?.reason ?? '') as ManualReason | '',
  }));
  const patch = (p: Partial<typeof day>) => setDay((v) => ({ ...v, ...p }));
  const works = day.kind === 'HADIR' || day.kind === 'TELAT';

  async function run(fn: () => Promise<unknown>, text: string) {
    setSaving(true);
    setError(null);
    try {
      await fn();
      onChanged(text);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }
  const put = (entry: object) =>
    apiFetch('/attendance-manual', { method: 'PUT', body: JSON.stringify({ outletId, entries: cells.map(([e, d]) => ({ employeeId: e.id, date: d, ...entry })) }) });
  const saveDay = (e: React.FormEvent) => {
    e.preventDefault();
    const rest = works && !day.skip;
    run(
      () =>
        put({
          kind: day.kind,
          ...(day.kind === 'TELAT' && { lateMinutes: Number(day.lateMinutes) }),
          clockIn: (works && day.clockIn) || null,
          clockOut: (works && day.clockOut) || null,
          breakStart: (rest && day.breakStart) || null,
          breakEnd: (rest && day.breakEnd) || null,
          skipBreakHours: works && day.skip ? Number(day.skipHours) : null,
          reason: day.reason,
        }),
      many ? `${cells.length} isian tersimpan.` : `${emp.fullName}, ${fullDate(date)} tersimpan.`,
    );
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { employeeId: emp.id, date, type, clockOut: form.clockOut, reason: form.reason, witness: form.witness, ...(type === 'BOTH' && { clockIn: form.clockIn }) };
    run(() => apiFetch('/attendance-corrections', { method: 'POST', body: JSON.stringify(body) }), isHr ? 'Koreksi tersimpan.' : 'Koreksi dikirim ke HR.');
  };
  const decide = (decision: 'APPROVED' | 'REJECTED') => {
    if (decision === 'REJECTED' && !note.trim()) return setError('Tulis alasan penolakan untuk pengaju.');
    run(() => apiFetch(`/attendance-corrections/${c!.id}/decision`, { method: 'POST', body: JSON.stringify({ decision, note }) }), 'Keputusan tersimpan.');
  };

  const oneDate = cells.every(([, d]) => d === date);
  const title = !many ? emp.fullName : oneDate ? `Isi ${cells.length} karyawan` : emp.fullName;
  const subtitle = !many || oneDate ? dayLabel(date) : `Isi ${cells.length} tanggal yang kosong`;
  const time = (label: string, key: 'clockIn' | 'breakStart' | 'breakEnd' | 'clockOut') => (
    <label key={key} className="block">
      <span className="text-xs text-slate-700">{label}</span>
      <input
        type="time"
        value={day[key]}
        disabled={day.skip && key.startsWith('break')}
        onChange={(e) => patch({ [key]: e.target.value })}
        className="input mt-1 px-2 font-semibold tabular-nums [&::-webkit-calendar-picker-indicator]:hidden"
      />
    </label>
  );
  const facts = a && (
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
  );

  return (
    <Dialog
      title={`${title}, ${subtitle}`}
      anchor={anchor}
      onClose={() => !saving && onClose()}
      bar={
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-base font-bold">{title}</p>
            <p className="text-slate-200">{subtitle}</p>
          </div>
          <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-semibold ${manual ? MANUAL_TONE : CODES[code][2]} ${code === 'J' || code === 'K' || code === 'N' ? 'text-ink' : ''} ${code === 'N' ? 'bg-white' : ''}`}>
            {CODES[code][1]}
          </span>
        </div>
      }
    >
      {manual && !many && (
        <p>
          Diisi manual{manual.enteredBy && ` oleh ${manual.enteredBy}`}
          {manual.updatedAt && `, ${fullDate(manual.updatedAt.slice(0, 10))}`}
          {manual.reason && <>: <b className="font-semibold text-slate-900">{MANUAL_REASONS[manual.reason][0]}</b></>}.
          {!editable && works && [day.clockIn && ` Masuk ${day.clockIn}.`, day.breakStart && ` Istirahat ${day.breakStart} sampai ${day.breakEnd}.`, day.clockOut && ` Pulang ${day.clockOut}.`].filter(Boolean).join('')}
        </p>
      )}
      {cell?.awayOutlet && <p>Bertugas di {cell.awayOutlet}</p>}
      {cell?.pendingLeave && <p>Pengajuan {REQUEST_TYPE_LABEL[cell.pendingLeave]} menunggu persetujuan di menu Persetujuan.</p>}
      {facts &&
        (editable ? (
          <details>
            <summary className="cursor-pointer font-medium text-slate-900 underline underline-offset-4">
              Absen masuk {hhmm(a.clockInTime)}, pulang {hhmm(a.clockOutTime)}: lihat rincian dan foto
            </summary>
            <div className="pt-3">{facts}</div>
          </details>
        ) : (
          facts
        ))}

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

      {type && (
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
      {isHr && past && locked && <p className="font-medium text-slate-900">{locked}</p>}
      {isHr && date === today && !many && <p className="text-xs text-slate-600">Hari ini masih berjalan. Isian manual bisa dibuat mulai besok.</p>}
      {date > today && <p className="text-xs text-slate-600">Mengikuti jadwal dan pengajuan yang disetujui. Untuk menugaskan ke outlet lain, klik tanggalnya di atas tabel.</p>}

      {editable && (
        <form onSubmit={saveDay} className="space-y-3">
          <div role="group" aria-label="Status" className="grid grid-cols-4 gap-1.5">
            {(['HADIR', 'TELAT', 'ALPA', 'OFF'] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={day.kind === k}
                onClick={() => patch({ kind: k })}
                className={`min-h-11 rounded-md border font-semibold sm:min-h-9 ${day.kind === k ? 'border-ink bg-ink text-white' : 'border-slate-300 text-slate-900 hover:bg-slate-100'}`}
              >
                {CODES[CODE_OF[k]][1]}
              </button>
            ))}
          </div>
          {day.kind === 'TELAT' && (
            <label className="flex items-center gap-2">
              Telat
              <input required type="number" min={1} max={1440} value={day.lateMinutes} onChange={(e) => patch({ lateMinutes: e.target.value })} className="input w-20 font-semibold tabular-nums" />
              menit
            </label>
          )}
          {works && (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {time('Masuk', 'clockIn')}
                {time('Istirahat', 'breakStart')}
                {time('Kembali', 'breakEnd')}
                {time('Pulang', 'clockOut')}
              </div>
              {!manual && (a?.breakDay?.breaks.length ?? 0) > 1 && (
                <p className="text-xs text-slate-600">Hari ini ada {a!.breakDay!.breaks.length} istirahat. Isian manual memakai satu, diambil yang terlama.</p>
              )}
              <div className="flex min-h-9 flex-wrap items-center gap-2">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={day.skip} onChange={(e) => patch({ skip: e.target.checked })} className="h-4 w-4 accent-ink" />
                  Diperintah tidak istirahat
                </label>
                {day.skip && (
                  <label className="flex items-center gap-2">
                    lembur
                    <input required type="number" min={1} max={12} value={day.skipHours} onChange={(e) => patch({ skipHours: e.target.value })} className="input w-16 py-1 tabular-nums" />
                    jam
                  </label>
                )}
              </div>
            </>
          )}
          <fieldset>
            <legend className="mb-1.5 font-semibold text-slate-900">Kenapa diisi manual?</legend>
            <div className="space-y-1.5">
              {(Object.entries(MANUAL_REASONS) as [ManualReason, [string, string]][]).map(([id, [label, hint]]) => (
                <label key={id} className={`flex cursor-pointer gap-2.5 rounded-md border px-3 py-2 ${day.reason === id ? 'border-ink bg-cyan-300 text-ink' : 'border-slate-300 hover:bg-slate-50'}`}>
                  <input required type="radio" name="manual-reason" value={id} checked={day.reason === id} onChange={() => patch({ reason: id })} className="mt-0.5 h-4 w-4 shrink-0 accent-ink" />
                  <span>
                    <span className="font-semibold text-ink">{label}</span>
                    {hint && <span className="block text-xs">{hint}</span>}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {error && <p role="alert" className="alert-error">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {manual && !many && (
              <button type="button" disabled={saving} onClick={() => run(() => put({ kind: null }), 'Isian manual dihapus.')} className="btn btn-ghost mr-auto px-2 text-rose-700">
                Hapus isian manual
              </button>
            )}
            <button type="button" disabled={saving} onClick={onClose} className="btn btn-secondary px-4">Batal</button>
            <button type="submit" disabled={saving} className="btn btn-dark px-4">
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Simpan
            </button>
          </div>
        </form>
      )}
      {!editable && error && <p role="alert" className="alert-error">{error}</p>}
      {!editable && (
        <div className="flex justify-end">
          <button type="button" disabled={saving} onClick={onClose} className="btn btn-secondary px-4">Tutup</button>
        </div>
      )}
    </Dialog>
  );
}

/** Daftar karyawan satu tanggal; untuk hari ini dan mendatang kru bisa ditugaskan ke outlet lain. */
function DateDialog({ date, groups, outlets, blanks, onFill, onClose, onSaved }: { date: string; groups: [Code, EmployeeMonth[]][]; outlets: { id: string; name: string }[]; /** Jumlah karyawan yang belum diisi */ blanks: number; onFill: () => void; onClose: () => void; onSaved: () => void }) {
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
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={saving} className="btn btn-secondary px-4">Tutup</button>
        {blanks > 0 && <button type="button" onClick={onFill} className="btn btn-dark px-4">Isi {blanks} yang kosong</button>}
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
