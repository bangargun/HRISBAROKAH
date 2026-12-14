'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import ActivityPhotos, { WithActivityPhotos } from '@/components/ActivityPhotos';
import { getSessionUser } from '@/lib/auth';
import Dialog from '@/components/Dialog';
import { flagClass, flagLabel, flagsOf } from '@/lib/attendanceFlags';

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
  // Isian manual HR (tanggal sebelum absensi dihitung otomatis)
  manual?: { kind: string; lateMinutes: number } | null;
  attendance: DayAttendance | null;
  correction: DayCorrection | null;
}

interface EmployeeMonth {
  id: string;
  fullName: string;
  nik: string;
  position: { title: string } | null;
  days: Record<string, DayCell>;
}

interface MonthData {
  days: string[];
  today: string;
  autoStart?: string | null;
  employees: EmployeeMonth[];
}

// Kode, nama, dan warna sel
const KIND: Record<Kind, [string, string, string]> = {
  HADIR: ['H', 'Hadir', 'bg-emerald-100 text-emerald-900'],
  TELAT: ['T', 'Telat', 'bg-amber-100 text-amber-900'],
  MANGKIR: ['A', 'Alpa', 'bg-rose-100 text-rose-900'],
  CUTI_TAHUNAN: ['C', 'Cuti', 'bg-sky-100 text-sky-900'],
  CUTI_KHUSUS: ['C', 'Cuti khusus', 'bg-sky-100 text-sky-900'],
  IZIN: ['I', 'Izin', 'bg-violet-100 text-violet-900'],
  SAKIT: ['S', 'Sakit', 'bg-teal-100 text-teal-900'],
  OFF: ['L', 'Libur', 'bg-slate-100 text-slate-600'],
  BELUM: ['·', 'Belum lewat', 'text-slate-400'],
};
const LEGEND: Kind[] = ['HADIR', 'TELAT', 'MANGKIR', 'CUTI_TAHUNAN', 'IZIN', 'SAKIT', 'OFF'];

const TYPE_LABEL = { CLOCK_OUT: 'Lupa absen pulang', BOTH: 'Lupa absen masuk & pulang' };
const hhmm = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(iso)) : '–';
const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
const dayLabel = (ymd: string) =>
  new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${ymd}T00:00:00Z`));

function localMonth(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Rekap presensi sebulan per cabang. Klik sel untuk rincian hari dan mengubah absen (koreksi). */
export default function MonthlyAttendanceModule() {
  const role = getSessionUser()?.role;
  const isHr = role === 'SUPER_ADMIN' || role === 'HR_ADMIN';
  const canEdit = isHr || role === 'STORE_MANAGER';
  const [month, setMonth] = useState(localMonth());
  const [outletId, setOutletId] = useState('');
  const [outlets, setOutlets] = useState<{ id: string; name: string }[] | null>(null);
  const [data, setData] = useState<MonthData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<{ emp: EmployeeMonth; date: string } | null>(null);

  useEffect(() => {
    apiFetch<{ id: string; name: string }[]>('/outlets')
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

  const count = (emp: EmployeeMonth, ...kinds: Kind[]) => Object.values(emp.days).filter((d) => d.kind && kinds.includes(d.kind)).length;

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2">
            <span className="text-slate-600">Bulan</span>
            <input type="month" value={month} max={localMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} className="input w-auto py-1.5" />
          </label>
          {outlets && outlets.length > 1 && (
            <>
              <label className="sr-only" htmlFor="month-outlet">Cabang</label>
              <select id="month-outlet" value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input w-auto">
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

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
        {LEGEND.map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className={`inline-flex h-5 w-5 items-center justify-center rounded font-semibold ${KIND[k][2]}`}>{KIND[k][0]}</span>
            {KIND[k][1]}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-5 w-5 rounded ring-2 ring-inset ring-amber-400" /> Koreksi menunggu HR
        </span>
        <span>Kosong = jadwal belum disusun</span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-5 w-5 rounded border border-dashed border-slate-400" /> Isian manual
        </span>
      </div>
      {data?.autoStart && data.days[0] < data.autoStart && (
        <p className="text-xs text-slate-600">
          Absensi dihitung otomatis sejak {dayLabel(data.autoStart)}. Tanggal sebelumnya mengikuti tab Isian Manual.
        </p>
      )}

      {error && <p role="alert" className="alert-error">{error}</p>}

      <div className="card overflow-hidden p-0">
        {!data ? (
          <p className="flex items-center justify-center gap-2 p-10 text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat kehadiran…
          </p>
        ) : data.employees.length === 0 ? (
          <p className="p-10 text-center text-slate-600">Belum ada karyawan aktif di cabang ini.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="border-collapse text-left">
              <thead>
                <tr className="table-head">
                  <th scope="col" className="sticky left-0 z-10 min-w-[11rem] bg-slate-50 px-3 py-2">Karyawan</th>
                  {data.days.map((d) => (
                    <th key={d} scope="col" className={`w-8 px-0 py-2 text-center font-mono ${d === data.today ? 'text-slate-900' : ''}`}>
                      {Number(d.slice(8))}
                    </th>
                  ))}
                  {['Hadir', 'Telat', 'Alpa', 'C/I/S', 'Libur'].map((h) => (
                    <th key={h} scope="col" className="px-2 py-2 text-right">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50">
                    <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-normal">
                      <p className="font-medium text-slate-900">{emp.fullName}</p>
                      <p className="text-xs text-slate-500">{emp.position?.title ?? emp.nik}</p>
                    </th>
                    {data.days.map((d) => {
                      const cell = emp.days[d];
                      const k = cell.kind ? KIND[cell.kind] : null;
                      const pending = cell.correction?.status === 'PENDING';
                      return (
                        <td key={d} className="p-0.5">
                          <button
                            type="button"
                            onClick={() => setOpen({ emp, date: d })}
                            aria-label={`${emp.fullName}, ${dayLabel(d)}: ${k ? k[1] : 'jadwal belum disusun'}${pending ? ', koreksi menunggu' : ''}`}
                            className={`flex h-7 w-7 items-center justify-center rounded text-xs font-semibold hover:ring-2 hover:ring-slate-400 ${k?.[2] ?? 'text-slate-300'} ${pending ? 'ring-2 ring-inset ring-amber-400' : ''} ${cell.manual ? 'border border-dashed border-slate-500' : ''}`}
                          >
                            {k?.[0] ?? ''}
                          </button>
                        </td>
                      );
                    })}
                    {[count(emp, 'HADIR', 'TELAT'), count(emp, 'TELAT'), count(emp, 'MANGKIR'), count(emp, 'CUTI_TAHUNAN', 'CUTI_KHUSUS', 'IZIN', 'SAKIT'), count(emp, 'OFF')].map((n, i) => (
                      <td key={i} className={`px-2 py-2 text-right font-mono ${i === 2 && n > 0 ? 'font-semibold text-rose-700' : 'text-slate-800'}`}>{n}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {open && data && (
        <DayDialog
          emp={open.emp}
          date={open.date}
          cell={open.emp.days[open.date]}
          today={data.today}
          autoStart={data.autoStart ?? null}
          isHr={isHr}
          canEdit={canEdit}
          onClose={() => setOpen(null)}
          onChanged={() => {
            setOpen(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function DayDialog({
  emp,
  date,
  cell,
  today,
  autoStart,
  isHr,
  canEdit,
  onClose,
  onChanged,
}: {
  autoStart: string | null;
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
  // Sebelum hitung otomatis tidak dikoreksi di sini: diisi lewat tab Isian Manual
  const beforeAuto = !!autoStart && date < autoStart;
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
          <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${cell.kind ? KIND[cell.kind][2] : 'bg-slate-50 text-slate-500'}`}>
            {cell.kind ? KIND[cell.kind][1] : beforeAuto ? 'Belum diisi' : 'Jadwal belum disusun'}
          </span>
          {beforeAuto && (
            <span className="ml-2 text-xs text-slate-500">
              {cell.manual ? `isian manual${cell.manual.kind === 'TELAT' ? `, telat ${cell.manual.lateMinutes} mnt` : ''}` : ''} · ubah di tab Isian Manual
            </span>
          )}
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
