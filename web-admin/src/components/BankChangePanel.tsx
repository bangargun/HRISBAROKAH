'use client';

import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import Dialog from '@/components/Dialog';

export interface BankChange {
  id: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  createdAt: string;
  employee: {
    id: string;
    nik: string;
    fullName: string;
    bankName: string | null;
    bankAccountNumber: string | null;
    bankAccountHolder: string | null;
    outlet: { name: string };
    position: { title: string };
  };
}

function Account({ label, name, number, holder }: { label: string; name: string | null; number: string | null; holder: string | null }) {
  return (
    <div>
      <dt className="text-xs">{label}</dt>
      <dd className="font-semibold">{number ? `${name ?? ''} ${number}` : 'Belum ada'}</dd>
      {number && <dd>a.n. {holder ?? 'belum diisi'}</dd>}
    </div>
  );
}

/**
 * Pengajuan rekening gaji dari aplikasi kru, tampil di profil karyawannya. Rekening lama tetap dipakai
 * untuk gaji sampai HR menyetujui.
 */
export default function BankChangePanel({ change, onDone }: { change: BankChange; onDone: (msg: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const { employee } = change;
  const holderDiffers = change.bankAccountHolder.trim().toLowerCase() !== employee.fullName.trim().toLowerCase();

  async function approve() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/bank-changes/${change.id}/approve`, { method: 'POST' });
      onDone(`Rekening ${employee.fullName} diganti`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <section aria-label="Pengajuan ganti rekening" className="space-y-3 border-b border-yellow-500 bg-yellow-300 px-4 py-4 text-ink sm:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="text-base font-semibold">Mengajukan ganti rekening gaji</h3>
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={() => setRejecting(true)} className="btn btn-secondary">Tolak</button>
          <button type="button" disabled={busy} onClick={approve} className="btn btn-dark">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Setujui
          </button>
        </div>
      </div>
      <dl className="flex flex-wrap gap-x-10 gap-y-3">
        <Account label="Rekening sekarang" name={employee.bankName} number={employee.bankAccountNumber} holder={employee.bankAccountHolder} />
        <Account label="Diajukan" name={change.bankName} number={change.bankAccountNumber} holder={change.bankAccountHolder} />
      </dl>
      {holderDiffers && <p className="font-semibold">Nama pemilik rekening berbeda dari nama karyawan. Pastikan dulu sebelum menyetujui.</p>}
      {error && <p role="alert" className="alert-error">{error}</p>}
      {rejecting && (
        <RejectDialog
          change={change}
          onClose={() => setRejecting(false)}
          onDone={() => onDone(`Pengajuan rekening ${employee.fullName} ditolak`)}
        />
      )}
    </section>
  );
}

function RejectDialog({ change, onClose, onDone }: { change: BankChange; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/bank-changes/${change.id}/reject`, { method: 'POST', body: JSON.stringify({ note }) });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Tolak rekening ${change.employee.fullName}`} onClose={() => !busy && onClose()}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Alasan (dibaca kru di aplikasi HP)</span>
          <textarea
            required
            minLength={5}
            maxLength={300}
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Misalnya: nama pemilik rekening harus atas nama sendiri"
            className="input"
          />
        </label>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" disabled={busy} onClick={onClose} className="btn btn-ghost">Batal</button>
          <button type="submit" disabled={busy} className="btn btn-danger">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Tolak pengajuan
          </button>
        </div>
      </form>
    </Dialog>
  );
}
