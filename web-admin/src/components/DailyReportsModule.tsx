'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, Loader2, RefreshCw } from 'lucide-react';
import { outletTint } from '@/components/OutletCard';
import { apiFetch } from '@/lib/api';
import { BACKEND_API, getSessionUser } from '@/lib/auth';
import Dialog from '@/components/Dialog';
import ModulePage from '@/components/ModulePage';

interface ChecklistItem {
  key: string;
  title: string;
  category: string;
  targetTime: string;
  description: string;
}

interface Photo {
  itemKey: string;
  photoUrl: string;
  notes: string | null;
  submittedAt: string;
  submittedBy: { username: string; profile: { fullName: string } | null };
}

interface DayReport {
  date: string;
  total: number;
  outlets: { outlet: { id: string; name: string }; targets: Record<string, string>; photos: Photo[] }[];
}

const BACKEND_ORIGIN = BACKEND_API.replace(/\/api\/v1\/?$/, '');
const timeFmt = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });

function localYmd(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Perkecil foto (sisi terpanjang 1600 px, JPEG) agar di bawah batas 2 MB server. */
function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('File bukan gambar yang bisa dibaca'));
    };
    img.src = url;
  });
}

/** Laporan harian cabang: 14 foto checklist operasional per cabang per hari, dari database. */
export default function DailyReportsModule() {
  const role = getSessionUser()?.role;
  const today = localYmd();
  const yesterday = localYmd(new Date(Date.now() - 86_400_000));

  const [checklist, setChecklist] = useState<{ categories: Record<string, string>; items: ChecklistItem[] } | null>(null);
  const [date, setDate] = useState(today);
  const [report, setReport] = useState<DayReport | null>(null);
  const [outletId, setOutletId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState<ChecklistItem | null>(null);
  const [viewing, setViewing] = useState<{ item: ChecklistItem; photo: Photo } | null>(null);

  // Laporan hanya bisa diisi untuk hari ini atau kemarin (closing lewat tengah malam)
  const canSubmit = (role === 'STORE_MANAGER' || role === 'SUPER_ADMIN' || role === 'HR_ADMIN' || role === 'AREA_MANAGER') &&
    (date === today || date === yesterday);

  useEffect(() => {
    apiFetch<{ categories: Record<string, string>; items: ChecklistItem[] }>('/daily-reports/checklist')
      .then(setChecklist)
      .catch((e) => setError((e as Error).message));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await apiFetch<DayReport>(`/daily-reports?date=${date}`);
      setReport(r);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  // Kepala Cabang hanya punya satu cabang, jadi langsung halaman cabangnya
  const outlets = report?.outlets ?? [];
  const current = outlets.length === 1 ? outlets[0] : outlets.find((o) => o.outlet.id === outletId);
  const photoOf = new Map((current?.photos ?? []).map((p) => [p.itemKey, p]));
  const categories = checklist ? Object.keys(checklist.categories) : [];
  const total = report?.total ?? 0;
  const sent = outlets.reduce((n, o) => n + o.photos.length, 0);
  const dayLabel = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(date));
  const bar = (done: number) => (
    <span className="block h-1.5 w-full max-w-[16rem] overflow-hidden rounded-full bg-slate-200" aria-hidden>
      <span className="block h-1.5 rounded-full bg-emerald-600" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
    </span>
  );
  const status = (done: number) => (
    <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${done === total ? 'bg-emerald-100 text-emerald-900' : 'bg-yellow-300 text-ink'}`}>
      {done === total ? 'Lengkap' : done === 0 ? 'Belum ada foto' : `Kurang ${total - done} foto`}
    </span>
  );

  return (
    <>
      <ModulePage
        bar={
          <>
            {outlets.length > 1 && (
              <select aria-label="Outlet" value={current?.outlet.id ?? ''} onChange={(e) => setOutletId(e.target.value)} className="input font-medium sm:w-auto sm:min-w-[20rem]">
                <option value="">Semua outlet</option>
                {outlets.map(({ outlet }) => <option key={outlet.id} value={outlet.id}>{outlet.name}</option>)}
              </select>
            )}
            <input aria-label="Tanggal laporan" type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className="input w-auto" />
            <button type="button" onClick={load} disabled={loading} aria-label="Muat ulang" title="Muat ulang" className="btn btn-secondary ml-auto w-11 shrink-0 px-0 sm:w-10">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden />
            </button>
            {current && outlets.length > 1 && <button type="button" onClick={() => setOutletId('')} className="btn btn-dark shrink-0">Selesai</button>}
          </>
        }
        tint={current && outletTint(current.outlet.name)}
        title={current ? current.outlet.name : 'Laporan harian cabang'}
        subtitle={dayLabel}
        total={['Foto masuk', report ? `${current ? current.photos.length : sent} / ${current ? total : total * outlets.length}` : '–']}
        figures={
          !report || current
            ? []
            : [
                ['Lengkap', outlets.filter((o) => o.photos.length === total).length],
                ['Belum lengkap', outlets.filter((o) => o.photos.length > 0 && o.photos.length < total).length],
                ['Belum ada foto', outlets.filter((o) => o.photos.length === 0).length],
              ]
        }
      >
        {error ? (
          <p role="alert" className="alert-error m-4 sm:mx-8">{error}</p>
        ) : !report || !checklist ? (
          <p className="flex items-center justify-center gap-2 p-10 text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat laporan…
          </p>
        ) : outlets.length === 0 ? (
          <p className="p-10 text-center text-slate-600">Belum ada cabang aktif.</p>
        ) : !current ? (
          <table className="w-full text-left">
            <thead>
              <tr className="border-b-2 border-ink text-xs text-slate-700">
                <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">Outlet</th>
                <th scope="col" className="hidden w-1/3 px-2 py-3 font-medium md:table-cell">Kemajuan</th>
                <th scope="col" className="px-2 py-3 text-right font-medium">Foto</th>
                <th scope="col" className="py-3 pl-2 pr-4 text-right font-medium sm:pr-8">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {outlets.map(({ outlet, photos }) => (
                <tr key={outlet.id} onClick={() => setOutletId(outlet.id)} className="cursor-pointer hover:bg-slate-50">
                  <td className="py-3 pl-4 pr-2 sm:pl-8">
                    <button type="button" className="text-left font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900">{outlet.name}</button>
                  </td>
                  <td className="hidden px-2 py-3 md:table-cell">{bar(photos.length)}</td>
                  <td className="whitespace-nowrap px-2 py-3 text-right tabular-nums">{photos.length} / {total}</td>
                  <td className="py-3 pl-2 pr-4 text-right sm:pr-8">{status(photos.length)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <>
            {current.photos.length < total && (
              <p className="bg-yellow-300 px-4 py-3 font-medium text-ink sm:px-8">
                Kurang {total - current.photos.length} dari {total} foto.{!canSubmit && ' Laporan tanggal ini hanya bisa dilihat.'}
              </p>
            )}
            <div className="grid items-start gap-x-12 gap-y-8 px-4 py-6 sm:px-8 lg:grid-cols-2">
              {categories.map((cat) => (
                <section key={cat}>
                  <h3 className="border-b-2 border-ink pb-2 text-base font-semibold text-slate-900">{checklist.categories[cat]}</h3>
                  <ul className="divide-y divide-slate-200">
                    {checklist.items.filter((i) => i.category === cat).map((item) => {
                      const photo = photoOf.get(item.key);
                      return (
                        <li key={item.key} className="flex items-start gap-3 py-3">
                          {photo ? (
                            <button
                              type="button"
                              onClick={() => setViewing({ item, photo })}
                              className="h-16 w-16 shrink-0 overflow-hidden rounded-md border border-slate-200"
                              aria-label={`Lihat foto ${item.title}`}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={`${BACKEND_ORIGIN}${photo.photoUrl}`} alt="" className="h-full w-full object-cover" />
                            </button>
                          ) : (
                            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-dashed border-slate-400 text-slate-500">
                              <Camera className="h-5 w-5" aria-hidden />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-slate-900">{item.title}</p>
                            <p className="text-xs text-slate-600">{current.targets[item.key]}</p>
                            {photo ? (
                              <p className="mt-1 text-xs text-emerald-800">
                                <Check className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                                {timeFmt.format(new Date(photo.submittedAt))} oleh {photo.submittedBy.profile?.fullName ?? photo.submittedBy.username}
                                {photo.notes ? `. ${photo.notes}` : ''}
                              </p>
                            ) : (
                              <p className="mt-1 text-xs text-slate-600">Belum ada foto</p>
                            )}
                          </div>
                          {canSubmit && (
                            <button type="button" onClick={() => setUploading(item)} aria-label={`${photo ? 'Ganti foto' : 'Unggah foto'}: ${item.title}`} className="btn btn-sm btn-secondary shrink-0">
                              {photo ? 'Ganti foto' : 'Unggah foto'}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
      </ModulePage>

      {uploading && current && (
        <UploadDialog
          item={uploading}
          date={date}
          outlet={current.outlet}
          sendOutletId={role !== 'STORE_MANAGER'}
          onClose={() => setUploading(null)}
          onSaved={() => {
            setUploading(null);
            load();
          }}
        />
      )}

      {viewing && (
        <Dialog wide title={viewing.item.title} onClose={() => setViewing(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${BACKEND_ORIGIN}${viewing.photo.photoUrl}`} alt={viewing.item.title} className="max-h-[60vh] w-full rounded-md object-contain" />
          <p className="text-slate-700">{viewing.item.description}</p>
          <p className="text-xs text-slate-500">
            Dikirim {new Date(viewing.photo.submittedAt).toLocaleString('id-ID')} oleh{' '}
            {viewing.photo.submittedBy.profile?.fullName ?? viewing.photo.submittedBy.username}
            {viewing.photo.notes ? ` · ${viewing.photo.notes}` : ''}
          </p>
        </Dialog>
      )}
    </>
  );
}

function UploadDialog({
  item,
  date,
  outlet,
  sendOutletId,
  onClose,
  onSaved,
}: {
  item: ChecklistItem;
  date: string;
  outlet: { id: string; name: string };
  sendOutletId: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setPhoto(await compressImage(file));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!photo) {
      setError('Pilih foto terlebih dahulu');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/daily-reports/${date}/${item.key}`, {
        method: 'PUT',
        body: JSON.stringify({ photoBase64: photo, notes, ...(sendOutletId && { outletId: outlet.id }) }),
      });
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <Dialog title={`${item.title} · ${outlet.name}`} onClose={() => !saving && onClose()}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-slate-600">{item.description}</p>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={pick} className="sr-only" />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex w-full items-center justify-center overflow-hidden rounded-md border border-dashed border-slate-300 bg-slate-50 text-slate-600 hover:bg-slate-100"
          style={{ minHeight: 160 }}
        >
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="Pratinjau" className="max-h-64 w-full object-contain" />
          ) : (
            <span className="flex items-center gap-2 py-12">
              <Camera className="h-5 w-5" aria-hidden /> Pilih atau ambil foto
            </span>
          )}
        </button>
        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Catatan (opsional)</span>
          <input
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="input"
          />
        </label>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" disabled={saving} onClick={onClose} className="btn btn-ghost px-4">
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="btn btn-primary px-4"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            Kirim foto
          </button>
        </div>
      </form>
    </Dialog>
  );
}
