'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, Loader2, Power, RefreshCw, RotateCcw, Search, Upload, Users } from 'lucide-react';
import { BACKEND_API, getSessionUser } from '@/lib/auth';
import { apiFetch, apiUpload } from '@/lib/api';
import Dialog from '@/components/Dialog';
import ModulePage from '@/components/ModulePage';
import type { SopDocId } from './SopDocument';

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

/** Naskah SOP resmi yang tertanam di aplikasi (SopDocument). */
const OFFICIAL: { id: SopDocId; title: string }[] = [
  { id: 'SOP-HR-008', title: 'SOP Lupa Absen' },
  { id: 'SOP-HR-007', title: 'SOP Cuti Tahunan' },
  { id: 'SOP-HR-006', title: 'SOP Cuti & Sakit' },
  { id: 'SOP-HR-005', title: 'SOP Tunjangan Lama Bekerja' },
  { id: 'SOP-HR-004', title: 'SOP Gaji Kru Baru (Onboarding)' },
  { id: 'SOP-HR-003', title: 'SOP Jam Kerja 2026' },
  { id: 'SOP-HR-001', title: 'Juknis Libur No. 001/V/2025' },
];
const ICON = 'inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-600 hover:bg-slate-200 hover:text-slate-900 disabled:opacity-40 sm:h-9 sm:w-9';
const WIDE = 'hidden px-2 py-3 md:table-cell xl:px-3';

/** Pustaka SOP: naskah resmi, dan PDF yang dibaca kru dari aplikasi HP beserta jumlah pembacanya. */
export default function SopLibrary({
  showToast,
  onOpenDoc,
  onTemplate,
}: {
  showToast: (msg: string) => void;
  onOpenDoc: (doc: SopDocId) => void;
  onTemplate: () => void;
}) {
  // Sama dengan @Roles daftar PDF di SopController; peran lain hanya membaca naskah resmi
  const canManage = ['SUPER_ADMIN', 'HR_ADMIN'].includes(getSessionUser()?.role ?? '');
  const [data, setData] = useState<{ totalCrew: number; rows: SopRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [readersOf, setReadersOf] = useState<SopRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [kind, setKind] = useState<'' | 'official' | 'pdf'>('');
  const [query, setQuery] = useState('');

  const load = useCallback(() => {
    if (!canManage) return;
    apiFetch<{ totalCrew: number; rows: SopRow[] }>('/sop')
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError((e as Error).message));
  }, [canManage]);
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

  const match = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase());
  const official = kind === 'pdf' ? [] : OFFICIAL.filter((d) => match(`${d.title} ${d.id}`));
  const pdfs = kind === 'official' ? [] : (data?.rows ?? []).filter((r) => match(`${r.title} ${r.category}`));
  const rows = data?.rows ?? [];
  const name = 'text-left font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900';
  const read = (r: SopRow) => {
    const pct = data?.totalCrew ? Math.round((r.readCount / data.totalCrew) * 100) : 0;
    return (
      <>
        <span className="tabular-nums text-slate-900">{r.readCount} dari {data?.totalCrew} kru</span>
        <span className="mt-1 block h-1.5 w-32 overflow-hidden rounded-full bg-slate-200" aria-hidden>
          <span className="block h-1.5 rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
        </span>
      </>
    );
  };
  const kindTag = (pdf: boolean) => (
    <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${pdf ? 'bg-emerald-100 text-emerald-900' : 'bg-blue-100 text-blue-900'}`}>{pdf ? 'PDF untuk kru' : 'Naskah resmi'}</span>
  );
  const statusTag = (r: SopRow) => (
    <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${r.isActive ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-200 text-slate-800'}`}>{r.isActive ? 'Tampil di aplikasi' : 'Disembunyikan'}</span>
  );

  return (
    <>
      <ModulePage
        bar={
          <>
            {canManage && (
              <select aria-label="Jenis SOP" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="input font-medium sm:w-auto">
                <option value="">Semua SOP</option>
                <option value="official">Naskah resmi</option>
                <option value="pdf">PDF untuk kru</option>
              </select>
            )}
            <div className="relative min-w-[11rem] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
              <label htmlFor="sop-search" className="sr-only">Cari SOP</label>
              <input id="sop-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari judul atau nomor SOP" className="input h-full pl-9" />
            </div>
            {canManage && (
              <button type="button" onClick={load} aria-label="Muat ulang" title="Muat ulang" className="btn btn-secondary w-11 shrink-0 px-0 sm:w-10">
                <RefreshCw className="h-4 w-4" aria-hidden />
              </button>
            )}
          </>
        }
        title="Pustaka SOP"
        subtitle="Pedoman resmi Barokah Grup"
        total={['Jumlah SOP', OFFICIAL.length + rows.length]}
        figures={[
          ['Naskah resmi', OFFICIAL.length],
          ...(canManage
            ? ([
                ['PDF untuk kru', data ? rows.length : '–'],
                ['Disembunyikan', data ? rows.filter((r) => !r.isActive).length : '–'],
              ] as [string, React.ReactNode][])
            : []),
        ]}
        actions={
          canManage && (
            <>
              <button type="button" onClick={onTemplate} className="btn border border-white/50 text-white hover:bg-white hover:text-ink">Buat dari template</button>
              <button type="button" onClick={() => setUploading(true)} className="btn bg-white text-ink hover:bg-slate-100">
                <Upload className="h-4 w-4" aria-hidden /> Unggah SOP
              </button>
            </>
          )
        }
      >
        {data && rows.length === 0 && (
          <p className="bg-yellow-300 px-4 py-3 font-medium text-ink sm:px-8">Belum ada PDF untuk kru, jadi kartu SOP di aplikasi HP masih kosong. Cetak naskah resmi ke PDF, lalu unggah.</p>
        )}
        {error && <p role="alert" className="alert-error mx-4 mt-4 sm:mx-8">{error}</p>}
        {official.length + pdfs.length === 0 ? (
          <p className="p-10 text-center text-slate-600">Tidak ada SOP yang cocok.</p>
        ) : (
          <table className="w-full text-left">
            <thead>
              <tr className="border-b-2 border-ink text-xs text-slate-700">
                <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">SOP</th>
                <th scope="col" className={`${WIDE} font-medium`}>Jenis</th>
                {canManage && <th scope="col" className={`${WIDE} font-medium`}>Sudah dibaca</th>}
                {canManage && <th scope="col" className={`${WIDE} font-medium`}>Status</th>}
                <th scope="col" className="py-3 pl-2 pr-4 text-right font-medium sm:pr-8">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pdfs.map((r) => (
                <tr key={r.id} className="align-top hover:bg-slate-50">
                  <td className="py-3 pl-4 pr-2 sm:pl-8">
                    <button type="button" onClick={() => open(r)} className={name}>{r.title}</button>
                    <span className="mt-0.5 block text-xs text-slate-600">{r.category}, diunggah {dateFmt.format(new Date(r.createdAt))}</span>
                    <span className="mt-2 block space-y-1.5 md:hidden">{read(r)}{statusTag(r)}</span>
                  </td>
                  <td className={WIDE}>{kindTag(true)}</td>
                  <td className={WIDE}>{read(r)}</td>
                  <td className={WIDE}>{statusTag(r)}</td>
                  <td className="whitespace-nowrap py-1.5 pl-2 pr-2 text-right sm:pr-6">
                    <button type="button" title="Buka PDF" aria-label={`Buka: ${r.title}`} onClick={() => open(r)} className={ICON}><Eye className="h-4 w-4" aria-hidden /></button>
                    <button type="button" title="Siapa yang sudah membaca" aria-label={`Pembaca: ${r.title}`} onClick={() => setReadersOf(r)} className={ICON}><Users className="h-4 w-4" aria-hidden /></button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      title={r.isActive ? 'Sembunyikan dari aplikasi kru' : 'Tampilkan di aplikasi kru'}
                      aria-label={`${r.isActive ? 'Sembunyikan' : 'Tampilkan'}: ${r.title}`}
                      onClick={() => toggle(r)}
                      className={ICON}
                    >
                      {r.isActive ? <Power className="h-4 w-4" aria-hidden /> : <RotateCcw className="h-4 w-4" aria-hidden />}
                    </button>
                  </td>
                </tr>
              ))}
              {official.map((d) => (
                <tr key={d.id} className="align-top hover:bg-slate-50">
                  <td className="py-3 pl-4 pr-2 sm:pl-8">
                    <button type="button" onClick={() => onOpenDoc(d.id)} className={name}>{d.title}</button>
                    <span className="mt-0.5 block text-xs text-slate-600">{d.id}</span>
                  </td>
                  <td className={WIDE}>{kindTag(false)}</td>
                  {canManage && <td className={`${WIDE} text-slate-500`}>-</td>}
                  {canManage && <td className={`${WIDE} text-slate-500`}>-</td>}
                  <td className="whitespace-nowrap py-1.5 pl-2 pr-2 text-right sm:pr-6">
                    <button type="button" title="Baca naskah" aria-label={`Baca: ${d.title}`} onClick={() => onOpenDoc(d.id)} className={ICON}><Eye className="h-4 w-4" aria-hidden /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </ModulePage>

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
    </>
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
