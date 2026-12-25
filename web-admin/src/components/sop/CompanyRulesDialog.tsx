'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, Printer, Send } from 'lucide-react';
import Dialog from '@/components/Dialog';
import { apiFetch } from '@/lib/api';
import { longDate } from '@/lib/contract';
import { todayYmd } from '@/lib/ymd';
import { Approval, printSop } from './SopParts';

interface RuleChapter {
  title: string;
  articles: { title: string; items: string[]; table?: { head: string[]; rows: string[][] } }[];
}
interface CompanyRules {
  outletName: string;
  brand: string | null;
  published: { effectiveDate: string; publishedAt: string; publishedByName: string; chapters: RuleChapter[] } | null;
  /** Naskah baru dari aturan cabang saat ini; null bila sama dengan yang sudah terbit (atau bukan HR). */
  draft: { chapters: RuleChapter[]; hash: string } | null;
}

const CELL = 'border border-slate-400 px-2.5 py-1.5 text-left align-top text-slate-900';

/** Peraturan perusahaan satu outlet: baca, cetak, dan (HR) terbitkan ke aplikasi kru. */
export default function CompanyRulesDialog({ outletId, onClose, onPublished }: { outletId: string; onClose: () => void; onPublished?: () => void }) {
  const [data, setData] = useState<CompanyRules | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState(todayYmd());
  const [old, setOld] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    apiFetch<CompanyRules>(`/legal-docs/rules/${outletId}`).then(setData).catch((e) => setError((e as Error).message));
  }, [outletId]);

  const draft = old ? null : data?.draft;
  const shown = draft ?? data?.published;
  const date = longDate(draft ? from : data?.published?.effectiveDate ?? from);
  const name = data?.outletName ?? '';

  async function publish() {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      setData(await apiFetch<CompanyRules>(`/legal-docs/rules/${outletId}`, { method: 'POST', body: JSON.stringify({ effectiveDate: from, hash: draft.hash }) }));
      onPublished?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  let number = 0;
  return (
    <Dialog title={`Peraturan perusahaan ${name}`} wide="full" onClose={onClose}>
      {error && <p role="alert" className="alert-error mb-4">{error}</p>}
      {!data ? (
        !error && <p className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat naskah…</p>
      ) : !shown ? (
        <p>Peraturan perusahaan cabang ini belum diterbitkan HR.</p>
      ) : (
        <div data-sop-paper data-title={`Peraturan Perusahaan ${name}`} className="space-y-6">
          <div data-sop-footer className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-3">
            {draft && (
              <label className="block">
                <span className="block text-slate-700">Berlaku mulai</span>
                <input type="date" required value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className="input mt-1" />
              </label>
            )}
            <p role="status" className="min-w-[14rem] flex-1 text-slate-700">
              {!draft
                ? `${old ? 'Versi ini yang sekarang dibaca kru.' : 'Sudah terbit dan bisa dibaca kru di aplikasi.'} Diterbitkan ${longDate(data.published!.publishedAt)} oleh ${data.published!.publishedByName}.`
                : data.published
                  ? 'Aturan cabang berubah sejak terakhir terbit. Kru masih membaca versi lama sampai naskah baru ini diterbitkan.'
                  : 'Belum terbit, jadi kru belum bisa membacanya. Baca dulu isinya. Angkanya mengikuti aturan di halaman cabang.'}
              {data.draft && data.published && (
                <button type="button" onClick={() => setOld(!old)} className="link ml-1">{old ? 'Lihat naskah baru' : 'Lihat versi yang dibaca kru'}</button>
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={onClose} className="btn btn-secondary">Tutup</button>
              <button type="button" onClick={printSop} className={`btn ${draft ? 'btn-secondary' : 'btn-dark'}`}><Printer className="h-4 w-4" aria-hidden /> Cetak</button>
              {draft && (
                <button type="button" onClick={publish} disabled={saving} className="btn btn-dark">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} Terbitkan ke kru
                </button>
              )}
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/kop-surat-barokah.jpg" alt="Kop surat Barokah Grup" className="mx-auto block h-auto w-full max-w-3xl" />
          <div className="mx-auto max-w-3xl space-y-6 text-[15px] leading-relaxed text-slate-900">
            <header className="text-center">
              <h1 className="text-xl font-bold">Peraturan Perusahaan</h1>
              <p className="text-lg font-semibold">{name}</p>
              <p>{[data.brand !== name && data.brand, `berlaku mulai ${date}`].filter(Boolean).join(', ')}</p>
            </header>
            {shown.chapters.map((c, ci) => (
              <div key={c.title} className="space-y-4">
                {c.articles.map((a, ai) => (
                  <section key={a.title}>
                    {ai === 0 && <h2 className="mb-3 border-b-2 border-slate-900 pb-1 text-lg font-bold">Bab {ci + 1}. {c.title}</h2>}
                    <h3 className="font-bold">Pasal {++number}. {a.title}</h3>
                    {a.table && (
                      <table className="my-2 w-full border-collapse text-sm">
                        <thead>
                          <tr>{a.table.head.map((h) => <th key={h} scope="col" className={`${CELL} bg-slate-100 font-semibold`}>{h}</th>)}</tr>
                        </thead>
                        <tbody>
                          {a.table.rows.map((r) => (
                            <tr key={r.join('|')}>{r.map((x, i) => <td key={i} className={CELL}>{x}</td>)}</tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    <ol className="mt-1 list-decimal space-y-1 pl-6">{a.items.map((x) => <li key={x}>{x}</li>)}</ol>
                  </section>
                ))}
              </div>
            ))}
            <Approval date={date} />
          </div>
        </div>
      )}
    </Dialog>
  );
}
