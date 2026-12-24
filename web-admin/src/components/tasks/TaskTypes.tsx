'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import Dialog from '@/components/Dialog';
import ModulePage from '@/components/ModulePage';
import { type Audience, type TaskType, guideLines, photoSrc, shrinkPhoto } from './shared';

/** Pustaka jenis tugas: foto apa yang diminta dan arti nilai 5, 3, dan 1. */
export default function TaskTypes() {
  const [audience, setAudience] = useState<Audience>('CREW');
  const [types, setTypes] = useState<TaskType[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<TaskType | 'new' | null>(null);

  const load = useCallback(async () => {
    try {
      setTypes(await apiFetch<TaskType[]>(`/tasks/types?audience=${audience}&all=1`));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [audience]);
  useEffect(() => {
    setTypes(null);
    load();
  }, [load]);

  return (
    <>
      <ModulePage
        bar={
          <select aria-label="Untuk siapa" value={audience} onChange={(e) => setAudience(e.target.value as Audience)} className="input font-medium sm:w-auto sm:min-w-[16rem]">
            <option value="CREW">Tugas kru</option>
            <option value="HEAD">Tugas kepala cabang</option>
          </select>
        }
        title="Jenis tugas"
        subtitle="Petunjuk foto dan arti nilai yang sama untuk semua outlet"
        total={['Jenis aktif', types ? types.filter((t) => t.isActive).length : '–']}
        actions={<button type="button" onClick={() => setEditing('new')} className="btn btn-primary"><Plus className="h-4 w-4" aria-hidden /> Tambah jenis</button>}
      >
        {error && <p role="alert" className="alert-error m-4 sm:mx-8">{error}</p>}
        {!types ? (
          !error && <p className="flex items-center justify-center gap-2 p-10 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat jenis tugas</p>
        ) : (
          <ul className="divide-y divide-slate-200 px-4 sm:px-8">
            {types.map((t) => (
              <li key={t.id} className="grid gap-x-8 gap-y-3 py-4 lg:grid-cols-[14rem_minmax(0,1fr)_minmax(0,1fr)_auto]">
                <div>
                  <p className="font-semibold text-slate-900">{t.name}</p>
                  {!t.isActive && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-xs font-medium text-slate-800">Tidak dipakai</span>}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {t.exampleUrl ? <img src={photoSrc(t.exampleUrl)} alt={`Contoh foto ${t.name}`} className="mt-2 h-20 rounded object-cover" /> : t.proof === 'PHOTO' && <p className="mt-1 text-xs text-slate-600">Belum ada contoh foto</p>}
                </div>
                <div><p className="text-xs text-slate-600">Yang harus terlihat</p><ul className="list-disc pl-5">{guideLines(t.photoGuide).map((g) => <li key={g}>{g}</li>)}</ul></div>
                <div><p className="text-xs text-slate-600">Arti nilai</p><p>5: {t.score5}</p><p>3: {t.score3}</p><p>1: {t.score1}</p></div>
                <button type="button" onClick={() => setEditing(t)} aria-label={`Ubah ${t.name}`} className="btn btn-sm btn-secondary self-start justify-self-start">Ubah</button>
              </li>
            ))}
          </ul>
        )}
      </ModulePage>
      {editing && <TypeForm audience={audience} type={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </>
  );
}

function TypeForm({ audience, type, onClose, onSaved }: { audience: Audience; type: TaskType | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    name: type?.name ?? '', photoGuide: type?.photoGuide ?? '', score5: type?.score5 ?? '', score3: type?.score3 ?? '', score1: type?.score1 ?? '',
    needsBefore: type?.needsBefore ?? false, isActive: type?.isActive ?? true,
  });
  const [example, setExample] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const text = (k: 'name' | 'photoGuide' | 'score5' | 'score3' | 'score1') => ({ value: form[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value }) });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch(type ? `/tasks/types/${type.id}` : '/tasks/types', { method: type ? 'PUT' : 'POST', body: JSON.stringify({ audience, ...form, ...(example && { exampleBase64: example }) }) });
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <Dialog wide title={type ? `Ubah ${type.name}` : 'Jenis tugas baru'} onClose={() => !saving && onClose()}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block space-y-1"><span className="font-medium">Nama tugas</span><input required maxLength={100} {...text('name')} className="input" /></label>
        <label className="block space-y-1"><span className="font-medium">Yang harus terlihat di foto (satu baris per syarat)</span><textarea required rows={4} maxLength={1000} {...text('photoGuide')} className="input" /></label>
        {(['score5', 'score3', 'score1'] as const).map((k) => (
          <label key={k} className="block space-y-1"><span className="font-medium">Arti nilai {k.slice(-1)}</span><input required maxLength={200} {...text(k)} className="input" /></label>
        ))}
        {type?.proof !== 'DAILY_REPORT' && (
          <>
            <label className="block space-y-1">
              <span className="font-medium">Contoh foto yang benar (opsional)</span>
              <input
                type="file" accept="image/*" className="input"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return setExample(null);
                  try {
                    setExample(await shrinkPhoto(file));
                    setError(null);
                  } catch (err) {
                    setError((err as Error).message);
                  }
                }}
              />
            </label>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {(example || type?.exampleUrl) && <img src={example ?? photoSrc(type!.exampleUrl!)} alt="Contoh foto" className="h-32 rounded object-cover" />}
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.needsBefore} onChange={(e) => setForm({ ...form, needsBefore: e.target.checked })} className="h-4 w-4" /> Butuh foto sebelum dan sesudah</label>
          </>
        )}
        <label className="flex items-center gap-2"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} className="h-4 w-4" /> Bisa dipilih saat memberi tugas</label>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={saving} onClick={onClose} className="btn btn-ghost">Batal</button>
          <button type="submit" disabled={saving} className="btn btn-primary">{saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Simpan</button>
        </div>
      </form>
    </Dialog>
  );
}
