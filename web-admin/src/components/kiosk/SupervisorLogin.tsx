'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { BACKEND_API } from '@/lib/auth';
import NewPasswordFields, { EMPTY_NEW_PASSWORD, newPasswordError } from '@/components/NewPasswordFields';
import { errorMessage } from '@/lib/kiosk/api';
import { saveConfig } from '@/lib/kiosk/db';
import type { DeviceConfig } from '@/lib/kiosk/types';

const ROLES = ['SUPER_ADMIN', 'HR_ADMIN', 'AREA_MANAGER'];

export interface SupervisorSession {
  token: string;
  name: string;
}

/**
 * Mode pengawas: Super Admin / HR / Supervisor masuk dengan akunnya, memilih cabang, lalu melihat tablet
 * cabang itu (papan, Rekapan, Atur istirahat). Absen kru tidak bisa dari sini (dicek juga di server).
 */
export default function SupervisorLogin({ resume, onReady, onCancel }: { resume?: SupervisorSession | null; onReady: (c: DeviceConfig) => void; onCancel: () => void }) {
  const [session, setSession] = useState<SupervisorSession | null>(resume ?? null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [mustChange, setMustChange] = useState(false);
  const [fresh, setFresh] = useState(EMPTY_NEW_PASSWORD);
  const [outlets, setOutlets] = useState<{ id: string; name: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    const invalid = mustChange ? newPasswordError(fresh) : null;
    setError(invalid);
    if (invalid) return;
    setBusy(true);
    try {
      const res = await fetch(`${BACKEND_API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password, newPassword: mustChange ? fresh.value : undefined }),
        cache: 'no-store',
      });
      if (res.status === 403 && (await res.clone().json().catch(() => null))?.mustChangePassword) {
        setMustChange(true);
        return;
      }
      if (!res.ok) throw new Error(await errorMessage(res, 'Nomor induk / username atau password salah'));
      const body = await res.json();
      if (!ROLES.includes(body.user?.role)) throw new Error('Mode pengawas hanya untuk Super Admin, HR, dan Supervisor');
      setPassword('');
      setMustChange(false);
      setFresh(EMPTY_NEW_PASSWORD);
      setSession({ token: body.accessToken, name: body.user.profile?.fullName ?? body.user.username });
    } catch (err) {
      setError(err instanceof TypeError ? 'Tidak ada koneksi ke server.' : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!session) return;
    setOutlets(null);
    fetch(`${BACKEND_API}/outlets`, { headers: { Authorization: `Bearer ${session.token}` }, cache: 'no-store' })
      .then(async (res) => {
        if (res.status === 401) {
          setSession(null);
          throw new Error('Sesi berakhir. Silakan masuk lagi.');
        }
        if (!res.ok) throw new Error(await errorMessage(res, 'Daftar cabang gagal dimuat'));
        const list = (await res.json()) as { id: string; name: string; kind?: string; isActive?: boolean }[];
        setOutlets(list.filter((o) => o.kind !== 'KANTOR' && o.isActive !== false).sort((a, b) => a.name.localeCompare(b.name, 'id')));
      })
      .catch((err) => setError(err instanceof TypeError ? 'Tidak ada koneksi ke server.' : (err as Error).message));
  }, [session]);

  async function pick(o: { id: string; name: string }) {
    if (!session) return;
    const config: DeviceConfig = {
      token: session.token,
      deviceId: '',
      deviceName: `Mode pengawas · ${session.name}`,
      outletName: o.name,
      offsetMs: 0,
      lastSyncAt: null,
      supervisor: { name: session.name, outletId: o.id },
    };
    await saveConfig(config);
    onReady(config);
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-semibold text-white">Mode pengawas</h1>
          <p className="mt-2 text-sm text-slate-400">Lihat tablet cabang, Rekapan, dan atur istirahat. Absen kru tetap di tablet cabang.</p>
        </div>
        {error && (
          <div role="alert" className="alert-error mb-4 flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
            <span>{error}</span>
          </div>
        )}
        {!session ? (
          <form onSubmit={login} className="space-y-4 rounded-lg bg-white p-6 text-slate-900">
            {mustChange ? (
              <NewPasswordFields value={fresh} onChange={setFresh} />
            ) : (
              <>
                <label className="block">
                  <span className="field-label mb-1.5">Nomor induk atau username</span>
                  <input required autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} className="input py-3" />
                </label>
                <label className="block">
                  <span className="field-label mb-1.5">Password</span>
                  <input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="input py-3" />
                </label>
              </>
            )}
            <button type="submit" disabled={busy} className="btn btn-primary w-full py-3 text-base">
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {mustChange ? 'Simpan dan masuk' : 'Masuk'}
            </button>
          </form>
        ) : (
          <div className="rounded-lg bg-white p-4 text-slate-900">
            <p className="mb-3 text-sm text-slate-600">Masuk sebagai {session.name}. Pilih cabang:</p>
            {!outlets ? (
              !error && <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" aria-label="Memuat cabang" />
            ) : outlets.length === 0 ? (
              <p className="text-sm text-slate-500">Tidak ada cabang yang bisa Anda lihat.</p>
            ) : (
              <ul className="max-h-[60vh] space-y-2 overflow-y-auto">
                {outlets.map((o) => (
                  <li key={o.id}>
                    <button type="button" onClick={() => void pick(o)} className="btn btn-secondary min-h-12 w-full justify-start text-left text-base">
                      {o.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <button type="button" onClick={onCancel} className="btn btn-ghost mt-4 w-full text-slate-300">
          Kembali ke pasang tablet
        </button>
      </div>
    </main>
  );
}
