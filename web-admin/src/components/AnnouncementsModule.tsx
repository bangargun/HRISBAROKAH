'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Megaphone, Pencil, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import Dialog from '@/components/Dialog';

interface Announcement {
  id: string;
  title: string;
  body: string;
  outletIds: string[];
  outlets: { id: string; name: string }[];
  ticker: boolean;
  startsAt: string;
  endsAt: string | null;
  createdAt: string;
  createdBy: { username: string } | null;
  readCount: number;
  targetCount: number;
}

const dt = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
/** ISO → nilai input datetime-local (jam setempat) */
const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

function state(a: Announcement, now = Date.now()) {
  if (new Date(a.startsAt).getTime() > now) return { label: 'Terjadwal', cls: 'badge badge-info' };
  if (a.endsAt && new Date(a.endsAt).getTime() <= now) return { label: 'Selesai', cls: 'badge badge-neutral' };
  return { label: 'Tayang', cls: 'badge badge-success' };
}

/** Pengumuman HR untuk kotak masuk aplikasi kru, opsional berjalan di teks berjalan aplikasi dan papan tablet. */
export default function AnnouncementsModule({ showToast }: { showToast: (msg: string) => void }) {
  const [rows, setRows] = useState<Announcement[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Announcement | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Announcement | null>(null);

  const load = useCallback(() => {
    apiFetch<Announcement[]>('/announcements')
      .then(setRows)
      .catch((e) => setError((e as Error).message));
  }, []);
  useEffect(load, [load]);

  async function remove(a: Announcement) {
    try {
      await apiFetch(`/announcements/${a.id}`, { method: 'DELETE' });
      showToast(`Pengumuman "${a.title}" dihapus`);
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
          Pengumuman masuk ke kotak masuk aplikasi kru di cabang sasaran. Yang dicentang &quot;teks berjalan&quot; juga berjalan di
          beranda aplikasi kru dan di papan tablet absen selama masa tayangnya.
        </p>
        <button type="button" onClick={() => setEditing('new')} className="btn btn-primary">
          <Plus className="h-4 w-4" aria-hidden /> Buat pengumuman
        </button>
      </div>
      {error && <p role="alert" className="alert-error">{error}</p>}

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="table-head">
            <tr>
              <th scope="col" className="px-4 py-3">Pengumuman</th>
              <th scope="col" className="px-4 py-3">Sasaran</th>
              <th scope="col" className="px-4 py-3">Masa tayang</th>
              <th scope="col" className="px-4 py-3">Dibaca</th>
              <th scope="col" className="px-4 py-3 text-right">Tindakan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows === null ? (
              <tr><td colSpan={5} className="px-4 py-6 text-slate-500">Memuat…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="empty-state">Belum ada pengumuman.</td></tr>
            ) : (
              rows.map((a) => {
                const s = state(a);
                return (
                  <tr key={a.id} className="align-top">
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-900">{a.title}</span>
                        <span className={s.cls}>{s.label}</span>
                        {a.ticker && (
                          <span className="badge badge-warning"><Megaphone className="mr-1 h-3 w-3" aria-hidden />Teks berjalan</span>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 max-w-md text-xs text-slate-600">{a.body}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{a.outlets.length ? a.outlets.map((o) => o.name).join(', ') : 'Semua cabang'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {dt(a.startsAt)}
                      <br />
                      {a.endsAt ? `s.d. ${dt(a.endsAt)}` : 'tanpa batas'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-700">{a.readCount}/{a.targetCount} kru</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button type="button" onClick={() => setEditing(a)} className="btn btn-sm btn-ghost" aria-label={`Ubah ${a.title}`}>
                          <Pencil className="h-4 w-4" aria-hidden />
                        </button>
                        <button type="button" onClick={() => setDeleting(a)} className="btn btn-sm btn-ghost" aria-label={`Hapus ${a.title}`}>
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <AnnouncementDialog
          announcement={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(title) => {
            showToast(`Pengumuman "${title}" disimpan`);
            setEditing(null);
            load();
          }}
        />
      )}
      {deleting && (
        <Dialog title="Hapus pengumuman?" onClose={() => setDeleting(null)}>
          <div className="space-y-4 text-sm">
            <p>&quot;{deleting.title}&quot; hilang dari kotak masuk dan teks berjalan semua kru.</p>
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

function AnnouncementDialog({
  announcement,
  onClose,
  onSaved,
}: {
  announcement: Announcement | null;
  onClose: () => void;
  onSaved: (title: string) => void;
}) {
  const [outlets, setOutlets] = useState<{ id: string; name: string }[]>([]);
  const [form, setForm] = useState({
    title: announcement?.title ?? '',
    body: announcement?.body ?? '',
    outletIds: announcement?.outletIds ?? ([] as string[]),
    ticker: announcement?.ticker ?? false,
    startsAt: toLocalInput(announcement?.startsAt ?? null),
    endsAt: toLocalInput(announcement?.endsAt ?? null),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ id: string; name: string }[]>('/outlets').then(setOutlets).catch(() => setOutlets([]));
  }, []);

  const toggleOutlet = (id: string) =>
    setForm((f) => ({ ...f, outletIds: f.outletIds.includes(id) ? f.outletIds.filter((x) => x !== id) : [...f.outletIds, id] }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = {
      title: form.title,
      body: form.body,
      outletIds: form.outletIds,
      ticker: form.ticker,
      ...(form.startsAt && { startsAt: new Date(form.startsAt).toISOString() }),
      endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
    };
    try {
      await apiFetch(announcement ? `/announcements/${announcement.id}` : '/announcements', {
        method: announcement ? 'PUT' : 'POST',
        body: JSON.stringify(body),
      });
      onSaved(form.title.trim());
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={announcement ? 'Ubah pengumuman' : 'Buat pengumuman'} onClose={() => !busy && onClose()} wide>
      <form onSubmit={submit} className="space-y-3 text-sm">
        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Judul (juga teks yang berjalan)</span>
          <input required minLength={3} maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="input" />
        </label>
        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Isi</span>
          <textarea required minLength={3} maxLength={5000} rows={5} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="input" />
        </label>
        <fieldset className="space-y-1">
          <legend className="font-medium text-slate-700">Cabang sasaran</legend>
          <p className="text-xs text-slate-500">Tidak memilih satu pun = semua cabang.</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1">
            {outlets.map((o) => (
              <label key={o.id} className="flex items-center gap-2">
                <input type="checkbox" checked={form.outletIds.includes(o.id)} onChange={() => toggleOutlet(o.id)} className="h-4 w-4" />
                {o.name}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Mulai tayang</span>
            <input type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} className="input" />
            <span className="text-xs text-slate-500">Kosong = sekarang</span>
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Selesai tayang</span>
            <input type="datetime-local" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} className="input" />
            <span className="text-xs text-slate-500">Kosong = tanpa batas</span>
          </label>
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={form.ticker} onChange={(e) => setForm({ ...form, ticker: e.target.checked })} className="h-4 w-4" />
          Tampilkan di teks berjalan (beranda aplikasi kru dan papan tablet absen)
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
