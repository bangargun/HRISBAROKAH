'use client';

import { useEffect, useState } from 'react';
import { kioskFetch } from '@/lib/kiosk/api';

const RELOAD_AFTER_S = 10;

/**
 * Halaman tablet crash: tampilkan pesan, kirim isinya ke log server (untuk dilacak),
 * lalu muat ulang sendiri agar tablet tidak berhenti di layar abu-abu.
 */
export default function AbsenError({ error }: { error: Error & { digest?: string } }) {
  const [left, setLeft] = useState(RELOAD_AFTER_S);

  useEffect(() => {
    kioskFetch('/kiosk/client-error', {
      method: 'POST',
      body: JSON.stringify({
        message: String(error?.message || error).slice(0, 500),
        stack: error?.stack?.slice(0, 4000),
        userAgent: navigator.userAgent.slice(0, 300),
      }),
    }).catch(() => undefined); // offline atau belum dipasangkan: cukup muat ulang
    const tick = setInterval(() => setLeft((s) => s - 1), 1000);
    const reload = setTimeout(() => window.location.reload(), RELOAD_AFTER_S * 1000);
    return () => {
      clearInterval(tick);
      clearTimeout(reload);
    };
  }, [error]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-2xl font-semibold text-white">Tablet absen mengalami kendala</h1>
      <p className="text-slate-300">Halaman dimuat ulang otomatis dalam {Math.max(left, 0)} detik. Laporan kendala sudah dikirim ke server.</p>
      <p className="max-w-xl break-words rounded-md bg-ink-900 px-3 py-2 font-mono text-xs text-slate-400">{String(error?.message || error)}</p>
      <button type="button" onClick={() => window.location.reload()} className="btn btn-primary px-6">
        Muat ulang sekarang
      </button>
    </main>
  );
}
