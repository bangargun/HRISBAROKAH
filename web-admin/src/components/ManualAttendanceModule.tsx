'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Banknote, CalendarClock, Coffee, Loader2, Save } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';

type ManualKind = 'HADIR' | 'TELAT' | 'ALPA' | 'OFF';
type Brush = ManualKind | 'BREAK' | 'SKIP' | 'CLEAR';

interface Cell {
  kind: ManualKind;
  lateMinutes: number;
  breakStart?: string | null;
  breakEnd?: string | null;
  // Diperintah tidak istirahat: jam lembur tunai
  skipBreakHours?: number | null;
}
interface Entry extends Cell {
  employeeId: string;
  date: string;
}
interface GridEmployee {
  id: string;
  fullName: string;
  joinDate: string;
  position: string | null;
  lockedDates: string[];
}
interface Grid {
  autoStart: string | null;
  days: string[];
  employees: GridEmployee[];
  entries: Entry[];
}

const KIND: Record<ManualKind, [string, string, string]> = {
  HADIR: ['H', 'Hadir', 'bg-emerald-100 text-emerald-900'],
  TELAT: ['T', 'Telat', 'bg-amber-100 text-amber-900'],
  ALPA: ['A', 'Alpa', 'bg-rose-100 text-rose-900'],
  OFF: ['O', 'Off', 'bg-slate-200 text-slate-700'],
};
const BRUSHES: Brush[] = ['HADIR', 'TELAT', 'ALPA', 'OFF', 'BREAK', 'SKIP', 'CLEAR'];
const worked = (v: Cell | null | undefined) => v?.kind === 'HADIR' || v?.kind === 'TELAT';

const key = (employeeId: string, date: string) => `${employeeId}|${date}`;
const longDate = (ymd: string) =>
  new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${ymd}T00:00:00Z`));
const weekday = (ymd: string) => new Intl.DateTimeFormat('id-ID', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${ymd}T00:00:00Z`));
function localMonth(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Isian absensi manual untuk tanggal sebelum aplikasi menghitung otomatis
 * (docs/superpowers/specs/2026-12-14-attendance-start-manual-design.md).
 */
export default function ManualAttendanceModule() {
  const role = getSessionUser()?.role;
  const canEdit = role === 'SUPER_ADMIN' || role === 'HR_ADMIN';
  const [outlets, setOutlets] = useState<{ id: string; name: string }[] | null>(null);
  const [outletId, setOutletId] = useState('');
  const [month, setMonth] = useState(localMonth());
  const [grid, setGrid] = useState<Grid | null>(null);
  // Perubahan yang belum disimpan: null = kosongkan sel
  const [changes, setChanges] = useState<Map<string, Cell | null>>(new Map());
  const [brush, setBrush] = useState<Brush>('HADIR');
  const [lateMinutes, setLateMinutes] = useState(15);
  const [breakStart, setBreakStart] = useState('14:00');
  const [breakEnd, setBreakEnd] = useState('15:00');
  const [skipHours, setSkipHours] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [startDraft, setStartDraft] = useState('');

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
    try {
      const g = await apiFetch<Grid>(`/attendance-manual?outletId=${outletId}&month=${month}`);
      setGrid(g);
      setStartDraft(g.autoStart ?? '');
      setChanges(new Map());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [outletId, month]);

  useEffect(() => {
    load();
  }, [load]);

  const saved = useMemo(() => new Map((grid?.entries ?? []).map((e) => [key(e.employeeId, e.date), e])), [grid]);
  const valueOf = (employeeId: string, date: string) => {
    const k = key(employeeId, date);
    return changes.has(k) ? changes.get(k) : saved.get(k) ?? null;
  };
  const editable = (emp: GridEmployee, date: string) => canEdit && date >= emp.joinDate && !emp.lockedDates.includes(date);

  const paint = (cells: [GridEmployee, string][]) => {
    if (!canEdit) return;
    setNotice(null);
    if (brush === 'BREAK' && (!breakStart !== !breakEnd || (breakStart && breakStart === breakEnd))) {
      setError('Isi jam mulai dan selesai istirahat yang berbeda, atau kosongkan keduanya untuk menghapus.');
      return;
    }
    setError(null);
    setChanges((prev) => {
      const next = new Map(prev);
      for (const [emp, date] of cells) {
        if (!editable(emp, date)) continue;
        const k = key(emp.id, date);
        const cur = next.has(k) ? next.get(k) : saved.get(k) ?? null;
        if (brush === 'BREAK') {
          // Jam istirahat hanya untuk hari Hadir/Telat; kedua jam kosong = hapus jam istirahat
          if (cur && worked(cur)) next.set(k, { ...cur, breakStart: breakStart || null, breakEnd: breakEnd || null, skipBreakHours: breakStart ? null : cur.skipBreakHours });
          continue;
        }
        if (brush === 'SKIP') {
          // Tanpa istirahat: jam istirahat dihapus; 0 jam = hapus tanda tanpa istirahat
          if (cur && worked(cur)) next.set(k, { ...cur, breakStart: skipHours ? null : cur.breakStart, breakEnd: skipHours ? null : cur.breakEnd, skipBreakHours: skipHours || null });
          continue;
        }
        if (brush === 'CLEAR') {
          next.set(k, null);
          continue;
        }
        const keepBreak = worked({ kind: brush, lateMinutes: 0 }) && worked(cur);
        next.set(k, {
          kind: brush,
          lateMinutes: brush === 'TELAT' ? lateMinutes : 0,
          breakStart: keepBreak ? cur?.breakStart ?? null : null,
          breakEnd: keepBreak ? cur?.breakEnd ?? null : null,
          skipBreakHours: keepBreak ? cur?.skipBreakHours ?? null : null,
        });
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
      setNotice(`${entries.length} isian tersimpan.`);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function saveStart(date: string | null) {
    setError(null);
    try {
      await apiFetch('/attendance-manual/start', { method: 'PUT', body: JSON.stringify({ date }) });
      setNotice(date ? `Absensi dihitung otomatis sejak ${longDate(date)}.` : 'Semua tanggal kini dihitung otomatis.');
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const autoStart = grid?.autoStart ?? null;

  return (
    <div className="space-y-4 text-sm">
      <section className="card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <CalendarClock className="mt-0.5 h-5 w-5 text-brand-600" aria-hidden />
          <div>
            <p className="font-semibold text-slate-900">
              {autoStart ? `Absensi dihitung otomatis sejak ${longDate(autoStart)}` : 'Semua tanggal dihitung otomatis'}
            </p>
            <p className="text-slate-600">
              {autoStart
                ? 'Tanggal sebelumnya tidak dihitung sistem: isi kehadirannya di tabel bawah. Karyawan baru tetap dihitung sejak tanggal bergabung.'
                : 'Atur tanggal mulai bila ada hari sebelum aplikasi dipakai yang perlu diisi manual.'}
            </p>
          </div>
        </div>
        {canEdit && (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (startDraft) saveStart(startDraft);
            }}
          >
            <label className="sr-only" htmlFor="auto-start">Tanggal mulai hitung otomatis</label>
            <input id="auto-start" type="date" value={startDraft} onChange={(e) => setStartDraft(e.target.value)} className="input w-auto py-1.5" />
            <button type="submit" className="btn btn-secondary" disabled={!startDraft || startDraft === autoStart}>Simpan tanggal</button>
            {autoStart && (
              <button type="button" className="btn btn-secondary" onClick={() => saveStart(null)}>Hapus</button>
            )}
          </form>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2">
          <span className="text-slate-600">Bulan</span>
          <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="input w-auto py-1.5" />
        </label>
        {outlets && outlets.length > 1 && (
          <>
            <label className="sr-only" htmlFor="manual-outlet">Cabang</label>
            <select id="manual-outlet" value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input w-auto">
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </>
        )}
      </div>

      {canEdit && grid && grid.days.length > 0 && (
        <div className="card flex flex-wrap items-center gap-2 py-3" role="group" aria-label="Isi sel dengan">
          <span className="text-slate-600">Isi dengan:</span>
          {BRUSHES.map((b) => (
            <button
              key={b}
              type="button"
              aria-pressed={brush === b}
              onClick={() => setBrush(b)}
              className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 ${brush === b ? 'border-slate-900 ring-2 ring-slate-900/10' : 'border-slate-200'}`}
            >
              {b === 'CLEAR' ? (
                <span>Kosongkan</span>
              ) : b === 'SKIP' ? (
                <>
                  <Banknote className="h-4 w-4 text-violet-700" aria-hidden />
                  Tanpa istirahat
                </>
              ) : b === 'BREAK' ? (
                <>
                  <Coffee className="h-4 w-4 text-sky-700" aria-hidden />
                  Istirahat
                </>
              ) : (
                <>
                  <span className={`inline-flex h-5 w-5 items-center justify-center rounded text-xs font-semibold ${KIND[b][2]}`}>{KIND[b][0]}</span>
                  {KIND[b][1]}
                </>
              )}
            </button>
          ))}
          {brush === 'TELAT' && (
            <label className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={1440}
                value={lateMinutes}
                onChange={(e) => setLateMinutes(Math.max(1, Math.min(1440, Number(e.target.value) || 1)))}
                className="input w-20 py-1.5"
              />
              menit
            </label>
          )}
          {brush === 'BREAK' && (
            <span className="flex items-center gap-1.5">
              <label className="sr-only" htmlFor="break-start">Mulai istirahat</label>
              <input id="break-start" type="time" value={breakStart} onChange={(e) => setBreakStart(e.target.value)} className="input w-28 py-1.5" />
              <span aria-hidden>–</span>
              <label className="sr-only" htmlFor="break-end">Selesai istirahat</label>
              <input id="break-end" type="time" value={breakEnd} onChange={(e) => setBreakEnd(e.target.value)} className="input w-28 py-1.5" />
            </span>
          )}
          {brush === 'SKIP' && (
            <label className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={12}
                value={skipHours}
                onChange={(e) => setSkipHours(Math.max(0, Math.min(12, Math.round(Number(e.target.value) || 0))))}
                className="input w-20 py-1.5"
              />
              jam lembur
            </label>
          )}
          <span className="text-xs text-slate-500">
            {brush === 'SKIP'
              ? 'Klik sel H/T: kru diperintah tidak istirahat, lembur per jam dibayar tunai kasir (tidak masuk gaji). Isi 0 jam lalu klik sel untuk menghapus.'
              : brush === 'BREAK'
              ? 'Klik sel H/T untuk memberi jam istirahat. Kosongkan kedua jam lalu klik sel untuk menghapusnya.'
              : 'Klik sel, tanggal (satu kolom) atau nama (satu baris).'}
          </span>
          <button type="button" onClick={save} disabled={!changes.size || saving} className="btn btn-primary ml-auto">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
            Simpan{changes.size ? ` (${changes.size})` : ''}
          </button>
        </div>
      )}

      {error && <p role="alert" className="alert-error">{error}</p>}
      {notice && <p role="status" className="text-emerald-700">{notice}</p>}

      <div className="card overflow-hidden p-0">
        {!grid ? (
          <p className="flex items-center justify-center gap-2 p-10 text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat…
          </p>
        ) : !autoStart ? (
          <p className="p-10 text-center text-slate-600">Belum ada tanggal yang perlu diisi manual.</p>
        ) : grid.days.length === 0 ? (
          <p className="p-10 text-center text-slate-600">Bulan ini sudah dihitung otomatis seluruhnya. Pilih bulan sebelum {longDate(autoStart)}.</p>
        ) : grid.employees.length === 0 ? (
          <p className="p-10 text-center text-slate-600">Belum ada karyawan di cabang ini.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="border-collapse text-left">
              <thead>
                <tr className="table-head">
                  <th scope="col" className="sticky left-0 z-10 min-w-[11rem] bg-slate-50 px-3 py-2">Karyawan</th>
                  {grid.days.map((d) => (
                    <th key={d} scope="col" className="px-0 py-1 text-center">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => paint(grid.employees.map((e) => [e, d]))}
                        className="w-8 rounded py-1 font-mono hover:bg-slate-200 disabled:hover:bg-transparent"
                        aria-label={`Isi semua karyawan tanggal ${longDate(d)}`}
                      >
                        <span className="block text-[10px] font-sans font-normal text-slate-500">{weekday(d)}</span>
                        {Number(d.slice(8))}
                      </button>
                    </th>
                  ))}
                  {['H', 'T', 'A', 'O'].map((h) => (
                    <th key={h} scope="col" className="px-2 py-2 text-right">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grid.employees.map((emp) => {
                  const values = grid.days.map((d) => valueOf(emp.id, d));
                  const n = (k: ManualKind) => values.filter((v) => v?.kind === k).length;
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50">
                      <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-normal">
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => paint(grid.days.map((d) => [emp, d]))}
                          className="text-left disabled:cursor-default"
                          aria-label={`Isi semua tanggal untuk ${emp.fullName}`}
                        >
                          <p className="font-medium text-slate-900">{emp.fullName}</p>
                          <p className="text-xs text-slate-500">{emp.position ?? ''}</p>
                        </button>
                      </th>
                      {grid.days.map((d, i) => {
                        const v = values[i];
                        const k = v ? KIND[v.kind] : null;
                        const pending = changes.has(key(emp.id, d));
                        const can = editable(emp, d);
                        const why = d < emp.joinDate ? 'belum bergabung' : emp.lockedDates.includes(d) ? 'gaji sudah final' : null;
                        const brk = v?.breakStart && v?.breakEnd ? `Istirahat ${v.breakStart}–${v.breakEnd}` : null;
                        const skip = v?.skipBreakHours ? `Tanpa istirahat ${v.skipBreakHours} jam` : null;
                        const info = [v?.kind === 'TELAT' ? `Telat ${v.lateMinutes} menit` : null, brk, skip].filter(Boolean).join(', ');
                        return (
                          <td key={d} className="p-0.5">
                            <button
                              type="button"
                              disabled={!can}
                              onClick={() => paint([[emp, d]])}
                              title={why ?? (info || undefined)}
                              aria-label={`${emp.fullName}, ${longDate(d)}: ${k ? k[1] : 'kosong'}${info ? `, ${info}` : ''}${why ? `, ${why}` : ''}`}
                              className={`relative flex h-7 w-7 items-center justify-center rounded text-xs font-semibold ${
                                why ? 'bg-slate-50 text-slate-300' : k ? k[2] : 'border border-dashed border-slate-200 text-slate-300'
                              } ${pending ? 'ring-2 ring-inset ring-brand-500' : ''} ${can ? 'hover:ring-2 hover:ring-slate-400' : ''}`}
                            >
                              {why ? '–' : k?.[0] ?? ''}
                              {!why && brk && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-sky-600" aria-hidden />}
                              {!why && skip && <span className="absolute bottom-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-violet-600" aria-hidden />}
                            </button>
                          </td>
                        );
                      })}
                      {(['HADIR', 'TELAT', 'ALPA', 'OFF'] as ManualKind[]).map((k) => (
                        <td key={k} className="px-2 py-2 text-right font-mono text-slate-800">{n(k)}</td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {grid && autoStart && grid.days.length > 0 && (
        <p className="text-xs text-slate-500">
          Sel kosong tidak dihitung (bukan alpa, bukan off). Telat memakai potongan telat per hari seperti biasa; alpa memotong gaji harian; off masuk jatah off. Titik biru = ada jam istirahat; lama istirahat yang melewati batas cabang dihitung telat istirahat.
        </p>
      )}
    </div>
  );
}
