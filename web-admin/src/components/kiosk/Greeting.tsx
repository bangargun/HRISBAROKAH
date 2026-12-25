'use client';

import React from 'react';
import { AlertCircle, ArrowLeftRight, CalendarDays, FileText, Loader2, MoonStar } from 'lucide-react';
import type { CurrentDay } from '@/lib/kiosk/status';
import type { Person } from '@/lib/kiosk/today';
import type { KioskEventType } from '@/lib/kiosk/types';
import { btnPrimary, btnQuiet, btnSecondary, hhmm } from './ui';
import { SHOW_FINES } from './MyRecap';

export const ACTION_LABEL: Record<KioskEventType, string> = {
  CLOCK_IN: 'Masuk',
  BREAK_START: 'Mulai istirahat',
  BREAK_END: 'Kembali dari istirahat',
  CLOCK_OUT: 'Pulang',
};

// Jalur PIN belum terverifikasi di tablet: status tanpa jam, agar jam absen orang lain tidak terlihat
function statusLine(day: CurrentDay): string {
  if (day.status === 'IN') return day.clockIn ? `Masuk ${hhmm(day.clockIn)}, sedang bekerja` : 'Sedang bekerja';
  if (day.status === 'ON_BREAK') return day.openBreakStart ? `Istirahat sejak ${hhmm(day.openBreakStart)}` : 'Sedang istirahat';
  if (day.status === 'DONE') {
    return day.clockOut ? `Sudah pulang ${hhmm(day.clockOut)}. Absen hari ini sudah lengkap.` : 'Absen hari ini sudah lengkap.';
  }
  return 'Belum absen masuk hari ini';
}

export interface GreetingProps {
  person: Person;
  day: CurrentDay;
  actions: KioskEventType[];
  busy: boolean;
  error: string | null;
  // Sesi istirahat kru hari ini (jadwal istirahat cabang), mis. "15:00–18:00"
  breakSession?: string | null;
  // Telat lewat jam ini: tidak dapat istirahat hari ini
  noBreakAfter?: string | null;
  // Masih terlalu pagi untuk absen masuk: jam paling awal (HH:mm)
  clockInFrom?: string | null;
  onAction: (type: KioskEventType) => void;
  onNotMe: () => void;
  onRecap: () => void;
  onRequest: () => void;
  // Ada bila cabang membagi giliran istirahat dalam lebih dari satu sesi
  onSwap?: () => void;
  // Hanya untuk kru yang catatan shalatnya dihitung dan sedang bekerja
  onPrayer?: () => void;
}

/** "Halo {nama}" dengan tombol aksi yang berlaku untuk status kru saat ini. */
export default function Greeting({ person, day, actions, busy, error, breakSession, noBreakAfter, clockInFrom, onAction, onNotMe, onRecap, onRequest, onSwap, onPrayer }: GreetingProps) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-6 text-center">
      <div>
        {!person.isHome && (
          <p className="mb-2 inline-block rounded bg-ink-700 px-2 py-1 text-sm font-medium text-brand-200">
            Kru tamu dari {person.homeOutletName || 'cabang lain'}
          </p>
        )}
        <h1 className="text-3xl font-semibold text-white sm:text-4xl">Halo {person.fullName}</h1>
        <p className="mt-2 text-lg text-slate-300">{statusLine(day)}</p>
        {breakSession && (day.status === 'IN' || day.status === 'OUT') && (
          <p className="mt-1 text-base text-brand-200">Sesi istirahat Anda {breakSession}</p>
        )}
        {clockInFrom && (
          <p className="mt-1 text-base text-amber-200">Belum jam masuk. Absen masuk mulai {clockInFrom.replace(':', '.')}</p>
        )}
        {noBreakAfter && day.status === 'IN' && (
          <p className="mt-1 text-base text-amber-200">Masuk lewat {noBreakAfter}: tidak dapat jatah istirahat hari ini</p>
        )}
      </div>

      {error && (
        <p role="alert" className="inline-flex items-center gap-2 text-base text-rose-200">
          <AlertCircle className="h-5 w-5" aria-hidden />
          {error}
        </p>
      )}

      <div className="flex w-full max-w-md flex-col gap-3">
        {actions.map((type, i) => (
          <button
            key={type}
            type="button"
            disabled={busy}
            onClick={() => onAction(type)}
            className={i === 0 ? `${btnPrimary} min-h-16 text-xl sm:min-h-16` : `${btnSecondary} min-h-16 text-xl sm:min-h-16`}
          >
            {busy && i === 0 && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
            {ACTION_LABEL[type]}
          </button>
        ))}
        {actions.includes('BREAK_START') && (
          <p className="text-center text-sm text-slate-400">Selesai istirahat? Absen lagi di tablet, lalu tekan &quot;{ACTION_LABEL.BREAK_END}&quot;.</p>
        )}
        {onPrayer && (
          <button type="button" disabled={busy} onClick={onPrayer} className={btnSecondary}>
            <MoonStar className="h-5 w-5" aria-hidden />
            Shalat / kembali dari shalat
          </button>
        )}
        <button type="button" disabled={busy} onClick={onRecap} className={btnSecondary}>
          <CalendarDays className="h-5 w-5" aria-hidden />
          {SHOW_FINES ? 'Rekap & denda saya' : 'Rekap saya'}
        </button>
        {onSwap && breakSession && (
          <button type="button" disabled={busy} onClick={onSwap} className={btnSecondary}>
            <ArrowLeftRight className="h-5 w-5" aria-hidden />
            Tukar giliran istirahat
          </button>
        )}
        <button type="button" disabled={busy} onClick={onRequest} className={btnSecondary}>
          <FileText className="h-5 w-5" aria-hidden />
          Ajukan off / cuti / izin
        </button>
        <button type="button" disabled={busy} onClick={onNotMe} className={btnQuiet}>
          Bukan saya
        </button>
      </div>
    </main>
  );
}

/** Konfirmasi setelah event tersimpan di tablet. */
export function Recorded({
  person,
  type,
  at,
  lateMinutes,
  onRecap,
  onDone,
}: {
  person: Person;
  type: KioskEventType;
  at: Date;
  lateMinutes: number | null;
  // null = rekap tidak ditawarkan (jalur PIN: belum ada wajah yang cocok)
  onRecap: (() => void) | null;
  onDone: () => void;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-6 text-center">
      <div role="status" aria-live="assertive">
        <p className="text-lg text-slate-300">
          {ACTION_LABEL[type]} · {person.fullName}
        </p>
        <p className="mt-2 text-5xl font-semibold tabular-nums text-white">Tercatat ✓ {hhmm(at)}</p>
        {type === 'CLOCK_IN' && lateMinutes !== null && lateMinutes > 0 && (
          <p className="mt-3 text-xl font-medium text-brand-300">terlambat {lateMinutes} menit</p>
        )}
      </div>
      <div className="flex w-full max-w-md flex-col gap-3">
        {onRecap && (
          <button type="button" onClick={onRecap} className={btnSecondary}>
            <CalendarDays className="h-5 w-5" aria-hidden />
            Rekap saya
          </button>
        )}
        <button type="button" onClick={onDone} className={btnPrimary}>
          Selesai
        </button>
      </div>
    </main>
  );
}

export interface PrayerTap { state: 'STARTED' | 'RETURNED'; prayer: string; limitMins: number; backBy: string; minutes: number | null }

/** Konfirmasi setelah izin shalat atau kembali tercatat di server. */
export function PrayerRecorded({ person, tap, onDone }: { person: Person; tap: PrayerTap; onDone: () => void }) {
  const name = tap.prayer[0].toUpperCase() + tap.prayer.slice(1);
  const over = tap.minutes !== null && tap.minutes > tap.limitMins;
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-6 text-center">
      <div role="status" aria-live="assertive">
        <p className="text-lg text-slate-300">Shalat {name} · {person.fullName}</p>
        {tap.state === 'STARTED' ? (
          <>
            <p className="mt-2 text-4xl font-semibold text-white sm:text-5xl">Selamat shalat</p>
            <p className="mt-3 text-xl text-brand-200">Kembali paling lambat {hhmm(new Date(tap.backBy))}, lalu tekan tombol Shalat lagi di tablet ini.</p>
          </>
        ) : (
          <>
            <p className="mt-2 text-4xl font-semibold text-white sm:text-5xl">Tercatat ✓ {tap.minutes} menit</p>
            {over && <p className="mt-3 text-xl font-medium text-brand-300">lewat {tap.minutes! - tap.limitMins} menit dari batas {tap.limitMins} menit</p>}
          </>
        )}
      </div>
      <button type="button" onClick={onDone} className={`${btnPrimary} w-full max-w-md`}>Selesai</button>
    </main>
  );
}
