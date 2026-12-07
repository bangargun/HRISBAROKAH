'use client';

import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, KeyRound, Loader2 } from 'lucide-react';
import type { Person } from '@/lib/kiosk/today';
import type { BootstrapPayload, KioskMethod } from '@/lib/kiosk/types';
import { kioskFetch } from '@/lib/kiosk/api';
import Capture from './Capture';
import PinPad from './PinPad';
import { btnPrimary, btnQuiet, btnSecondary, panel } from './ui';

/** Bukti kru di depan tablet, sama bentuknya dengan KioskProofDto di backend. */
export interface Proof {
  method: KioskMethod;
  photoBase64?: string;
  pin?: string;
}

type Target = { employeeId: string; fullName: string; start: string; end: string };
type Phase =
  | { kind: 'pick' }
  | { kind: 'target-face'; target: Target }
  | { kind: 'target-pin'; target: Target }
  | { kind: 'saving'; target: Target }
  | { kind: 'done'; mine: string; theirs: string; target: Target }
  | { kind: 'error'; message: string };

/**
 * Tukar giliran istirahat hari ini di tablet. Kru yang mengajak sudah dikenali (wajah / PIN); ia memilih
 * rekan di sesi lain yang belum dimulai, rekan menyetujui dengan wajah atau PIN-nya di tablet ini,
 * lalu server memeriksa keduanya dan menukar sesinya. Kepala Cabang diberi tahu.
 */
export default function BreakSwap({
  bootstrap,
  person,
  proof,
  now,
  onDone,
}: {
  bootstrap: BootstrapPayload;
  person: Person;
  proof: Proof;
  now: Date;
  onDone: (swapped: boolean) => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: 'pick' });
  const sessions = bootstrap.breakRoster?.sessions ?? [];
  const t = now.getTime();
  const mine = sessions.find((s) => s.crew.some((c) => c.employeeId === person.employeeId)) ?? null;
  const mineStarted = mine ? Date.parse(mine.startAt) <= t : false;
  const targets = useMemo<Target[]>(
    () =>
      mine && !mineStarted
        ? sessions
            .filter((s) => s.start !== mine.start && Date.parse(s.startAt) > t)
            .flatMap((s) => s.crew.map((c) => ({ employeeId: c.employeeId, fullName: c.fullName, start: s.start, end: s.end })))
        : [],
    [sessions, mine, mineStarted, t],
  );
  const hasPin = (id: string) => bootstrap.roster.find((r) => r.employeeId === id)?.hasPin;
  const hasFace = (id: string) => (bootstrap.roster.find((r) => r.employeeId === id)?.embeddings.length ?? 0) > 0;

  async function submit(target: Target, targetProof: Proof) {
    setPhase({ kind: 'saving', target });
    try {
      const res = await kioskFetch('/kiosk/break-swap', {
        method: 'POST',
        body: JSON.stringify({
          requester: { employeeId: person.employeeId, ...proof },
          target: { employeeId: target.employeeId, ...targetProof },
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = Array.isArray(body?.message) ? body.message[0] : body?.message;
        setPhase({ kind: 'error', message: typeof msg === 'string' ? msg : 'Tukar giliran gagal. Coba lagi.' });
        return;
      }
      setPhase({ kind: 'done', mine: body.requester.slot, theirs: body.target.slot, target });
    } catch {
      setPhase({ kind: 'error', message: 'Tablet tidak tersambung ke internet. Tukar giliran butuh internet.' });
    }
  }

  switch (phase.kind) {
    case 'pick':
      return (
        <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-4 px-4 py-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-brand-300">Tukar giliran istirahat</p>
              <h1 className="text-2xl font-semibold text-white">{person.fullName}</h1>
            </div>
            <button type="button" onClick={() => onDone(false)} className={btnQuiet}>
              Batal
            </button>
          </div>
          {!mine ? (
            <p className={`${panel} p-6 text-lg text-slate-200`}>Kamu tidak punya giliran istirahat hari ini di cabang ini.</p>
          ) : mineStarted ? (
            <p className={`${panel} p-6 text-lg text-slate-200`}>
              Sesimu ({mine.start}–{mine.end}) sudah dimulai, jadi tidak bisa ditukar lagi.
            </p>
          ) : (
            <>
              <p className="text-lg text-slate-300">
                Giliranmu <span className="font-semibold text-white">{mine.start}–{mine.end}</span>. Pilih rekan di sesi lain. Rekan lalu
                menyetujui dengan wajah atau PIN-nya di tablet ini.
              </p>
              {targets.length === 0 ? (
                <p className={`${panel} p-6 text-center text-lg text-slate-300`}>Belum ada rekan di sesi lain yang belum dimulai.</p>
              ) : (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {targets.map((tg) => (
                    <li key={tg.employeeId}>
                      <button
                        type="button"
                        onClick={() =>
                          setPhase(hasFace(tg.employeeId) ? { kind: 'target-face', target: tg } : { kind: 'target-pin', target: tg })
                        }
                        className={`${btnSecondary} w-full justify-between text-left`}
                      >
                        <span>{tg.fullName}</span>
                        <span className="text-base font-normal tabular-nums text-brand-200">
                          {tg.start}–{tg.end}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </main>
      );
    case 'target-face':
      return (
        <Capture
          title={`${phase.target.fullName}: lihat ke kamera untuk setuju tukar giliran`}
          requireLive
          onCaptured={(c) => void submit(phase.target, { method: 'FACE_LOCAL', photoBase64: c.jpegBase64 })}
          onCancel={() => onDone(false)}
          onUsePin={() => setPhase({ kind: 'target-pin', target: phase.target })}
        />
      );
    case 'target-pin':
      return (
        <PinPad
          person={{ employeeId: phase.target.employeeId, fullName: phase.target.fullName, homeOutletName: '', isHome: true }}
          hasPin={hasPin(phase.target.employeeId)}
          onSubmit={(pin) => void submit(phase.target, { method: 'PIN', pin })}
          onCancel={() => onDone(false)}
        />
      );
    case 'saving':
      return (
        <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
          <p className="inline-flex items-center gap-3 text-xl text-slate-200" role="status">
            <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
            Menukar giliran dengan {phase.target.fullName}…
          </p>
        </main>
      );
    case 'done':
      return (
        <main className="flex min-h-screen flex-col items-center justify-center gap-5 px-4 text-center">
          <CheckCircle2 className="h-16 w-16 text-emerald-400" aria-hidden />
          <h1 className="text-2xl font-semibold text-white">Giliran sudah ditukar</h1>
          <div className={`${panel} grid w-full max-w-lg grid-cols-[1fr_auto_1fr] items-center gap-3 p-4 text-lg`}>
            <p>
              <span className="block font-semibold text-white">{person.fullName}</span>
              <span className="tabular-nums text-brand-200">{phase.mine}</span>
            </p>
            <ArrowLeftRight className="h-6 w-6 text-brand-300" aria-hidden />
            <p>
              <span className="block font-semibold text-white">{phase.target.fullName}</span>
              <span className="tabular-nums text-brand-200">{phase.theirs}</span>
            </p>
          </div>
          <p className="text-base text-slate-400">Kepala Cabang diberi tahu. Papan diperbarui setelah tablet sinkron.</p>
          <button type="button" onClick={() => onDone(true)} className={`${btnPrimary} w-full max-w-sm`}>
            Selesai
          </button>
        </main>
      );
    case 'error':
      return (
        <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center gap-5 px-4 text-center">
          <h1 className="text-2xl font-semibold text-white">Tukar giliran belum berhasil</h1>
          <p role="alert" className="inline-flex items-center gap-2 text-lg text-rose-200">
            <KeyRound className="h-5 w-5" aria-hidden />
            {phase.message}
          </p>
          <div className="flex w-full flex-col gap-3">
            <button type="button" onClick={() => setPhase({ kind: 'pick' })} className={btnPrimary}>
              Ulangi
            </button>
            <button type="button" onClick={() => onDone(false)} className={btnQuiet}>
              Kembali ke papan
            </button>
          </div>
        </main>
      );
  }
}
