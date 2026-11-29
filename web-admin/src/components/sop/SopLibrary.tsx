'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, FileText, Loader2, Upload, Users } from 'lucide-react';
import { BACKEND_API } from '@/lib/auth';
import { apiFetch, apiUpload } from '@/lib/api';
import Dialog from '@/components/Dialog';

interface SopRow {
  id: string;
  title: string;
  category: string;
  isActive: boolean;
  fileName: string | null;
  fileSize: number | null;
  createdAt: string;
  readCount: number;
}
interface Reader {
  employeeId: string;
  fullName: string;
  outlet: string;
  position: string;
  readAt: string | null;
}

const dateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const CATEGORIES = ['SDM & Penggajian', 'Presensi & Jam Kerja', 'Pelayanan (FOH)', 'Dapur (BOH)', 'Keamanan & Kebersihan'];

/** SOP dalam bentuk PDF yang dibaca kru dari aplikasi HP, dengan jumlah kru yang sudah membaca. */
export default function SopLibrary({ showToast }: { showToast: (msg: string) => void }) {
  const [data, setData] = useState<{ totalCrew: number; rows: SopRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [readersOf, setReadersOf] = useState<SopRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    apiFetch<{ totalCrew: number; rows: SopRow[] }>('/sop')
      .then(setData)
      .catch((e) => setError((e as Error).message));
  }, []);
  useEffect(load, [load]);

  async function open(row: SopRow) {
    // Tab dibuka lebih dulu (sebelum await) agar tidak diblokir sebagai pop-up
    const tab = window.open('', '_blank');
    try {
      const { path } = await apiFetch<{ path: string }>(`/sop/${row.id}/link`, { method: 'POST' });
      if (tab) tab.location.href = `${BACKEND_API}${path}`;
    } catch (e) {
      tab?.close();
      setError((e as Error).message);
    }
  }

  async function toggle(row: SopRow) {
    setBusyId(row.id);
    try {
      await apiFetch(`/sop/${row.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !row.isActive }) });
      showToast(row.isActive ? `"${row.title}" disembunyikan dari aplikasi kru` : `"${row.title}" tampil lagi di aplikasi kru`);
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="card space-y-4 p-4" aria-labelledby="sop-pdf-heading">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="space-y-1">
          <h2 id="sop-pdf-heading" className="text-base font-semibold text-slate-900">SOP untuk kru</h2>
          <p className="max-w-2xl text-sm text-slate-600">
            PDF yang diunggah di sini tampil di kartu SOP aplikasi kru. Kru menandai &quot;Sudah saya baca&quot; setelah membuka.
            Naskah SOP resmi di atas bisa disimpan sebagai PDF lewat tombol cetak di naskahnya, lalu diunggah di sini.
          </p>
        </div>
        <button type="button" onClick={() => setUploading(true)} className="btn btn-primary shrink-0">
          <Upload className="h-4 w-4" aria-hidden /> Unggah SOP
        </button>
      </div>

      {error && <p role="alert" className="alert-error">{error}</p>}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="table-head">
            <tr>
              <th scope="col" className="px-3 py-2">SOP</th>
              <th scope="col" className="px-3 py-2">Sudah dibaca</th>
              <th scope="col" className="px-3 py-2">Status</th>
              <th scope="col" className="px-3 py-2 text-right">Tindakan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data === null ? (
              <tr><td colSpan={4} className="px-3 py-6 text-slate-500">Memuat…</td></tr>
            ) : data.rows.length === 0 ? (
              <tr><td colSpan={4} className="empty-state">Belum ada SOP yang diunggah. Kartu SOP di aplikasi kru masih kosong.</td></tr>
            ) : (
              data.rows.map((r) => {
                const pct = data.totalCrew ? Math.round((r.readCount / data.totalCrew) * 100) : 0;
                return (
                  <tr key={r.id} className={r.isActive ? '' : 'text-slate-500'}>
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-900">{r.title}</div>
                      <div className="text-xs text-slate-500">{r.category} · diunggah {dateFmt.format(new Date(r.createdAt))}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="tabular-nums text-slate-800">{r.readCount}/{data.totalCrew} kru ({pct}%)</div>
                      <div className="mt-1 h-1.5 w-32 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                        <div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span className={r.isActive ? 'badge badge-success' : 'badge badge-neutral'}>{r.isActive ? 'Tampil di aplikasi' : 'Disembunyikan'}</span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button type="button" onClick={() => open(r)} className="btn btn-sm btn-ghost"><FileText className="h-4 w-4" aria-hidden /> Buka</button>
                        <button type="button" onClick={() => setReadersOf(r)} className="btn btn-sm btn-ghost"><Users className="h-4 w-4" aria-hidden /> Pembaca</button>
                        <button type="button" disabled={busyId === r.id} onClick={() => toggle(r)} className="btn btn-sm btn-secondary">
                          {r.isActive ? 'Sembunyikan' : 'Tampilkan'}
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

      {uploading && (
        <UploadDialog
          onClose={() => setUploading(false)}
          onDone={(title) => {
            setUploading(false);
            showToast(`"${title}" diunggah dan tampil di aplikasi kru`);
            load();
          }}
        />
      )}
      {readersOf && <ReadersDialog sop={readersOf} onClose={() => setReadersOf(null)} />}
    </section>
  );
}

function UploadDialog({ onClose, onDone }: { onClose: () => void; onDone: (title: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) return setError('Pilih berkas PDF');
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append('title', title);
    form.append('category', category);
    form.append('file', file);
    try {
      await apiUpload('/sop', form);
      onDone(title.trim());
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog title="Unggah SOP" onClose={() => !busy && onClose()}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Judul</span>
          <input required minLength={3} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="SOP Cuti Tahunan" className="input" />
        </label>
        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Kategori</span>
          <input required list="sop-categories" maxLength={80} value={category} onChange={(e) => setCategory(e.target.value)} className="input" />
          <datalist id="sop-categories">{CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Berkas PDF (maks 10 MB)</span>
          <input ref={fileRef} required type="file" accept="application/pdf,.pdf" className="block w-full text-sm" />
        </label>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" disabled={busy} onClick={onClose} className="btn btn-ghost">Batal</button>
          <button type="submit" disabled={busy} className="btn btn-primary">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Unggah
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function ReadersDialog({ sop, onClose }: { sop: SopRow; onClose: () => void }) {
  const [rows, setRows] = useState<Reader[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'unread' | 'read'>('unread');
  useEffect(() => {
    apiFetch<{ rows: Reader[] }>(`/sop/${sop.id}/readers`)
      .then((r) => setRows(r.rows))
      .catch((e) => setError((e as Error).message));
  }, [sop.id]);
  const shown = rows?.filter((r) => (view === 'read' ? r.readAt : !r.readAt)) ?? [];

  return (
    <Dialog title={`Pembaca: ${sop.title}`} onClose={onClose} wide>
      <div className="space-y-3 text-sm">
        <div className="segmented">
          {(['unread', 'read'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className="segmented-item">
              {v === 'unread' ? 'Belum membaca' : 'Sudah membaca'} ({rows?.filter((r) => (v === 'read' ? r.readAt : !r.readAt)).length ?? 0})
            </button>
          ))}
        </div>
        {error && <p role="alert" className="alert-error">{error}</p>}
        {rows === null ? (
          <Loader2 className="h-5 w-5 animate-spin text-slate-400" aria-label="Memuat" />
        ) : shown.length === 0 ? (
          <p className="empty-state">{view === 'read' ? 'Belum ada kru yang membaca.' : 'Semua kru sudah membaca.'}</p>
        ) : (
          <ul className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200">
            {shown.map((r) => (
              <li key={r.employeeId} className="flex items-center justify-between gap-3 px-3 py-2">
                <div>
                  <div className="font-medium text-slate-900">{r.fullName}</div>
                  <div className="text-xs text-slate-500">{r.position} · {r.outlet}</div>
                </div>
                {r.readAt && (
                  <span className="flex items-center gap-1 text-xs text-slate-500">
                    <Eye className="h-3.5 w-3.5" aria-hidden /> {dateFmt.format(new Date(r.readAt))}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
