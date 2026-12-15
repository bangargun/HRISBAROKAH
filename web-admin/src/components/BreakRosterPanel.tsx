'use client';

import { todayYmd } from '@/lib/ymd';
import React, { useCallback, useEffect, useState } from 'react';
import { Clock, Coffee, Loader2, RefreshCw, Send, Shuffle } from 'lucide-react';
import { addMinutes, breakLengthWarning } from '@/lib/kiosk/breaks';
import { apiFetch } from '@/lib/api';
import Dialog from '@/components/Dialog';

interface RosterCrew {
  employeeId: string;
  fullName: string;
  position: string;
}
interface RosterSlot {
  start: string;
  end: string;
  // Jumlah orang maksimal sesi manual
  capacity?: number;
  crew: RosterCrew[];
}
export interface RosterView {
  outletId: string;
  outletName: string;
  date: string;
  enabled: boolean;
  durationMins: number;
  window: { start: string; end: string } | null;
  scheduleMissing: boolean;
  /** Jam istirahat tiap kru diatur manual (tidak dibagi otomatis) */
  manual?: boolean;
  slots: RosterSlot[];
  /** Kru masuk yang jam istirahatnya belum diatur (mode manual) */
  unset?: RosterSlot['crew'];
}

/** Tanggal hari ini di zona waktu bisnis (WIB), YYYY-MM-DD. */
export const todayWib = todayYmd;

/** Atur jam mulai–selesai satu kru; jam selesai mengikuti durasi, peringatan bila panjangnya beda. */
function CrewTime({ slot, durationMins, name, busy, onSave }: { slot: RosterSlot; durationMins: number; name: string; busy?: boolean; onSave: (start: string, end: string) => void }) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(slot.start);
  const [end, setEnd] = useState(slot.end);
  const warning = breakLengthWarning(start, end, durationMins);
  if (!open) {
    return (
      <button type="button" disabled={busy} onClick={() => setOpen(true)} className="btn btn-sm btn-ghost px-1.5" aria-label={`Atur jam istirahat ${name}`} title="Atur jam">
        <Clock className="h-3.5 w-3.5" aria-hidden />
      </button>
    );
  }
  return (
    <div className="mt-1 w-full space-y-1 rounded-md bg-slate-50 p-2">
      <div className="flex flex-wrap items-center gap-1">
        <input type="time" aria-label={`Mulai istirahat ${name}`} value={start} onChange={(e) => { setStart(e.target.value); if (e.target.value) setEnd(addMinutes(e.target.value, durationMins)); }} className="input w-auto px-1.5 py-1 text-xs" />
        <span className="text-xs text-slate-500">–</span>
        <input type="time" aria-label={`Selesai istirahat ${name}`} value={end} onChange={(e) => setEnd(e.target.value)} className="input w-auto px-1.5 py-1 text-xs" />
        <button
          type="button"
          disabled={busy || !start || !end}
          onClick={() => {
            if (warning && !window.confirm(`Jam istirahat ${name}: ${warning}. HR dan Supervisor akan diberi tahu. Tetap simpan?`)) return;
            onSave(start, end);
            setOpen(false);
          }}
          className="btn btn-sm btn-primary px-2"
        >
          Simpan
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn btn-sm btn-ghost px-2">Batal</button>
      </div>
      {warning && <p className="text-xs font-medium text-amber-700">⚠ {warning}</p>}
    </div>
  );
}

function SlotList({
  view,
  onMove,
  onSetTime,
  busy,
}: {
  view: RosterView;
  onMove?: (employeeId: string, start: string) => void;
  onSetTime?: (employeeId: string, start: string, end: string) => void;
  busy?: boolean;
}) {
  if (view.scheduleMissing) {
    return <p className="alert-warning">Jadwal kru tanggal ini belum dibuat, jadi giliran belum bisa dibagi.</p>;
  }
  const unset = view.unset ?? [];
  const total = view.slots.reduce((n, s) => n + s.crew.length, 0) + unset.length;
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">
        {total} kru dijadwalkan · {view.manual ? `${unset.length} belum diatur` : `${view.slots.length} giliran`} · {view.durationMins} menit per kru
      </p>
      {unset.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="font-semibold text-amber-900">Belum diatur</p>
          <p className="text-xs text-amber-800">Boleh istirahat kapan saja sampai jamnya diatur.</p>
          <ul className="mt-1 space-y-1">
            {unset.map((c) => (
              <li key={c.employeeId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="min-w-0">
                  <span className="block truncate text-slate-800">{c.fullName}</span>
                  <span className="block text-xs text-slate-500">{c.position}</span>
                </span>
                {onSetTime && (
                  <CrewTime slot={{ start: '', end: '', crew: [] }} durationMins={view.durationMins} name={c.fullName} busy={busy} onSave={(start, end) => onSetTime(c.employeeId, start, end)} />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {view.slots.map((s) => (
          <div key={`${s.start}-${s.end}`} className="rounded-lg border border-slate-200 p-3">
            <p className="flex items-center justify-between font-semibold tabular-nums text-slate-900">
              <span>{s.start}–{s.end}</span>
              <span className={`text-xs ${s.capacity && s.crew.length > s.capacity ? 'font-semibold text-rose-700' : 'font-normal text-slate-500'}`}>
                {s.capacity ? `${s.crew.length}/${s.capacity} orang${s.crew.length > s.capacity ? ', lebih' : ''}` : `${s.crew.length} orang`}
              </span>
            </p>
            {s.crew.length === 0 ? (
              <p className="mt-1 text-xs text-slate-400">Kosong</p>
            ) : (
              <ul className="mt-1 space-y-1">
                {s.crew.map((c) => (
                  <li key={c.employeeId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate text-slate-800">{c.fullName}</span>
                      <span className="block text-xs text-slate-500">{c.position}</span>
                    </span>
                    {onMove && (
                      <select
                        aria-label={`Pindahkan ${c.fullName} ke giliran`}
                        value={s.start}
                        disabled={busy}
                        onChange={(e) => onMove(c.employeeId, e.target.value)}
                        className="input w-auto px-1.5 py-1 text-xs tabular-nums"
                      >
                        {Array.from(new Set(view.slots.map((o) => o.start))).map((start) => (
                          <option key={start} value={start}>{start}</option>
                        ))}
                      </select>
                    )}
                    {onSetTime && (
                      <CrewTime slot={s} durationMins={view.durationMins} name={c.fullName} busy={busy} onSave={(start, end) => onSetTime(c.employeeId, start, end)} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Simulasi di form cabang: memakai isian yang belum disimpan, tidak menyimpan apa pun. */
export function BreakSimulation({
  outletId,
  settings,
}: {
  outletId: string;
  settings: {
    breakWindowStart?: string;
    breakWindowEnd?: string;
    breakLimitMins: string;
    breakSessions?: { start: string; end: string; capacity: number }[] | null;
  };
}) {
  const [date, setDate] = useState(todayWib());
  const [view, setView] = useState<RosterView | null>(null);
  const [busy, setBusy] = useState<'sim' | 'tg' | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const ready = !!settings.breakWindowStart && !!settings.breakWindowEnd && Number(settings.breakLimitMins) > 0;
  const body = () =>
    JSON.stringify({
      date,
      breakWindowStart: settings.breakWindowStart,
      breakWindowEnd: settings.breakWindowEnd,
      breakLimitMins: Number(settings.breakLimitMins),
      breakSessions: settings.breakSessions ?? null,
    });

  async function simulate() {
    setBusy('sim');
    setMessage(null);
    try {
      setView(await apiFetch<RosterView>(`/break-roster/${outletId}/simulate`, { method: 'POST', body: body() }));
    } catch (e) {
      setView(null);
      setMessage({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  async function sendTelegram() {
    setBusy('tg');
    setMessage(null);
    try {
      const r = await apiFetch<{ sent: boolean; reason?: string }>(`/break-roster/${outletId}/simulate/telegram`, { method: 'POST', body: body() });
      setMessage(r.sent ? { kind: 'ok', text: 'Contoh pesan terkirim ke Telegram Anda (tidak dikirim ke kru).' } : { kind: 'error', text: r.reason ?? 'Tidak terkirim.' });
    } catch (e) {
      setMessage({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3 rounded-lg bg-slate-50 p-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-700">Simulasikan untuk tanggal</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input px-2 py-1.5" />
        </label>
        <button type="button" disabled={!ready || !!busy} onClick={simulate} className="btn btn-sm btn-secondary">
          {busy === 'sim' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Shuffle className="h-3.5 w-3.5" aria-hidden />} Simulasi
        </button>
        <button type="button" disabled={!ready || !!busy} onClick={sendTelegram} className="btn btn-sm btn-secondary">
          {busy === 'tg' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Send className="h-3.5 w-3.5" aria-hidden />} Kirim contoh ke Telegram saya
        </button>
      </div>
      {!ready && <p className="text-xs text-slate-500">Isi jam mulai, jam selesai dan durasi istirahat untuk mencoba simulasi.</p>}
      {message && <p role={message.kind === 'error' ? 'alert' : 'status'} className={message.kind === 'error' ? 'alert-error' : 'alert-success'}>{message.text}</p>}
      {view && <SlotList view={view} />}
      {view && <p className="text-xs text-slate-500">Simulasi tidak disimpan. Giliran sebenarnya dibagi otomatis setiap pagi pukul 07.00 setelah pengaturan disimpan.</p>}
    </div>
  );
}

/** Giliran istirahat tersimpan: lihat per tanggal, pindahkan kru, bagi ulang. */
export function BreakRosterDialog({ outlet, onClose }: { outlet: { id: string; name: string }; onClose: () => void }) {
  const [date, setDate] = useState(todayWib());
  const [view, setView] = useState<RosterView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const past = date < todayWib();

  const load = useCallback(async () => {
    setError(null);
    try {
      setView(await apiFetch<RosterView>(`/break-roster/${outlet.id}?date=${date}`));
    } catch (e) {
      setView(null);
      setError((e as Error).message);
    }
  }, [outlet.id, date]);

  useEffect(() => {
    load();
  }, [load]);

  async function run(task: () => Promise<RosterView>) {
    setBusy(true);
    setError(null);
    try {
      setView(await task());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const move = (employeeId: string, start: string) =>
    run(() => apiFetch<RosterView>(`/break-roster/${outlet.id}/move`, { method: 'PUT', body: JSON.stringify({ date, employeeId, start }) }));
  const [warning, setWarning] = useState<string | null>(null);
  const setTime = (employeeId: string, start: string, end: string) =>
    run(async () => {
      const r = await apiFetch<RosterView & { warning: string | null }>(`/break-roster/${outlet.id}/time`, {
        method: 'PUT',
        body: JSON.stringify({ date, employeeId, start, end }),
      });
      setWarning(r.warning ? `Tersimpan dengan catatan: ${r.warning}. HR dan Supervisor sudah diberi tahu.` : null);
      return r;
    });
  const regenerate = () =>
    run(() => apiFetch<RosterView>(`/break-roster/${outlet.id}/regenerate`, { method: 'POST', body: JSON.stringify({ date }) }));

  return (
    <Dialog wide title={`Giliran istirahat · ${outlet.name}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-end gap-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Tanggal</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input px-2 py-1.5" />
          </label>
          <button type="button" onClick={load} disabled={busy} className="btn btn-sm btn-ghost">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Muat ulang
          </button>
          {view?.enabled && !view.manual && !past && !view.scheduleMissing && (
            <button type="button" onClick={regenerate} disabled={busy} className="btn btn-sm btn-secondary">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Shuffle className="h-3.5 w-3.5" aria-hidden />} Bagi ulang
            </button>
          )}
        </div>
        {error && <p role="alert" className="alert-error">{error}</p>}
        {view && !view.enabled && view.slots.length === 0 && (
          <p className="alert-warning">
            Pembagian giliran istirahat belum aktif di cabang ini. Atur jendela istirahat dan aktifkan lewat tombol Ubah cabang.
          </p>
        )}
        {view && (view.enabled || view.slots.length > 0) && (
          <>
            {view.window && !view.manual && (
              <p className="flex items-center gap-1.5 text-sm text-slate-700">
                <Coffee className="h-4 w-4 text-slate-500" aria-hidden />
                Jendela istirahat {view.window.start}–{view.window.end}
              </p>
            )}
            {warning && <p role="status" className="alert-warning">{warning}</p>}
            <SlotList view={view} onMove={past || view.manual ? undefined : move} onSetTime={past ? undefined : setTime} busy={busy} />
            <p className="text-xs text-slate-500">
              Giliran dikirim setiap pagi pukul 07.00 ke Kepala Cabang dan ke kru (kotak masuk aplikasi kru dan Telegram). Kru yang dipindah atau
              terdampak bagi ulang hari ini langsung diberi tahu. Ketik /istirahat di bot Telegram untuk melihat giliran kapan saja.
            </p>
          </>
        )}
      </div>
    </Dialog>
  );
}
