'use client';

import React, { useState } from 'react';
import { Bell, FileText, Loader2, Pencil, Printer, Send, Upload } from 'lucide-react';
import { apiBlob, apiFetch, apiUpload } from '@/lib/api';
import { longDate, monthsWorked, tenureText } from '@/lib/contract';
import { BACKEND_ORIGIN, contractKind, printDoc, stageLabel, type LegalDoc, type Objection } from '@/lib/legalDoc';
import { todayYmd } from '@/lib/ymd';
import Dialog from '@/components/Dialog';

const when = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
const MAX_TOTAL = 9 * 1024 * 1024;

/** Foto HP diperkecil (sisi terpanjang 2200px) supaya semua halaman muat dalam satu kiriman. PDF dikirim apa adanya. */
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file; // format tidak dikenal browser: server yang memutuskan
  }
}

/** Satu kontrak dari dikirim ke kru sampai cetakan bertanda tangan diunggah. */
export default function ContractDialog({ doc, onClose, onChanged, onEdit }: {
  doc: LegalDoc;
  onClose: () => void;
  /** Tanpa ini hanya untuk dilihat (profil karyawan) */
  onChanged?: (doc: LegalDoc, message: string) => void;
  onEdit?: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const a = doc.approval!;
  const { text, tint } = stageLabel(doc);

  async function run(key: string, action: () => Promise<void>) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  const send = () => run('send', async () => onChanged?.(await apiFetch<LegalDoc>(`/legal-docs/${doc.id}/send`, { method: 'POST' }), `Kontrak ${doc.docNumber} dikirim ke ${doc.employeeName}.`));
  const remind = () =>
    run('remind', async () => {
      await apiFetch(`/legal-docs/${doc.id}/remind`, { method: 'POST' });
      setNotice('Pengingat masuk ke kotak masuk aplikasi kru.');
    });
  const reply = (o: Objection, answer: string) =>
    run(o.hash, async () => onChanged?.(await apiFetch<LegalDoc>(`/legal-docs/${doc.id}/reply`, { method: 'POST', body: JSON.stringify({ hash: o.hash, reply: answer }) }), 'Jawaban terkirim ke kru.'));
  const finish = () =>
    run('finish', async () => {
      const ready = await Promise.all(files.map(shrink));
      if (ready.reduce((n, f) => n + f.size, 0) > MAX_TOTAL) throw new Error('Berkas terlalu besar. Pakai foto, atau PDF di bawah 5 MB');
      const form = new FormData();
      ready.forEach((f) => form.append('files', f));
      onChanged?.(await apiUpload<LegalDoc>(`/legal-docs/${doc.id}/signed`, form), `Kontrak ${doc.docNumber} selesai ditandatangani.`);
    });
  const openFile = (id: string) =>
    run(id, async () => {
      // Jendela dibuka dulu agar tidak diblokir browser
      const win = window.open('', '_blank');
      try {
        const url = URL.createObjectURL(await apiBlob(`/employees/${doc.employeeId}/documents/${id}/file`));
        if (win) win.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch (e) {
        win?.close();
        throw e;
      }
    });

  const spin = (key: string, Icon: typeof Send) => (busy === key ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Icon className="h-4 w-4" aria-hidden />);
  const rows: [string, React.ReactNode][] = [
    ['Masa kerja', doc.party?.joinDate ? `${tenureText(monthsWorked(doc.party.joinDate, todayYmd()))}, masuk ${longDate(doc.party.joinDate)}` : '-'],
    ['Kontrak', contractKind(doc, doc.party?.joinDate)],
    ['Berlaku mulai', longDate(doc.effectiveDate)],
    ['Penanda tangan', `${doc.signatoryName}, ${doc.signatoryRole}`],
    ...(doc.crewSignedAt ? ([['Persetujuan di HP', `${a.agreed} dari ${a.total} pasal, ${when.format(new Date(doc.crewSignedAt))} WIB`]] as [string, string][]) : []),
    ...(doc.signedAt ? ([['Selesai', `${when.format(new Date(doc.signedAt))} WIB`]] as [string, string][]) : []),
  ];

  return (
    <Dialog wide title={`Kontrak ${doc.employeeName}`} onClose={() => !busy && onClose()}>
      <div className="flex flex-wrap items-center gap-3">
        <span className={`rounded px-2 py-1 text-sm font-semibold ${tint}`}>{text}</span>
        <span className="text-sm tabular-nums text-slate-600">{doc.docNumber}</span>
      </div>
      <dl className="divide-y divide-slate-200 border-y border-slate-200">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-4 py-2">
            <dt className="w-36 shrink-0 text-slate-600">{k}</dt>
            <dd className="min-w-0 flex-1 font-medium text-slate-900">{v}</dd>
          </div>
        ))}
      </dl>

      {a.stage === 'DRAFT' && (
        <p className="text-slate-800">
          Setelah dikirim, {doc.employeeName} membaca kontrak ini di HP dan memilih setuju atau tidak untuk tiap pasal. Periksa isinya dulu: perubahan sesudahnya harus disetujui ulang.
        </p>
      )}

      {(a.objections?.length ?? 0) > 0 && a.stage !== 'DONE' && (
        <section className="space-y-3" aria-label="Keberatan kru">
          {a.objections!.map((o) => (
            <ObjectionCard key={o.hash} o={o} busy={!!busy} sending={busy === o.hash} onReply={(answer) => reply(o, answer)} />
          ))}
          {onEdit && <p className="text-slate-700">Kalau pasalnya memang perlu diubah, pakai Edit kontrak. Kru hanya membaca ulang bagian yang berubah.</p>}
        </section>
      )}

      {a.stage === 'READY' && (
        <section aria-label="Selesaikan kontrak" className="divide-y divide-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
            <p className="font-medium text-slate-900">1. Cetak 2 rangkap</p>
            <button type="button" onClick={() => printDoc(doc)} className="btn btn-primary"><Printer className="h-4 w-4" aria-hidden /> Cetak kontrak</button>
          </div>
          <p className="py-3 font-medium text-slate-900">2. {doc.signatoryName} dan {doc.employeeName} tanda tangan di kertas, dengan meterai</p>
          <div className="space-y-3 py-3">
            <p className="font-medium text-slate-900">3. Unggah hasilnya, semua halaman</p>
            <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed border-slate-400 bg-white px-4 py-5 text-center text-slate-700 focus-within:border-ink hover:border-ink">
              <span>{files.length ? files.map((f) => f.name).join(', ') : 'Pilih foto atau PDF kontrak yang sudah ditandatangani'}</span>
              <input type="file" multiple accept="application/pdf,image/jpeg,image/png" className="sr-only" onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 10))} />
            </label>
            <p className="text-sm text-slate-600">Setelah disimpan, kontrak terkunci dan status kerja mengikuti kontrak mulai {longDate(doc.effectiveDate)}.</p>
          </div>
        </section>
      )}

      {doc.crewSignedAt && a.selfieUrl && a.signatureUrl && (
        <section aria-label="Bukti persetujuan di HP" className="flex flex-wrap items-end gap-4">
          <figure className="space-y-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${BACKEND_ORIGIN}${a.selfieUrl}`} alt={`Selfie ${doc.employeeName} saat menyetujui`} className="h-36 w-28 rounded-md object-cover" />
            <figcaption className="text-xs text-slate-600">Selfie saat setuju</figcaption>
          </figure>
          <figure className="space-y-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${BACKEND_ORIGIN}${a.signatureUrl}`} alt={`Tanda tangan ${doc.employeeName} di HP`} className="h-24 max-w-full rounded-md border border-slate-300 bg-white object-contain" />
            <figcaption className="text-xs text-slate-600">Tanda tangan di HP, kode {a.code}</figcaption>
          </figure>
        </section>
      )}
      {(a.files?.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-2">
          {a.files!.map((f, i) => (
            <button key={f.id} type="button" disabled={!!busy} onClick={() => openFile(f.id)} className="btn btn-secondary">
              {spin(f.id, FileText as typeof Send)} {a.files!.length === 1 ? 'Buka kontrak' : `Buka kontrak, berkas ${i + 1}`}
            </button>
          ))}
        </div>
      )}

      {error && <p role="alert" className="alert-error">{error}</p>}
      {notice && <p role="status" className="alert-success">{notice}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" disabled={!!busy} onClick={onClose} className="btn btn-ghost">Tutup</button>
        {onEdit && a.stage !== 'DONE' && (
          <button type="button" disabled={!!busy} onClick={onEdit} className="btn btn-secondary"><Pencil className="h-4 w-4" aria-hidden /> Edit kontrak</button>
        )}
        {onChanged && a.stage === 'DRAFT' && <button type="button" disabled={!!busy} onClick={send} className="btn btn-primary">{spin('send', Send)} Kirim ke kru</button>}
        {onChanged && (a.stage === 'READING' || a.stage === 'OBJECTION') && <button type="button" disabled={!!busy} onClick={remind} className="btn btn-secondary">{spin('remind', Bell as typeof Send)} Ingatkan kru</button>}
        {onChanged && a.stage === 'READY' && <button type="button" disabled={!!busy || files.length === 0} onClick={finish} className="btn btn-primary">{spin('finish', Upload as typeof Send)} Simpan dan selesaikan</button>}
      </div>
    </Dialog>
  );
}

function ObjectionCard({ o, busy, sending, onReply }: { o: Objection; busy: boolean; sending: boolean; onReply: (answer: string) => void }) {
  const [answer, setAnswer] = useState('');
  return (
    <div className="space-y-2 rounded-md border border-rose-300 bg-rose-50 p-3">
      <p className="font-semibold text-rose-900">{o.n ? `Pasal ${o.n}, ${o.title}` : o.title}</p>
      <p className="text-slate-900">&ldquo;{o.reason}&rdquo;</p>
      {o.reply ? (
        <p className="text-slate-700">Jawaban HR: {o.reply} <span className="text-slate-600">Menunggu kru membaca dan memilih lagi.</span></p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onReply(answer);
          }}
          className="space-y-2"
        >
          <label className="block space-y-1">
            <span className="field-label">Jawaban untuk kru</span>
            <textarea required rows={2} maxLength={500} value={answer} onChange={(e) => setAnswer(e.target.value)} className="input" />
          </label>
          <button type="submit" disabled={busy || !answer.trim()} className="btn btn-primary">
            {sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Kirim jawaban
          </button>
        </form>
      )}
    </div>
  );
}
