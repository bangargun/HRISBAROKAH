'use client';

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { apiFetch } from '@/lib/api';

/** PIN 6 digit untuk absen di tablet bila wajah belum terdaftar atau gagal dikenali. Hanya untuk HR dan Super Admin. */
export default function AttendancePin({ employeeId, name, initiallySet }: { employeeId: string; name: string; initiallySet: boolean }) {
  const [isSet, setIsSet] = useState(initiallySet);
  /** Terisi hanya selama PIN ditampilkan */
  const [seen, setSeen] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Selalu diambil dari server, supaya PIN yang baru diganti kru di HP langsung terlihat
  async function toggle() {
    setNotice(null);
    if (seen) return setSeen(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ pin: string | null }>(`/employees/${employeeId}/attendance-pin`);
      setSeen(res.pin);
      if (!res.pin) setNotice({ ok: false, text: 'PIN ini dibuat sebelum ada tombol mata, jadi belum bisa ditampilkan. PIN akan terlihat setelah dipakai sekali di tablet, atau setelah diganti.' });
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!/^\d{6}$/.test(pin)) {
      setNotice({ ok: false, text: 'PIN harus 6 digit angka' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await apiFetch(`/employees/${employeeId}/attendance-pin`, { method: 'PUT', body: JSON.stringify({ pin }) });
      setIsSet(true);
      setSeen(null);
      setOpen(false);
      setPin('');
      setNotice({ ok: true, text: `PIN absen ${name} disimpan. Sampaikan PIN ini langsung ke yang bersangkutan.` });
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 border-t border-slate-200 pt-4">
      <h3 className="text-sm font-semibold text-slate-900">PIN absen</h3>
      <div className="flex flex-wrap items-center gap-2">
        {isSet ? (
          <>
            <span aria-live="polite" aria-label={seen ? undefined : 'PIN disembunyikan'} className="min-w-20 font-mono text-lg tracking-widest text-slate-900">{seen ?? '••••••'}</span>
            <button type="button" disabled={busy} onClick={toggle} aria-label={seen ? 'Sembunyikan PIN' : 'Lihat PIN'} title={seen ? 'Sembunyikan PIN' : 'Lihat PIN'} className="btn btn-secondary btn-sm px-2.5">
              {seen ? <EyeOff className="h-5 w-5" aria-hidden /> : <Eye className="h-5 w-5" aria-hidden />}
            </button>
          </>
        ) : <p className="text-slate-700">Belum diatur</p>}
        {!open && (
          <button type="button" onClick={() => { setOpen(true); setNotice(null); }} className="btn btn-secondary btn-sm">
            {isSet ? 'Ganti PIN' : 'Atur PIN'}
          </button>
        )}
      </div>
      {open && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            aria-label="PIN absen 6 digit"
            placeholder="6 digit"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            onKeyDown={(e) => {
              // Enter di sini tidak boleh ikut menyimpan form karyawan
              if (e.key === 'Enter') {
                e.preventDefault();
                save();
              }
            }}
            className="input w-auto min-w-0 flex-1 font-mono tracking-widest"
          />
          <button type="button" disabled={busy || pin.length !== 6} onClick={save} className="btn btn-primary">
            {busy ? 'Menyimpan…' : 'Simpan PIN'}
          </button>
          <button type="button" disabled={busy} onClick={() => { setOpen(false); setPin(''); }} className="btn btn-ghost">
            Batal
          </button>
        </div>
      )}
      {notice && (
        <p role={notice.ok ? 'status' : 'alert'} className={notice.ok ? 'rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800' : 'alert-error'}>
          {notice.text}
        </p>
      )}
    </div>
  );
}
