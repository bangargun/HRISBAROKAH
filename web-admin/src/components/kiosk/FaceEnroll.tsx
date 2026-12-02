'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Loader2, Search } from 'lucide-react';
import type { Person } from '@/lib/kiosk/today';
import type { BootstrapPayload } from '@/lib/kiosk/types';
import { kioskFetch } from '@/lib/kiosk/api';
import Capture from './Capture';
import PinPad from './PinPad';
import { btnPrimary, btnQuiet, btnSecondary, panel } from './ui';

// Sama dengan MIN_ENROLL_PHOTOS di backend (face.dto.ts)
const PHOTOS = 3;
const norm = (s: string) => s.toLocaleLowerCase('id').normalize('NFD').replace(/[̀-ͯ]/g, '');

type Phase =
  | { kind: 'pick' }
  | { kind: 'pin'; person: Person }
  | { kind: 'consent'; person: Person; pin: string }
  | { kind: 'capture'; person: Person; pin: string; photos: string[] }
  | { kind: 'saving'; person: Person }
  | { kind: 'done'; person: Person }
  | { kind: 'error'; person: Person; message: string };

/**
 * Daftar wajah sendiri di tablet: kru cabang ini yang belum punya wajah memilih namanya, memasukkan
 * PIN absen sendiri, menyetujui penyimpanan data wajah, lalu 3 foto. Server memeriksa PIN, memastikan
 * belum punya wajah dan wajahnya tidak sama dengan kru lain. Daftar ulang lewat Kepala Cabang.
 */
export default function FaceEnroll({ bootstrap, onDone }: { bootstrap: BootstrapPayload; onDone: (enrolled: boolean) => void }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'pick' });
  const [query, setQuery] = useState('');

  const candidates = useMemo(
    () =>
      bootstrap.roster
        .filter((r) => !r.isGuest && r.embeddings.length === 0)
        .map((r) => ({ person: { employeeId: r.employeeId, fullName: r.fullName, homeOutletName: r.homeOutletName, isHome: true }, hasPin: r.hasPin })),
    [bootstrap],
  );
  const enrolledCount = bootstrap.roster.filter((r) => !r.isGuest && r.embeddings.length > 0).length;

  async function submit(person: Person, pin: string, photos: string[]) {
    setPhase({ kind: 'saving', person });
    try {
      const res = await kioskFetch('/kiosk/face-enroll', {
        method: 'POST',
        body: JSON.stringify({ employeeId: person.employeeId, pin, photosBase64: photos, consentConfirmed: true }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        const msg = Array.isArray(body?.message) ? body.message[0] : body?.message;
        setPhase({ kind: 'error', person, message: typeof msg === 'string' ? msg : 'Pendaftaran gagal. Coba lagi.' });
        return;
      }
      setPhase({ kind: 'done', person });
    } catch {
      setPhase({ kind: 'error', person, message: 'Tablet tidak tersambung ke internet. Daftar wajah butuh internet.' });
    }
  }

  switch (phase.kind) {
    case 'pick': {
      const q = norm(query.trim());
      const shown = (q ? candidates.filter((c) => norm(c.person.fullName).includes(q)) : candidates).slice(0, 40);
      return (
        <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-4 px-4 py-6">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold text-white">Daftar wajah: pilih nama kamu</h1>
            <button type="button" onClick={() => onDone(false)} className={btnQuiet}>
              Batal
            </button>
          </div>
          <p className="text-base text-slate-300">
            Hanya kru cabang ini yang belum punya wajah terdaftar. Kamu butuh PIN absen sendiri. Wajah yang sudah terdaftar hanya bisa
            didaftar ulang lewat Kepala Cabang.
          </p>
          <label className="relative block">
            <span className="sr-only">Cari nama</span>
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama"
              className="w-full rounded-md border border-ink-600 bg-ink-900 py-3 pl-12 pr-3 text-lg text-white focus:border-brand-400 focus:outline-none"
            />
          </label>
          {candidates.length === 0 ? (
            <p className={`${panel} p-6 text-center text-lg text-slate-200`}>Semua kru cabang ini ({enrolledCount}) sudah punya wajah terdaftar.</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {shown.map((c) => (
                <li key={c.person.employeeId}>
                  <button type="button" onClick={() => setPhase({ kind: 'pin', person: c.person })} className={`${btnSecondary} w-full justify-start text-left`}>
                    {c.person.fullName}
                    {!c.hasPin && <span className="ml-auto text-sm font-normal text-amber-300">belum ada PIN</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </main>
      );
    }
    case 'pin': {
      const entry = bootstrap.roster.find((r) => r.employeeId === phase.person.employeeId);
      return (
        <PinPad
          person={phase.person}
          hasPin={entry?.hasPin}
          onSubmit={(pin) => setPhase({ kind: 'consent', person: phase.person, pin })}
          onCancel={() => onDone(false)}
        />
      );
    }
    case 'consent':
      return (
        <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center gap-5 px-4 py-6">
          <h1 className="text-2xl font-semibold text-white">{phase.person.fullName}</h1>
          <div className={`${panel} space-y-3 p-5 text-lg text-slate-200`}>
            <p>Wajah kamu akan difoto {PHOTOS} kali dan disimpan untuk absen di tablet Barokah Grup.</p>
            <p>Data wajah hanya dipakai untuk absen, dan bisa dihapus HR bila kamu tidak lagi bekerja atau menarik persetujuan.</p>
            <p className="text-base text-slate-400">Kepala Cabang mendapat pemberitahuan setiap ada pendaftaran wajah.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => setPhase({ kind: 'capture', person: phase.person, pin: phase.pin, photos: [] })}
              className={`${btnPrimary} sm:flex-1`}
            >
              Saya setuju, mulai foto
            </button>
            <button type="button" onClick={() => onDone(false)} className={`${btnQuiet} sm:flex-1`}>
              Batal
            </button>
          </div>
        </main>
      );
    case 'capture':
      return (
        <Capture
          // key: kamera dan pengambilan otomatis dimulai ulang untuk setiap foto
          key={phase.photos.length}
          title={`Foto ${phase.photos.length + 1} dari ${PHOTOS}: lihat ke kamera`}
          requireLive
          onCaptured={(c) => {
            const photos = [...phase.photos, c.jpegBase64];
            if (photos.length < PHOTOS) setPhase({ ...phase, photos });
            else void submit(phase.person, phase.pin, photos);
          }}
          onCancel={() => onDone(false)}
        />
      );
    case 'saving':
      return (
        <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
          <p className="inline-flex items-center gap-3 text-xl text-slate-200" role="status">
            <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
            Menyimpan wajah {phase.person.fullName}…
          </p>
        </main>
      );
    case 'done':
      return (
        <main className="flex min-h-screen flex-col items-center justify-center gap-5 px-4 text-center">
          <CheckCircle2 className="h-16 w-16 text-emerald-400" aria-hidden />
          <h1 className="text-2xl font-semibold text-white">Wajah {phase.person.fullName} sudah terdaftar</h1>
          <p className="max-w-md text-lg text-slate-300">Mulai sekarang cukup tekan &quot;Tekan untuk absen&quot; dan hadapkan wajah ke kamera.</p>
          <button type="button" onClick={() => onDone(true)} className={`${btnPrimary} w-full max-w-sm`}>
            Selesai
          </button>
        </main>
      );
    case 'error':
      return (
        <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center gap-5 px-4 text-center">
          <h1 className="text-2xl font-semibold text-white">Pendaftaran wajah belum berhasil</h1>
          <p role="alert" className="text-lg text-rose-200">{phase.message}</p>
          <div className="flex w-full flex-col gap-3">
            <button type="button" onClick={() => setPhase({ kind: 'pin', person: phase.person })} className={btnPrimary}>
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
