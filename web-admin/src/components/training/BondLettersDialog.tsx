'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { longDate, periodEnd } from '@/lib/contract';
import { bondPenalty, openBond, rp, type TrainingBond } from '@/lib/trainingBond';
import Dialog from '@/components/Dialog';
import { BondTag } from './BondsTab';

interface Row { employeeId: string; contract: 'BOND' | 'OLD' | 'NONE'; bond: TrainingBond | null }
interface Props {
  session: {
    id: string;
    title: string;
    date: string;
    status: string;
    provider: string | null;
    costPerPerson: number | null;
    participants: { employeeId: string; employee: { fullName: string; outlet: { name: string }; position: { title: string } } }[];
  };
  onClose: () => void;
}

const CONTRACT = { BOND: 'Memuat Pasal 8', OLD: 'Kontrak lama', NONE: 'Belum ada kontrak' };

/** Kirim surat training eksternal ke HP peserta, dan lihat siapa yang sudah tanda tangan. */
export default function BondLettersDialog({ session, onClose }: Props) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const open = session.status === 'PLANNED';
  const sendable = (r?: Row) => open && !!r && (!r.bond || r.bond.state === 'DECLINED' || r.bond.state === 'CANCELLED');
  function show(data: Row[]) {
    setRows(data);
    // Yang menolak tidak ikut tercentang: HR perlu bicara dulu sebelum mengirim ulang
    setPicked(data.filter((r) => open && !r.bond).map((r) => r.employeeId));
  }
  useEffect(() => {
    apiFetch<Row[]>(`/training/sessions/${session.id}/bonds`).then(show).catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id]);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const n = picked.length;
      show(await apiFetch<Row[]>(`/training/sessions/${session.id}/bonds`, { method: 'POST', body: JSON.stringify({ employeeIds: picked }) }));
      setNotice(`Surat dikirim ke HP ${n} kru.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const cost = session.costPerPerson ?? 0;
  const date = session.date.slice(0, 10);
  return (
    <Dialog wide title={`Surat training: ${session.title}`} onClose={() => !busy && onClose()}>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
        {[
          ['Tanggal training', longDate(date)],
          ['Penyelenggara', session.provider],
          ['Biaya per orang', rp(cost)],
          ['Terikat sampai (2 tahun)', longDate(periodEnd(date, 24))],
          ['Ganti rugi bila mundur', rp(bondPenalty(cost))],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-sm text-slate-600">{k}</dt>
            <dd className="font-semibold tabular-nums text-slate-900">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="rounded-md bg-yellow-100 px-3 py-2 text-slate-900">
        3 kali biaya adalah {rp(cost * 3)}. {cost * 3 > 10_000_000 ? 'Ini lebih besar dari Rp 10.000.000, jadi ini yang dipakai.' : 'Yang dipakai Rp 10.000.000, karena itu batas terendahnya.'}
      </p>

      {rows === null ? (
        !error && <p className="flex items-center gap-2 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat…</p>
      ) : (
        <ul className="divide-y divide-slate-200 border-y border-slate-200">
          {session.participants.map((p) => {
            const r = rows.find((x) => x.employeeId === p.employeeId);
            const id = `surat-${p.employeeId}`;
            return (
              <li key={p.employeeId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <input
                  id={id}
                  type="checkbox"
                  className="h-5 w-5"
                  disabled={busy || !sendable(r)}
                  checked={picked.includes(p.employeeId)}
                  onChange={() => setPicked((v) => (v.includes(p.employeeId) ? v.filter((x) => x !== p.employeeId) : [...v, p.employeeId]))}
                />
                <label htmlFor={id} className="min-w-0 flex-1 basis-44">
                  <span className="block font-semibold text-slate-900">{p.employee.fullName}</span>
                  <span className="block text-sm text-slate-600">{p.employee.position.title}, {p.employee.outlet.name}</span>
                  {r?.bond?.state === 'DECLINED' && <span className="block text-slate-800">&ldquo;{r.bond.declineReason}&rdquo;</span>}
                </label>
                <span className="text-sm text-slate-700">{r && CONTRACT[r.contract]}</span>
                {r?.bond ? (
                  <span className="flex items-center gap-2">
                    <BondTag state={r.bond.state} />
                    <button type="button" onClick={() => openBond(r.bond!)} aria-label={`Lihat surat ${p.employee.fullName}`} className="btn btn-sm btn-ghost">Lihat surat</button>
                  </span>
                ) : (
                  <span className="text-sm text-slate-600">Belum dikirim</span>
                )}
              </li>
            );
          })}
          {session.participants.length === 0 && <li className="py-4 text-slate-700">Sesi ini belum punya peserta. Tambahkan lewat Ubah.</li>}
        </ul>
      )}
      <p className="text-sm text-slate-700">Kru membaca surat di HP, lalu tanda tangan atau menolak dengan alasan. Kalau ternyata tidak hadir, ikatannya tidak berlaku.</p>
      {error && <p role="alert" className="alert-error">{error}</p>}
      {notice && <p role="status" className="alert-success">{notice}</p>}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" disabled={busy} onClick={onClose} className="btn btn-ghost">Tutup</button>
        {open && (
          <button type="button" disabled={busy || picked.length === 0} onClick={send} className="btn btn-primary">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} {picked.length ? `Kirim ke HP ${picked.length} kru` : 'Kirim ke HP kru'}
          </button>
        )}
      </div>
    </Dialog>
  );
}
