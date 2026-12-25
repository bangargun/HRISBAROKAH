'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import { BOND_STATE, openBond, rp, type BondState, type TrainingBond } from '@/lib/trainingBond';
import Dialog from '@/components/Dialog';
import ModulePage from '@/components/ModulePage';
import { outletTint } from '@/components/OutletCard';
import { CELL, HEAD_ROW } from '@/components/kpi/shared';
import { ListBody, OutletOption, Reload, longDate } from './shared';

/** Yang perlu dilihat lebih dulu tampil di atas. */
const ORDER: BondState[] = ['DUE', 'DECLINED', 'PENDING', 'ACTIVE', 'PAID', 'ENDED', 'CLOSED', 'VOID', 'CANCELLED'];

export const BondTag = ({ state }: { state: BondState }) => (
  <span className={`inline-block rounded px-2 py-0.5 text-sm font-semibold ${BOND_STATE[state].tint}`}>{BOND_STATE[state].text}</span>
);

/** Ikatan dinas dari training eksternal berbayar: siapa yang terikat, sampai kapan, dan ganti rugi yang belum dibayar. */
export default function BondsTab({ canManage, outlets }: { canManage: boolean; outlets: OutletOption[] }) {
  const isStoreManager = getSessionUser()?.role === 'STORE_MANAGER';
  const [rows, setRows] = useState<TrainingBond[] | null>(null);
  const [outletId, setOutletId] = useState('');
  const [state, setState] = useState<BondState | ''>('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<TrainingBond | null>(null);

  const load = useCallback(() => {
    apiFetch<TrainingBond[]>(`/training/bonds${outletId ? `?outletId=${outletId}` : ''}`)
      .then((d) => {
        setRows(d);
        setError(null);
      })
      .catch((e) => setError((e as Error).message));
  }, [outletId]);
  useEffect(load, [load]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (rows ?? [])
      .filter((b) => (!state || b.state === state) && (!q || [b.employeeName, b.title, b.docNumber].some((v) => v.toLowerCase().includes(q))))
      .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));
  }, [rows, state, query]);

  async function settle(b: TrainingBond, paid: boolean) {
    setBusy(b.id);
    setError(null);
    try {
      await apiFetch(`/training/bonds/${b.id}/settle`, { method: 'POST', body: JSON.stringify({ paid }) });
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const outlet = outlets.find((o) => o.id === outletId);
  const of = (s: BondState) => (rows ? rows.filter((b) => b.state === s) : []);

  return (
    <>
      <ModulePage
        bar={
          <>
            {!isStoreManager && (
              <select aria-label="Outlet" value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input font-medium sm:w-auto sm:min-w-[16rem]">
                <option value="">Semua outlet</option>
                {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            )}
            <select aria-label="Status ikatan" value={state} onChange={(e) => setState(e.target.value as BondState | '')} className="input font-medium sm:w-auto">
              <option value="">Semua status</option>
              {ORDER.map((s) => <option key={s} value={s}>{BOND_STATE[s].text}</option>)}
            </select>
            <div className="relative min-w-0 flex-1 basis-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
              <input type="search" aria-label="Cari surat training" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama kru, training, atau nomor" className="input pl-9" />
            </div>
            <Reload onClick={load} />
          </>
        }
        tint={outlet && outletTint(outlet.name)}
        title="Ikatan training"
        subtitle="Hanya dari training eksternal berbayar. Ganti rugi dicatat di sini, tidak dipotong otomatis dari gaji."
        total={['Masih terikat', rows ? of('ACTIVE').length : '–']}
        figures={[
          ['Menunggu tanda tangan', rows ? of('PENDING').length : '–'],
          ['Ganti rugi belum dibayar', rows ? rp(of('DUE').reduce((n, b) => n + b.penalty, 0)) : '–'],
        ]}
      >
        <ListBody error={error} rows={rows} shown={shown.length} empty="Belum ada surat training. Buat sesi eksternal berbayar di Jadwal Pelatihan, lalu kirim suratnya dari sana.">
          <table className="w-full text-left">
            <thead>
              <tr className={HEAD_ROW}>
                <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">Kru</th>
                <th scope="col" className={`${CELL} font-medium`}>Training</th>
                <th scope="col" className={`${CELL} font-medium`}>Terikat sampai</th>
                <th scope="col" className={`${CELL} text-right font-medium`}>Ganti rugi</th>
                <th scope="col" className="py-3 pl-2 pr-4 font-medium sm:pr-8">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {shown.map((b) => (
                <tr key={b.id} className="align-top hover:bg-slate-50">
                  <td className="py-3 pl-4 pr-2 sm:pl-8">
                    <span className="font-semibold text-slate-900">{b.employeeName}</span>
                    <span className="block text-sm text-slate-600">{b.positionTitle}, {b.outletName}</span>
                    {b.exitDate && <span className="block text-sm text-slate-600">Keluar {longDate(b.exitDate)}</span>}
                    <span className="mt-1 block text-slate-700 md:hidden">{b.title}, terikat sampai {longDate(b.endDate)}, ganti rugi {rp(b.penalty)}</span>
                  </td>
                  <td className={CELL}>{b.title}<span className="block text-sm text-slate-600">{b.provider}, {longDate(b.date)}, biaya {rp(b.cost)}</span></td>
                  <td className={`${CELL} whitespace-nowrap`}>{longDate(b.endDate)}</td>
                  <td className={`${CELL} whitespace-nowrap text-right font-semibold tabular-nums`}>{rp(b.penalty)}</td>
                  <td className="py-3 pl-2 pr-4 sm:pr-8">
                    <BondTag state={b.state} />
                    {b.state === 'DECLINED' && <span className="mt-1 block text-slate-800">&ldquo;{b.declineReason}&rdquo;</span>}
                    {b.state === 'CANCELLED' && <span className="mt-1 block text-sm text-slate-700">{b.cancelReason}</span>}
                    {b.state === 'PAID' && b.settledAt && <span className="mt-1 block text-sm text-slate-700">Dicatat {longDate(b.settledAt)}</span>}
                    <span className="-ml-2 mt-1.5 flex flex-wrap gap-1">
                      <button type="button" onClick={() => openBond(b)} aria-label={`Lihat surat ${b.employeeName}`} className="btn btn-sm btn-ghost">Lihat surat</button>
                      <button type="button" onClick={() => openBond(b, true)} aria-label={`Cetak surat ${b.employeeName}`} className="btn btn-sm btn-ghost">Cetak</button>
                      {canManage && b.state === 'DUE' && <button type="button" disabled={busy === b.id} onClick={() => settle(b, true)} className="btn btn-sm btn-ghost">Sudah dibayar</button>}
                      {canManage && b.state === 'PAID' && <button type="button" disabled={busy === b.id} onClick={() => settle(b, false)} className="btn btn-sm btn-ghost">Belum dibayar</button>}
                      {canManage && ['PENDING', 'ACTIVE', 'DUE'].includes(b.state) && <button type="button" onClick={() => setCancelling(b)} className="btn btn-sm btn-ghost">{b.state === 'PENDING' ? 'Batalkan' : 'Bebaskan'}</button>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ListBody>
      </ModulePage>
      {cancelling && (
        <CancelDialog
          bond={cancelling}
          onClose={() => setCancelling(null)}
          onDone={() => {
            setCancelling(null);
            load();
          }}
        />
      )}
    </>
  );
}

function CancelDialog({ bond, onClose, onDone }: { bond: TrainingBond; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = bond.state === 'PENDING' ? 'Batalkan surat' : 'Bebaskan dari ikatan';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/training/bonds/${bond.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <Dialog title={label} onClose={() => !saving && onClose()}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-slate-800">
          {bond.employeeName} tidak lagi terikat {bond.title}, dan ganti rugi {rp(bond.penalty)} tidak ditagih. Ini tidak bisa dikembalikan.
        </p>
        <label className="block space-y-1">
          <span className="field-label">Alasan, dibaca juga oleh kru</span>
          <textarea required rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className="input" />
        </label>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" disabled={saving} onClick={onClose} className="btn btn-ghost">Kembali</button>
          <button type="submit" disabled={saving || !reason.trim()} className="btn btn-primary">
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {label}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
