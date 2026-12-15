'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { kioskFetch } from '@/lib/kiosk/api';
import { addMinutes, breakLengthWarning } from '@/lib/kiosk/breaks';
import { btnPrimary, btnQuiet, panel } from './ui';

interface Slot {
  start: string;
  end: string;
  crew: { employeeId: string; fullName: string; position: string }[];
}
interface View {
  enabled: boolean;
  durationMins: number;
  scheduleMissing: boolean;
  slots: Slot[];
  // Kru masuk yang jamnya belum diatur (mode manual)
  unset: Slot['crew'];
  warning: string | null;
}

async function post(change?: { employeeId: string; start: string; end: string }): Promise<View> {
  const res = await kioskFetch('/kiosk/break-times', { method: 'POST', body: JSON.stringify(change ? { change } : {}) });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = Array.isArray(body?.message) ? body.message[0] : body?.message;
    throw new Error(typeof msg === 'string' ? msg : 'Gagal. Periksa internet tablet lalu coba lagi.');
  }
  return body as View;
}

/** Satu kru: jam mulai–selesai; jam selesai mengikuti durasi, peringatan bila panjangnya beda. */
function Row({ name, position, slot, durationMins, busy, onSave }: { name: string; position: string; slot: Slot; durationMins: number; busy: boolean; onSave: (start: string, end: string) => void }) {
  const [start, setStart] = useState(slot.start);
  const [end, setEnd] = useState(slot.end);
  const changed = start !== slot.start || end !== slot.end;
  const warning = breakLengthWarning(start, end, durationMins);
  const field = 'min-h-12 rounded-md border border-ink-600 bg-ink-900 px-3 text-lg text-white tabular-nums';
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="min-w-[10rem] flex-1">
        <p className="text-lg font-semibold text-white">{name}</p>
        <p className="text-sm text-slate-400">{position}{!slot.start && <span className="ml-2 font-semibold text-amber-300">Belum diatur</span>}</p>
      </div>
      <input type="time" aria-label={`Mulai istirahat ${name}`} value={start} onChange={(e) => { setStart(e.target.value); if (e.target.value) setEnd(addMinutes(e.target.value, durationMins)); }} className={field} />
      <span className="text-slate-400">–</span>
      <input type="time" aria-label={`Selesai istirahat ${name}`} value={end} onChange={(e) => setEnd(e.target.value)} className={field} />
      <button type="button" disabled={busy || !changed || !start || !end} onClick={() => onSave(start, end)} className="min-h-12 rounded-lg bg-brand-400 px-5 text-base font-semibold text-ink disabled:opacity-40">
        Simpan
      </button>
      {warning && <p className="w-full text-base font-medium text-amber-300">⚠ {warning}. HR dan Supervisor akan diberi tahu bila disimpan.</p>}
    </li>
  );
}

/** Tablet: atur jam istirahat tiap kru hari ini. Tanpa wajah / PIN (keputusan pemilik). */
export default function BreakTimes({ onDone }: { onDone: (changed: boolean) => void }) {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setView(await post());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function save(employeeId: string, name: string, start: string, end: string) {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const v = await post({ employeeId, start, end });
      setView(v);
      setChanged(true);
      setNote(v.warning ? `${name} ${start}–${end} tersimpan dengan catatan: ${v.warning}. HR dan Supervisor sudah diberi tahu.` : `${name} ${start}–${end} tersimpan.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const none: Slot = { start: '', end: '', crew: [] };
  const rows = view
    ? [...view.slots.flatMap((s) => s.crew.map((c) => ({ ...c, slot: s }))), ...(view.unset ?? []).map((c) => ({ ...c, slot: none }))].sort((a, b) =>
        a.fullName.localeCompare(b.fullName, 'id'),
      )
    : [];

  return (
    <div className="flex min-h-[100dvh] flex-col bg-ink text-slate-100">
      <header className="flex items-center gap-3 border-b border-ink-700 px-4 py-3 sm:px-6">
        <button type="button" onClick={() => onDone(changed)} className={btnQuiet} aria-label="Kembali ke dashboard">
          <ArrowLeft className="h-5 w-5" aria-hidden /> Kembali
        </button>
        <h1 className="text-xl font-semibold text-white">Atur jam istirahat hari ini</h1>
      </header>
      <main className="flex flex-1 flex-col gap-4 px-4 py-5 sm:px-6">
        {view && <p className="text-base text-slate-300">Durasi istirahat cabang {view.durationMins} menit. Ubah jam mulai, jam selesai ikut menyesuaikan.</p>}
        {error && <p role="alert" className="rounded-lg bg-rose-900/60 px-4 py-3 text-base text-rose-100">{error}</p>}
        {note && <p role="status" className="rounded-lg bg-ink-800 px-4 py-3 text-base text-slate-100">{note}</p>}
        {!view && !error && (
          <p className={`${panel} flex items-center justify-center gap-2 p-8 text-lg text-slate-400`}>
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Memuat giliran…
          </p>
        )}
        {view && !view.enabled && <p className={`${panel} p-6 text-lg text-slate-300`}>Pembagian giliran istirahat belum aktif di cabang ini.</p>}
        {view && view.enabled && view.scheduleMissing && <p className={`${panel} p-6 text-lg text-slate-300`}>Jadwal kru hari ini belum dibuat.</p>}
        {view && view.enabled && rows.length > 0 && (
          <ul className={`${panel} divide-y divide-ink-700`}>
            {rows.map((r) => (
              <Row
                key={`${r.employeeId}-${r.slot.start}-${r.slot.end}`}
                name={r.fullName}
                position={r.position}
                slot={r.slot}
                durationMins={view.durationMins}
                busy={busy}
                onSave={(start, end) => void save(r.employeeId, r.fullName, start, end)}
              />
            ))}
          </ul>
        )}
        <button type="button" onClick={() => onDone(changed)} className={`${btnPrimary} self-start`}>
          Selesai
        </button>
      </main>
    </div>
  );
}
