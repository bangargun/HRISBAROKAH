'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { BACKEND_API } from '@/lib/auth';
import Dialog from '@/components/Dialog';

interface Article {
  id: string;
  title: string;
  category: string;
  body: string;
  coverUrl: string | null;
  isPublished: boolean;
  updatedAt: string;
  createdBy: { username: string };
}

const ORIGIN = BACKEND_API.replace(/\/api\/v1\/?$/, '');
const CATEGORIES = ['Pelayanan', 'Dapur & Resep', 'Kebersihan', 'Keuangan Pribadi', 'Kesehatan', 'Motivasi'];

/** Gambar dari berkas diperkecil (sisi terpanjang 1200px) dan dijadikan JPEG base64. */
function fileToJpeg(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * scale);
      c.height = Math.round(img.naturalHeight * scale);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error('Gambar tidak bisa dibaca'));
    img.src = URL.createObjectURL(file);
  });
}

/** Artikel Knowledge untuk kru: ditulis di sini, dibaca di kartu Knowledge aplikasi kru. */
export default function KnowledgeModule({ showToast }: { showToast: (msg: string) => void }) {
  const [rows, setRows] = useState<Article[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Article | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Article | null>(null);

  const load = useCallback(() => {
    apiFetch<Article[]>('/knowledge')
      .then(setRows)
      .catch((e) => setError((e as Error).message));
  }, []);
  useEffect(load, [load]);

  async function remove(a: Article) {
    try {
      await apiFetch(`/knowledge/${a.id}`, { method: 'DELETE' });
      showToast(`"${a.title}" dihapus`);
      setDeleting(null);
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-slate-600">
          Artikel pengetahuan untuk kru: tips pelayanan, resep dasar, kebersihan, keuangan pribadi. Artikel yang tampil bisa
          dibaca di kartu Knowledge aplikasi kru.
        </p>
        <button type="button" onClick={() => setEditing('new')} className="btn btn-primary">
          <Plus className="h-4 w-4" aria-hidden /> Tulis artikel
        </button>
      </div>
      {error && <p role="alert" className="alert-error">{error}</p>}

      {rows === null ? (
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" aria-label="Memuat" />
      ) : rows.length === 0 ? (
        <p className="card empty-state">Belum ada artikel. Kartu Knowledge di aplikasi kru masih kosong.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((a) => (
            <li key={a.id} className="card flex flex-col overflow-hidden">
              {a.coverUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`${ORIGIN}${a.coverUrl}`} alt="" className="h-32 w-full object-cover" />
              )}
              <div className="flex flex-1 flex-col gap-1 p-4">
                <div className="flex items-center gap-2">
                  <span className="badge badge-neutral">{a.category}</span>
                  {!a.isPublished && <span className="badge badge-warning">Disembunyikan</span>}
                </div>
                <h3 className="font-semibold text-slate-900">{a.title}</h3>
                <p className="line-clamp-3 text-sm text-slate-600">{a.body}</p>
                <div className="mt-auto flex items-center justify-between pt-2 text-xs text-slate-500">
                  <span>{new Date(a.updatedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })} · {a.createdBy.username}</span>
                  <span className="flex gap-1">
                    <button type="button" onClick={() => setEditing(a)} className="btn btn-sm btn-ghost" aria-label={`Ubah ${a.title}`}>
                      <Pencil className="h-4 w-4" aria-hidden />
                    </button>
                    <button type="button" onClick={() => setDeleting(a)} className="btn btn-sm btn-ghost" aria-label={`Hapus ${a.title}`}>
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <ArticleDialog
          article={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(title) => {
            showToast(`"${title}" disimpan`);
            setEditing(null);
            load();
          }}
        />
      )}
      {deleting && (
        <Dialog title="Hapus artikel?" onClose={() => setDeleting(null)}>
          <div className="space-y-4 text-sm">
            <p>&quot;{deleting.title}&quot; hilang dari aplikasi kru dan tidak bisa dikembalikan. Pilih &quot;Ubah → sembunyikan&quot; bila hanya ingin menyembunyikannya.</p>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setDeleting(null)} className="btn btn-ghost">Batal</button>
              <button type="button" onClick={() => remove(deleting)} className="btn btn-danger">Hapus</button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function ArticleDialog({ article, onClose, onSaved }: { article: Article | null; onClose: () => void; onSaved: (title: string) => void }) {
  const [form, setForm] = useState({
    title: article?.title ?? '',
    category: article?.category ?? CATEGORIES[0],
    body: article?.body ?? '',
    isPublished: article?.isPublished ?? true,
  });
  // undefined = sampul tidak diubah, null = dihapus, string = gambar baru
  const [cover, setCover] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shownCover = cover === undefined ? (article?.coverUrl ? `${ORIGIN}${article.coverUrl}` : null) : cover;

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      setCover(await fileToJpeg(f));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch(article ? `/knowledge/${article.id}` : '/knowledge', {
        method: article ? 'PUT' : 'POST',
        body: JSON.stringify({ ...form, ...(cover !== undefined && { cover }) }),
      });
      onSaved(form.title.trim());
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={article ? 'Ubah artikel' : 'Tulis artikel'} onClose={() => !busy && onClose()} wide>
      <form onSubmit={submit} className="space-y-3 text-sm">
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Judul</span>
            <input required minLength={3} maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="input" />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Kategori</span>
            <input required list="knowledge-categories" maxLength={60} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="input" />
            <datalist id="knowledge-categories">{CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
          </label>
        </div>
        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Isi</span>
          <textarea required minLength={10} maxLength={50_000} rows={12} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="input font-mono text-[13px]" />
          <span className="text-xs text-slate-500">Pisahkan paragraf dengan baris kosong. Awali baris dengan &quot;- &quot; untuk daftar. Tulis **teks** untuk huruf tebal.</span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          {shownCover && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shownCover} alt="Sampul" className="h-16 w-28 rounded object-cover" />
          )}
          <label className="btn btn-secondary cursor-pointer">
            {shownCover ? 'Ganti sampul' : 'Tambah gambar sampul'}
            <input type="file" accept="image/jpeg,image/png" onChange={pick} className="sr-only" />
          </label>
          {shownCover && <button type="button" onClick={() => setCover(null)} className="btn btn-ghost">Hapus sampul</button>}
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={form.isPublished} onChange={(e) => setForm({ ...form, isPublished: e.target.checked })} className="h-4 w-4" />
          Tampilkan di aplikasi kru
        </label>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" disabled={busy} onClick={onClose} className="btn btn-ghost">Batal</button>
          <button type="submit" disabled={busy} className="btn btn-primary">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Simpan
          </button>
        </div>
      </form>
    </Dialog>
  );
}
