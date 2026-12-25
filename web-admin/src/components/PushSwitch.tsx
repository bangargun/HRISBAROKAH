'use client';

import React, { useEffect, useState } from 'react';
import { BellRing, Loader2 } from 'lucide-react';
import { disablePush, enablePush, pushState, type PushState } from '@/lib/push';

const NOTE: Record<PushState, string> = {
  on: 'Aktif di perangkat ini. HP berbunyi saat ada kru yang belum absen masuk atau belum kembali istirahat.',
  off: 'Aktifkan supaya HP ini berbunyi saat ada kru yang belum absen masuk atau belum kembali istirahat, walau aplikasinya tertutup.',
  denied: 'Pemberitahuan ditolak di browser ini. Buka setelan situs di browser, izinkan Notifikasi, lalu muat ulang halaman ini.',
  install: 'Di iPhone, pasang dulu aplikasinya: buka halaman ini di Safari, tekan Bagikan, pilih Tambah ke Layar Utama, lalu buka dari ikon barunya.',
  none: 'Browser ini tidak mendukung pemberitahuan. Pakai Chrome di Android, atau Safari di iPhone.',
};

/** Menyalakan pemberitahuan di perangkat ini. `prompt`: kartu ajakan di Dasbor, hilang setelah aktif. */
export default function PushSwitch({ prompt }: { prompt?: boolean }) {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    pushState().then(setState, (e) => setError((e as Error).message));
  }, []);

  async function run(task: () => Promise<PushState>) {
    setBusy(true);
    setError(null);
    try {
      setState(await task());
    } catch (e) {
      setError(`Belum berhasil: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  if (prompt && (state === null || state === 'on' || state === 'none')) return null;
  return (
    <div className={prompt ? 'card flex flex-col gap-3 p-4 text-sm sm:flex-row sm:items-center sm:px-5' : 'space-y-3'}>
      <p role="status" className="flex flex-1 items-start gap-3 text-slate-700">
        <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" aria-hidden />
        {state ? NOTE[state] : !error && 'Memeriksa perangkat ini…'}
      </p>
      {error && <p role="alert" className="alert-error">{error}</p>}
      {state === 'off' && (
        <button type="button" disabled={busy} onClick={() => run(enablePush)} className="btn btn-primary px-4">
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {busy ? 'Mengaktifkan, bisa sampai 1 menit' : 'Aktifkan pemberitahuan'}
        </button>
      )}
      {state === 'on' && (
        <button type="button" disabled={busy} onClick={() => run(() => disablePush().then(() => 'off' as const))} className="btn btn-secondary px-4">Matikan di perangkat ini</button>
      )}
    </div>
  );
}
