'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Banknote, Coffee, Loader2, Minus, Plus } from 'lucide-react';
import { kioskFetch } from '@/lib/kiosk/api';
import { personFor } from '@/lib/kiosk/today';
import type { BootstrapPayload } from '@/lib/kiosk/types';
import PinPad from './PinPad';
import { btnPrimary, btnQuiet, btnSecondary, hhmm, panel } from './ui';

interface Order {
  employeeId: string;
  fullName: string;
  hours: number;
  amount: number;
  orderedByName: string;
  paidAt: string | null;
  paidByName: string | null;
}
interface View {
  date: string;
  ratePerHour: number;
  defaultHours: number;
  crew: { employeeId: string; fullName: string; position: string; hadBreak: boolean; clockedOut: boolean; order: Order | null }[];
  orders: Order[];
}
type Action = { action: 'order' | 'cancel' | 'pay'; employeeId: string; hours?: number; label: string };
type Phase = { kind: 'list' } | { kind: 'who'; act: Action } | { kind: 'pin'; act: Action; whoId: string };

const rp = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;

async function post(body: object): Promise<View> {
  const res = await kioskFetch('/kiosk/skip-break', { method: 'POST', body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message[0] : data?.message;
    throw new Error(typeof msg === 'string' ? msg : 'Gagal. Periksa internet tablet lalu coba lagi.');
  }
  return data as View;
}

/**
 * Tablet: perintah tidak istirahat (Kepala Cabang / Supervisor, dengan PIN) dan tanda lembur sudah
 * dibayar tunai oleh kasir (PIN kasir). Di mode pengawas tanpa PIN.
 */
export default function SkipBreak({ bootstrap, supervisor, onDone }: { bootstrap: BootstrapPayload; supervisor: boolean; onDone: (changed: boolean) => void }) {
  const [view, setView] = useState<View | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'list' });
  const [hours, setHours] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setView(await post({}));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function run(act: Action, by?: { employeeId: string; pin: string }) {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      setView(await post({ action: act.action, employeeId: act.employeeId, hours: act.hours, ...(by && { by: { employeeId: by.employeeId, method: 'PIN', pin: by.pin } }) }));
      setChanged(true);
      setNote(`${act.label} tersimpan.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setPhase({ kind: 'list' });
    }
  }
  const start = (act: Action) => (supervisor ? void run(act) : setPhase({ kind: 'who', act }));

  if (phase.kind === 'pin') {
    const who = personFor(bootstrap, phase.whoId);
    return (
      <PinPad
        person={who}
        hasPin={bootstrap.roster.find((r) => r.employeeId === phase.whoId)?.hasPin}
        onSubmit={(pin) => void run(phase.act, { employeeId: phase.whoId, pin })}
        onCancel={() => setPhase({ kind: 'list' })}
      />
    );
  }

  const home = bootstrap.roster.filter((r) => !r.isGuest).sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
  return (
    <div className="flex min-h-[100dvh] flex-col bg-ink text-slate-100">
      <header className="flex items-center gap-3 border-b border-ink-700 px-4 py-3 sm:px-6">
        <button type="button" onClick={() => (phase.kind === 'who' ? setPhase({ kind: 'list' }) : onDone(changed))} className={btnQuiet} aria-label="Kembali">
          <ArrowLeft className="h-5 w-5" aria-hidden /> Kembali
        </button>
        <h1 className="text-xl font-semibold text-white">Lembur tanpa istirahat</h1>
      </header>
      <main className="flex flex-1 flex-col gap-4 px-4 py-5 sm:px-6">
        {error && <p role="alert" className="rounded-lg bg-rose-900/60 px-4 py-3 text-base text-rose-100">{error}</p>}
        {note && <p role="status" className="rounded-lg bg-ink-800 px-4 py-3 text-base text-slate-100">{note}</p>}

        {phase.kind === 'who' ? (
          <section className={`${panel} p-4`}>
            <h2 className="text-lg font-semibold text-white">{phase.act.label}</h2>
            <p className="mt-1 text-base text-slate-300">
              {phase.act.action === 'pay' ? 'Kasir: pilih nama Anda, lalu masukkan PIN.' : 'Hanya Kepala Cabang atau Supervisor: pilih nama Anda, lalu masukkan PIN.'}
            </p>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {home.map((r) => (
                <li key={r.employeeId}>
                  <button type="button" onClick={() => setPhase({ kind: 'pin', act: phase.act, whoId: r.employeeId })} className={`${btnSecondary} w-full justify-start text-left`}>
                    <span className="flex flex-col">
                      <span>{r.fullName}</span>
                      <span className="text-sm font-normal text-slate-400">{r.positionTitle}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : !view ? (
          !error && (
            <p className={`${panel} flex items-center justify-center gap-2 p-8 text-lg text-slate-400`}>
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Memuat…
            </p>
          )
        ) : view.ratePerHour <= 0 ? (
          <p className={`${panel} p-6 text-lg text-slate-300`}>Lembur tanpa istirahat tidak berlaku di cabang ini.</p>
        ) : (
          <>
            <p className="text-base text-slate-300">
              {rp(view.ratePerHour)} per jam. Dibayar tunai oleh kasir, tidak masuk gaji. Kru yang diperintah tidak mendapat giliran istirahat hari ini; bila tetap
              istirahat, perintah yang belum dibayar batal.
            </p>

            <section aria-labelledby="skip-order" className={panel}>
              <h2 id="skip-order" className="flex items-center gap-2 border-b border-ink-700 px-4 py-3 text-lg font-semibold text-white">
                <Coffee className="h-5 w-5 text-brand-300" aria-hidden /> Perintah hari ini
              </h2>
              {view.crew.length === 0 ? (
                <p className="px-4 py-4 text-base text-slate-400">Belum ada kru yang absen masuk hari ini.</p>
              ) : (
                <ul className="divide-y divide-ink-700">
                  {view.crew.map((c) => {
                    const h = hours[c.employeeId] ?? view.defaultHours;
                    return (
                      <li key={c.employeeId} className="flex flex-wrap items-center gap-3 px-4 py-3">
                        <div className="min-w-[10rem] flex-1">
                          <p className="text-lg font-semibold text-white">{c.fullName}</p>
                          <p className="text-sm text-slate-400">
                            {c.position}
                            {c.order && ` · tanpa istirahat ${c.order.hours} jam · ${rp(c.order.amount)} · oleh ${c.order.orderedByName}`}
                            {!c.order && c.hadBreak && ' · sudah istirahat'}
                            {!c.order && !c.hadBreak && c.clockedOut && ' · sudah pulang'}
                          </p>
                        </div>
                        {c.order && !c.order.paidAt && (
                          <button type="button" disabled={busy} onClick={() => start({ action: 'cancel', employeeId: c.employeeId, label: `Batal perintah ${c.fullName}` })} className={btnSecondary}>
                            Batalkan
                          </button>
                        )}
                        {!c.order && !c.hadBreak && !c.clockedOut && (
                          <>
                            <div className="flex items-center gap-1" role="group" aria-label={`Jam lembur ${c.fullName}`}>
                              <button type="button" aria-label="Kurangi jam" disabled={h <= 1} onClick={() => setHours({ ...hours, [c.employeeId]: h - 1 })} className={`${btnQuiet} px-3`}>
                                <Minus className="h-5 w-5" aria-hidden />
                              </button>
                              <span className="w-16 text-center text-lg tabular-nums">{h} jam</span>
                              <button type="button" aria-label="Tambah jam" disabled={h >= 12} onClick={() => setHours({ ...hours, [c.employeeId]: h + 1 })} className={`${btnQuiet} px-3`}>
                                <Plus className="h-5 w-5" aria-hidden />
                              </button>
                            </div>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => start({ action: 'order', employeeId: c.employeeId, hours: h, label: `${c.fullName} tanpa istirahat ${h} jam (${rp(h * view.ratePerHour)})` })}
                              className={btnPrimary}
                            >
                              Tanpa istirahat
                            </button>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section aria-labelledby="skip-pay" className={panel}>
              <h2 id="skip-pay" className="flex items-center gap-2 border-b border-ink-700 px-4 py-3 text-lg font-semibold text-white">
                <Banknote className="h-5 w-5 text-brand-300" aria-hidden /> Bayar tunai hari ini
              </h2>
              {view.orders.length === 0 ? (
                <p className="px-4 py-4 text-base text-slate-400">Belum ada lembur tanpa istirahat hari ini.</p>
              ) : (
                <ul className="divide-y divide-ink-700">
                  {view.orders.map((o) => (
                    <li key={o.employeeId} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <div className="min-w-[10rem] flex-1">
                        <p className="text-lg font-semibold text-white">
                          {o.fullName} · {rp(o.amount)}
                        </p>
                        <p className="text-sm text-slate-400">
                          {o.hours} jam
                          {o.paidAt ? ` · dibayar ${hhmm(new Date(o.paidAt))} oleh ${o.paidByName}` : ' · belum dibayar'}
                        </p>
                      </div>
                      {!o.paidAt && (
                        <button type="button" disabled={busy} onClick={() => start({ action: 'pay', employeeId: o.employeeId, label: `Lembur ${o.fullName} ${rp(o.amount)} dibayar` })} className={btnPrimary}>
                          Sudah dibayar
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
        <button type="button" onClick={() => onDone(changed)} className={`${btnPrimary} self-start`}>
          Selesai
        </button>
      </main>
    </div>
  );
}
