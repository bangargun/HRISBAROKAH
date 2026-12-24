'use client';

import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { type Task, clock, dayTime, guideLines, photoSrc } from './shared';

const place = (t: Task) =>
  t.outsideOutlet === null ? 'lokasi tidak terbaca' : t.outsideOutlet ? `${t.distanceM!.toLocaleString('id-ID')} m dari outlet` : 'lokasi di outlet';

/** Satu laporan foto dinilai 1 sampai 5, lalu lanjut ke laporan berikutnya. */
export default function RatePanel({ task: t, left, onDone }: { task: Task; left: number; onDone: (text: string) => void }) {
  const [score, setScore] = useState<number | null>(t.late ? 1 : null);
  const [note, setNote] = useState('');
  const [retaking, setRetaking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(path: string, body: object, done: string) {
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/tasks/${t.id}/${path}`, { method: 'POST', body: JSON.stringify(body) });
      onDone(done);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  const photos: [string, string][] = t.report
    ? t.report.photos.map((u, i) => [u, `Foto laporan harian ${i + 1}`])
    : [...(t.beforePhotoUrl ? [[t.beforePhotoUrl, 'Sebelum'] as [string, string]] : []), ...(t.photoUrl ? [[t.photoUrl, t.beforePhotoUrl ? 'Sesudah' : t.title] as [string, string]] : [])];

  return (
    <section aria-label={`Nilai ${t.title}`} className="grid gap-6 rounded-lg border border-slate-300 bg-white p-4 sm:p-6 lg:grid-cols-2">
      <div className="space-y-3">
        {t.report && <p className="font-medium">{t.report.photos.length} dari {t.report.total} foto Laporan Harian</p>}
        <div className={photos.length > 1 ? 'grid grid-cols-2 gap-2 sm:grid-cols-3' : ''}>
          {photos.map(([url, label]) => (
            <a key={url} href={photoSrc(url)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-md bg-ink-800">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoSrc(url)} alt={label} className={`w-full ${photos.length > 1 ? 'aspect-square object-cover' : 'max-h-96 object-contain'}`} />
              {photos.length > 1 && !t.report && <span className="block px-2 py-1 text-xs text-white">{label}</span>}
            </a>
          ))}
        </div>
        {t.submittedAt && (
          <p className={`rounded px-3 py-2 text-xs ${t.outsideOutlet ? 'bg-yellow-300 text-ink' : 'bg-ink-800 text-white'}`}>
            {t.outlet.name}, {dayTime(t.submittedAt)}{t.report ? '' : `, ${place(t)}`}
          </p>
        )}
      </div>

      <div className="space-y-4">
        <div>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="text-lg font-bold text-slate-900">{t.title}</h3>
            <span className={`rounded px-2 py-0.5 text-xs font-semibold ${t.late ? 'bg-rose-700 text-white' : 'bg-emerald-100 text-emerald-900'}`}>{t.late ? 'Terlambat' : 'Tepat waktu'}</span>
          </div>
          <p className="text-slate-700">{t.assignee.fullName}, batas {clock(t.dueAt)}{left > 0 ? `. ${left} laporan lagi setelah ini.` : '.'}</p>
          {t.note && <p className="mt-1">Catatan: {t.note}</p>}
        </div>
        <div>
          <p className="font-semibold text-slate-900">Yang harus terlihat di foto</p>
          <ul className="list-disc pl-5 text-slate-700">{guideLines(t.photoGuide).map((g) => <li key={g}>{g}</li>)}</ul>
        </div>
        <fieldset>
          <legend className="font-semibold text-slate-900">Nilai</legend>
          <div className="mt-2 grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n} type="button" aria-pressed={score === n} disabled={t.late && n > 1} onClick={() => setScore(n)}
                className={`min-h-12 rounded-md border-2 text-lg font-bold tabular-nums disabled:opacity-40 ${score === n ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-400 bg-white text-slate-900 hover:border-ink'}`}
              >
                {n}
              </button>
            ))}
          </div>
          <dl className="mt-2 space-y-0.5 text-xs text-slate-700">
            {t.type?.score5 && <div>5: {t.type.score5}</div>}
            {t.type?.score3 && <div>3: {t.type.score3}</div>}
            <div>1: {t.type?.score1 || 'paling buruk'}{t.type?.score5 ? '' : ', 5: paling bagus'}</div>
          </dl>
          {t.late && <p className="mt-1 text-xs font-medium text-rose-700">Laporan terlambat paling tinggi bernilai 1.</p>}
        </fieldset>
        <label className="block space-y-1">
          <span className="font-medium text-slate-800">{retaking ? 'Apa yang kurang dari fotonya?' : 'Catatan (opsional)'}</span>
          <input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className="input" />
        </label>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex flex-wrap gap-2">
          {retaking ? (
            <>
              <button type="button" disabled={saving || !note.trim()} onClick={() => send('retake', { note: note.trim() }, 'Foto ulang diminta, batasnya 2 jam')} className="btn btn-dark">Kirim permintaan</button>
              <button type="button" disabled={saving} onClick={() => setRetaking(false)} className="btn btn-ghost">Batal</button>
            </>
          ) : (
            <>
              <button type="button" disabled={saving || score === null} onClick={() => send('rate', { score, note: note.trim() || undefined }, `${t.title} dinilai ${score}`)} className="btn btn-dark">
                {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {left > 0 ? 'Simpan dan lanjut' : 'Simpan nilai'}
              </button>
              {!t.report && !t.retakeDueAt && <button type="button" disabled={saving} onClick={() => setRetaking(true)} className="btn btn-secondary">Minta foto ulang</button>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
