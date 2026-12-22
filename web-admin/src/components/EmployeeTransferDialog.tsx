'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { todayYmd } from '@/lib/ymd';
import Dialog from '@/components/Dialog';
import type { EmployeeRecord, OutletOption, PositionOption } from '@/components/EmployeeDialog';

interface Transfer {
  id: string;
  status: 'PENDING' | 'DONE' | 'CANCELLED';
  effectiveDate: string;
  reason: string;
  createdAt: string;
  fromOutlet: { name: string };
  toOutlet: { name: string };
  fromPosition: { id: string; title: string };
  toPosition: { id: string; title: string };
  legalDoc: { docNumber: string; status: string } | null;
  createdBy: { username: string; profile: { fullName: string } | null };
}

const STATUS: Record<Transfer['status'], [string, string]> = {
  PENDING: ['Menunggu tanggal berlaku', 'bg-amber-50 text-amber-800 border-amber-200'],
  DONE: ['Sudah pindah', 'bg-emerald-50 text-emerald-800 border-emerald-200'],
  CANCELLED: ['Dibatalkan', 'bg-slate-50 text-slate-500 border-slate-200'],
};
// Penanda tangan terakhir dari Surat & Kontrak dipakai lagi
const SIGNATORY_KEY = 'hris-legal-signatory';
const longDate = (ymd: string) =>
  new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${ymd.slice(0, 10)}T00:00:00Z`));

function readSignatory(): { name: string; role: string } {
  try {
    const v = JSON.parse(localStorage.getItem(SIGNATORY_KEY) ?? 'null');
    if (v && typeof v.name === 'string' && typeof v.role === 'string') return v;
  } catch {
    // Penyimpanan browser tidak tersedia
  }
  return { name: '', role: '' };
}

/** Mutasi karyawan ke cabang lain, langsung atau terjadwal, beserta riwayatnya. */
export default function EmployeeTransferDialog({ employee, onClose, onDone }: { employee: EmployeeRecord; onClose: () => void; onDone: (msg: string) => void }) {
  const today = todayYmd();
  const [history, setHistory] = useState<Transfer[] | null>(null);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [positions, setPositions] = useState<PositionOption[]>([]);
  const [form, setForm] = useState(() => {
    const sig = readSignatory();
    return { toOutletId: '', toPositionId: employee.positionId, effectiveDate: today, reason: '', createDoc: false, signatoryName: sig.name, signatoryRole: sig.role };
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    apiFetch<Transfer[]>(`/employee-transfers/employee/${employee.id}`)
      .then(setHistory)
      .catch((e) => setError((e as Error).message));
  }, [employee.id]);

  useEffect(() => {
    load();
    Promise.all([apiFetch<OutletOption[]>('/outlets'), apiFetch<PositionOption[]>('/employees/positions')])
      .then(([o, p]) => {
        setOutlets(o.filter((x) => x.id !== employee.outletId));
        setPositions(p);
      })
      .catch((e) => setError((e as Error).message));
  }, [load, employee.outletId]);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [key]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value });
  const pending = history?.find((t) => t.status === 'PENDING');
  const target = outlets.find((o) => o.id === form.toOutletId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const t = await apiFetch<Transfer>(`/employee-transfers/employee/${employee.id}`, {
        method: 'POST',
        body: JSON.stringify({
          toOutletId: form.toOutletId,
          toPositionId: form.toPositionId,
          effectiveDate: form.effectiveDate,
          reason: form.reason,
          ...(form.createDoc && { createDoc: true, signatoryName: form.signatoryName, signatoryRole: form.signatoryRole }),
        }),
      });
      if (form.createDoc) localStorage.setItem(SIGNATORY_KEY, JSON.stringify({ name: form.signatoryName, role: form.signatoryRole }));
      onDone(
        t.status === 'DONE'
          ? `${employee.fullName} sudah pindah ke ${t.toOutlet.name}.`
          : `${employee.fullName} akan pindah ke ${t.toOutlet.name} pada ${longDate(t.effectiveDate)}.`,
      );
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function cancel(t: Transfer) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/employee-transfers/${t.id}/cancel`, { method: 'POST' });
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog wide title={`Mutasi ${employee.fullName}`} onClose={() => !busy && onClose()}>
      <div className="space-y-4 text-sm">
        <p className="text-slate-600">
          Sekarang di <b className="text-slate-900">{employee.outlet.name}</b> sebagai {employee.position.title}.
        </p>

        {pending ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
            Sudah ada mutasi ke {pending.toOutlet.name} yang menunggu tanggal {longDate(pending.effectiveDate)}. Batalkan dulu di riwayat
            bawah bila ingin menggantinya.
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="space-y-1">
                <span className="text-slate-700">Cabang tujuan</span>
                <select required value={form.toOutletId} onChange={set('toOutletId')} className="input">
                  <option value="">Pilih cabang</option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>{o.name}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-700">Jabatan di cabang baru</span>
                <select required value={form.toPositionId} onChange={set('toPositionId')} className="input">
                  {positions.map((p) => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-700">Tanggal berlaku</span>
                <input type="date" required min={today} value={form.effectiveDate} onChange={set('effectiveDate')} className="input" />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-slate-700">Alasan</span>
              <textarea required maxLength={500} rows={2} value={form.reason} onChange={set('reason')} className="input" placeholder="Misalnya: penguatan tim cabang baru" />
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.createDoc} onChange={set('createDoc')} />
              Terbitkan SK Mutasi sekaligus (nomor surat otomatis, tampil di Cabang → Surat & Kontrak)
            </label>
            {form.createDoc && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-slate-700">Nama penanda tangan</span>
                  <input required maxLength={100} value={form.signatoryName} onChange={set('signatoryName')} className="input" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-700">Jabatan penanda tangan</span>
                  <input required maxLength={100} value={form.signatoryRole} onChange={set('signatoryRole')} className="input" />
                </label>
              </div>
            )}
            <p className="text-xs text-slate-500">
              {form.effectiveDate <= today
                ? 'Berlaku hari ini: karyawan langsung pindah.'
                : `Karyawan pindah otomatis pada ${longDate(form.effectiveDate)}; sampai saat itu tetap di cabang lama.`}{' '}
              Jadwal di cabang lama mulai tanggal itu dihapus (yang sudah ada absennya tetap), jabatan kepala cabang lama dilepas, dan gaji periode
              berjalan dihitung di cabang baru.
            </p>
            {error && <p role="alert" className="alert-error">{error}</p>}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" disabled={busy} onClick={onClose} className="btn btn-ghost px-4">Batal</button>
              <button type="submit" disabled={busy || !form.toOutletId} className="btn btn-primary px-4">
                {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                {form.effectiveDate <= today ? `Pindahkan${target ? ` ke ${target.name}` : ''}` : 'Jadwalkan mutasi'}
              </button>
            </div>
          </form>
        )}
        {pending && error && <p role="alert" className="alert-error">{error}</p>}

        <section className="space-y-2 border-t border-slate-100 pt-3">
          <h3 className="font-semibold text-slate-900">Riwayat mutasi</h3>
          {!history ? (
            <p className="text-slate-500">Memuat…</p>
          ) : history.length === 0 ? (
            <p className="text-slate-500">Belum pernah dimutasi.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {history.map((t) => (
                <li key={t.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                  <div>
                    <p className="flex flex-wrap items-center gap-1.5 font-medium text-slate-900">
                      {t.fromOutlet.name} <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-label="ke" /> {t.toOutlet.name}
                      {t.fromPosition.id !== t.toPosition.id && (
                        <span className="font-normal text-slate-600">· {t.fromPosition.title} → {t.toPosition.title}</span>
                      )}
                    </p>
                    <p className="text-xs text-slate-600">
                      Berlaku {longDate(t.effectiveDate)} · {t.reason}
                    </p>
                    <p className="text-xs text-slate-500">
                      Dicatat {t.createdBy.profile?.fullName ?? t.createdBy.username}
                      {t.legalDoc && ` · SK ${t.legalDoc.docNumber}${t.legalDoc.status === 'CANCELLED' ? ' (dibatalkan)' : ''}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded border px-2 py-0.5 text-xs font-medium ${STATUS[t.status][1]}`}>{STATUS[t.status][0]}</span>
                    {t.status === 'PENDING' && (
                      <button type="button" disabled={busy} onClick={() => cancel(t)} className="btn btn-sm btn-danger-outline">
                        Batalkan
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Dialog>
  );
}
