'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import { apiBlob, apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import Dialog from '@/components/Dialog';
import ModulePage from '@/components/ModulePage';
import { outletTint } from '@/components/OutletCard';
import { type OutletOption, dayTime } from './shared';

interface Row {
  id: string; fullName: string; position: string; outletId: string; outlet: string;
  quran: { target: number; targetFull: number; done: number };
  prayer: { recorded: number; due: number; overLimit: number };
}
interface Recording { id: string; fullName: string; outlet: string; juz: number; surah: string; checkAyah: number; recordedAt: string; review: 'OK' | 'REJECTED' | null; reviewByName: string | null }
interface Overview { rows: Row[]; religionMissing: { id: string; fullName: string; outlet: string }[]; recordings: Recording[] }

/** Bacaan Al-Qur'an dan shalat kru periode ini, dengan rekaman untuk uji petik. */
export default function WorshipModule() {
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [outletId, setOutletId] = useState('');
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<{ row: Row; juz: string } | null>(null);

  useEffect(() => {
    apiFetch<OutletOption[]>('/outlets').then((l) => setOutlets(l.filter((o) => o.kind !== 'KANTOR'))).catch((e) => setError((e as Error).message));
  }, []);
  const load = useCallback(async () => {
    try {
      setData(await apiFetch<Overview>(`/worship${outletId ? `?outletId=${outletId}` : ''}`));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [outletId]);
  useEffect(() => {
    load();
  }, [load]);

  async function send(path: string, method: string, body: object) {
    try {
      await apiFetch(path, { method, body: JSON.stringify(body) });
      setTarget(null);
      await load();
    } catch (e) {
      setTarget(null);
      setError((e as Error).message);
    }
  }

  // Asisten SPV Pelayanan hanya melihat
  const canManage = getSessionUser()?.role !== 'ASST_SPV_SERVICE';
  const outlet = outlets.find((o) => o.id === outletId);
  const rows = data?.rows ?? [];
  const sum = (get: (r: Row) => number) => (data ? rows.reduce((n, r) => n + get(r), 0) : '–');
  return (
    <>
      <ModulePage
        bar={outlets.length > 1 && (
          <select aria-label="Outlet" value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input font-medium sm:w-auto sm:min-w-[20rem]">
            <option value="">Semua outlet</option>
            {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        )}
        tint={outlet && outletTint(outlet.name)}
        title={`Al-Qur'an dan shalat${outlet ? `, ${outlet.name}` : ''}`}
        subtitle="Kru Muslim, periode gaji yang sedang berjalan"
        total={['Juz selesai', sum((r) => r.quran.done)]}
        figures={[['Kru', data ? rows.length : '–'], ['Shalat tercatat', sum((r) => r.prayer.recorded)], ['Waktu shalat di jam kerja', sum((r) => r.prayer.due)]]}
      >
        {error && <p role="alert" className="alert-error m-4 sm:mx-8">{error}</p>}
        {!data ? (
          !error && <p className="flex items-center justify-center gap-2 p-10 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat data</p>
        ) : (
          <>
            {data.religionMissing.length > 0 && (
              <p className="bg-yellow-300 px-4 py-3 text-ink sm:px-8">
                <strong>{data.religionMissing.length} kru belum diisi agamanya</strong>, jadi belum dihitung: {data.religionMissing.slice(0, 5).map((e) => e.fullName).join(', ')}
                {data.religionMissing.length > 5 ? ', dan lainnya' : ''}. Lengkapi di Data Karyawan.
              </p>
            )}
            <div className="space-y-10 px-4 py-6 sm:px-8">
              {rows.length === 0 ? <p className="text-slate-600">Belum ada kru Muslim yang tercatat di sini.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left tabular-nums">
                    <thead>
                      <tr className="border-b-2 border-ink text-xs text-slate-700">
                        <th scope="col" className="py-3 pr-2 font-medium">Kru</th>
                        <th scope="col" className="px-2 py-3 text-right font-medium">Juz selesai</th>
                        <th scope="col" className="px-2 py-3 text-right font-medium">Target sampai hari ini</th>
                        <th scope="col" className="px-2 py-3 text-right font-medium">Shalat tercatat</th>
                        <th scope="col" className="px-2 py-3 text-right font-medium">Lewat batas waktu</th>
                        <th scope="col" className="py-3 pl-2 text-right font-medium">Target per periode</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {rows.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2.5 pr-2"><span className="font-semibold text-slate-900">{r.fullName}</span><span className="block text-xs text-slate-600">{outletId ? r.position : r.outlet}</span></td>
                          <td className="px-2 text-right font-semibold">{r.quran.done}</td>
                          <td className="px-2 text-right">{r.quran.target}</td>
                          <td className="px-2 text-right">{r.prayer.due ? `${r.prayer.recorded} dari ${r.prayer.due}` : '–'}</td>
                          <td className="px-2 text-right">{r.prayer.overLimit ? `${r.prayer.overLimit} kali` : '–'}</td>
                          <td className="whitespace-nowrap pl-2 text-right">
                            {r.quran.targetFull} juz {canManage && <button type="button" onClick={() => setTarget({ row: r, juz: String(r.quran.targetFull) })} aria-label={`Ubah target ${r.fullName}`} className="btn btn-sm btn-secondary ml-2">Ubah</button>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <section aria-labelledby="recordings">
                <h3 id="recordings" className="text-base font-semibold text-slate-900">Rekaman bacaan</h3>
                <p className="mb-2 text-slate-600">Satu ayat acak setiap selesai satu juz. Dengarkan sebagian saja. Juz yang rekamannya ditolak tidak dihitung. Rekaman dihapus setelah 1 bulan.</p>
                {data.recordings.length === 0 ? <p className="border-t-2 border-ink py-4 text-slate-600">Belum ada rekaman.</p> : (
                  <ul className="divide-y divide-slate-200 border-t-2 border-ink">
                    {data.recordings.map((j) => (
                      <li key={j.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                        <div className="min-w-0 flex-1 basis-60">
                          <p className="font-semibold text-slate-900">{j.fullName}, juz {j.juz}</p>
                          <p className="text-xs text-slate-600">{j.surah} ayat {j.checkAyah}, {dayTime(j.recordedAt)}{outletId ? '' : `, ${j.outlet}`}</p>
                        </div>
                        <Player id={j.id} onError={setError} />
                        {j.review ? (
                          <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${j.review === 'OK' ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-700 text-white'}`}>{j.review === 'OK' ? 'Sesuai' : 'Ditolak'}, {j.reviewByName}</span>
                        ) : canManage && (
                          <span className="flex gap-2">
                            <button type="button" onClick={() => send(`/worship/recordings/${j.id}/review`, 'POST', { ok: true })} className="btn btn-sm btn-dark">Sesuai</button>
                            <button type="button" onClick={() => send(`/worship/recordings/${j.id}/review`, 'POST', { ok: false })} className="btn btn-sm btn-danger-outline">Tolak</button>
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </>
        )}
      </ModulePage>
      {target && (
        <Dialog title={`Target ${target.row.fullName}`} onClose={() => setTarget(null)}>
          <form onSubmit={(e) => { e.preventDefault(); send(`/worship/targets/${target.row.id}`, 'PUT', { targetJuz: Number(target.juz) }); }} className="space-y-4">
            <label className="block space-y-1">
              <span className="font-medium">Berapa juz per periode gaji?</span>
              <input required type="number" min={1} max={30} value={target.juz} onChange={(e) => setTarget({ ...target, juz: e.target.value })} className="input" />
            </label>
            <p className="text-slate-600">30 juz berarti satu kali khatam. Kecilkan untuk kru yang belum lancar membaca.</p>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setTarget(null)} className="btn btn-ghost">Batal</button><button type="submit" className="btn btn-primary">Simpan</button></div>
          </form>
        </Dialog>
      )}
    </>
  );
}

/** Rekaman bersifat pribadi: baru diunduh (dengan token) saat ingin didengar. */
function Player({ id, onError }: { id: string; onError: (m: string) => void }) {
  const [src, setSrc] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const url = useRef<string | null>(null);
  useEffect(() => () => { if (url.current) URL.revokeObjectURL(url.current); }, []);
  async function play() {
    setBusy(true);
    try {
      url.current = URL.createObjectURL(await apiBlob(`/worship/recordings/${id}/audio`));
      setSrc(url.current);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return src ? (
    <audio controls autoPlay src={src} className="h-9 w-60 max-w-full" />
  ) : (
    <button type="button" disabled={busy} onClick={play} className="btn btn-sm btn-secondary">{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />} Dengarkan</button>
  );
}
