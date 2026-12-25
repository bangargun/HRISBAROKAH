'use client';

import { todayYmd } from '@/lib/ymd';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, Check, Copy, Eye, Loader2, Pencil, Plus, Printer, RefreshCw, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import { contractBody, longDate, periodEnd, type PayRules } from '@/lib/contract';
import { EDARAN_TEMPLATES, LEGAL_CLAUSES } from '@/lib/legalTemplates';
import Dialog from '@/components/Dialog';
import ModulePage, { BAR, PageHead } from '@/components/ModulePage';
import { PeekCard, usePeek } from '@/components/Peek';
import type { EmployeeRecord } from '@/components/EmployeeDialog';

type Category = 'SK' | 'PKWT' | 'EDARAN';
type DocType =
  | 'SK_PENGANGKATAN'
  | 'SK_PROMOSI'
  | 'SK_MUTASI'
  | 'SK_PENYESUAIAN_GAJI'
  | 'PKWT_KRU'
  | 'PKWTT_TETAP'
  | 'SE_LIBUR_OPERASIONAL'
  | 'SE_KUOTA_LIBUR'
  | 'SE_CUTI_TAHUNAN'
  | 'SE_CUSTOM';

interface ContractParty {
  birthPlace: string | null;
  birthDate: string;
  gender: string;
  address: string;
  outletAddress: string;
  outletCity: string | null;
}

interface LegalDoc {
  id: string;
  docNumber: string;
  docType: DocType;
  category: Category;
  employeeId: string | null;
  employeeName: string | null;
  employeeNik: string | null;
  positionTitle: string | null;
  outletId: string | null;
  outletName: string | null;
  targetPosition: { id: string; title: string } | null;
  targetOutlet: { id: string; name: string } | null;
  salaryAmount: string | null;
  audience: string | null;
  subject: string | null;
  title: string;
  effectiveDate: string;
  expiredDate: string | null;
  signatoryName: string;
  signatoryRole: string;
  contentBody: string;
  considerations: string[];
  decisions: string[];
  /** Kontrak kerja: data para pihak saat terbit; kosong pada kontrak lama */
  party: ContractParty | null;
  probationMonths: number | null;
  status: 'ISSUED' | 'CANCELLED';
  cancelReason: string | null;
  appliedAt: string | null;
  editedAt: string | null;
  createdAt: string;
}
interface OutletOption { id: string; name: string; kind?: 'RESTO' | 'KANTOR'; address: string; city: string | null; paydayDay: number }
interface Department { id: string; name: string; positions: { id: string; title: string }[] }

const TYPES: { value: DocType; label: string; category: Category; title: string }[] = [
  { value: 'SK_PENGANGKATAN', label: 'SK Pengangkatan Karyawan Tetap', category: 'SK', title: 'Pengangkatan Karyawan Tetap' },
  { value: 'SK_PROMOSI', label: 'SK Promosi Jabatan', category: 'SK', title: 'Promosi Jabatan' },
  { value: 'SK_MUTASI', label: 'SK Mutasi Cabang', category: 'SK', title: 'Mutasi Cabang' },
  { value: 'SK_PENYESUAIAN_GAJI', label: 'SK Penyesuaian Gaji', category: 'SK', title: 'Penyesuaian Gaji' },
  { value: 'PKWT_KRU', label: 'Kontrak PKWT (waktu tertentu)', category: 'PKWT', title: 'Perjanjian Kerja Waktu Tertentu' },
  { value: 'PKWTT_TETAP', label: 'Kontrak PKWTT (karyawan tetap)', category: 'PKWT', title: 'Perjanjian Kerja Waktu Tidak Tertentu' },
  { value: 'SE_LIBUR_OPERASIONAL', label: 'Edaran Libur Operasional', category: 'EDARAN', title: 'Penyesuaian Operasional Hari Libur' },
  { value: 'SE_KUOTA_LIBUR', label: 'Edaran Kuota Libur Kru', category: 'EDARAN', title: 'Kuota Libur Kru' },
  { value: 'SE_CUTI_TAHUNAN', label: 'Edaran Cuti Tahunan', category: 'EDARAN', title: 'Cuti Tahunan Berjenjang' },
  { value: 'SE_CUSTOM', label: 'Edaran lainnya', category: 'EDARAN', title: 'Himbauan Operasional' },
];
const TYPE_BY = Object.fromEntries(TYPES.map((t) => [t.value, t])) as Record<DocType, (typeof TYPES)[number]>;
const APPLY_EFFECT: Partial<Record<DocType, string>> = {
  SK_MUTASI: 'cabang karyawan diganti ke cabang tujuan',
  SK_PROMOSI: 'jabatan karyawan diganti ke jabatan baru',
  SK_PENGANGKATAN: 'status kerja karyawan menjadi Tetap',
  PKWTT_TETAP: 'status kerja karyawan menjadi Tetap, atau Masa percobaan selama masa percobaannya belum lewat',
  PKWT_KRU: 'status kerja karyawan menjadi Kontrak',
};
const DOC_HEADING: Record<Category, string> = {
  SK: 'SURAT KEPUTUSAN',
  PKWT: 'PERJANJIAN KERJA',
  EDARAN: 'SURAT EDARAN',
};
const DEFAULT_BODY: Record<Category, string> = {
  SK: 'Keputusan ini berlaku sejak tanggal yang ditetapkan. Apabila di kemudian hari terdapat kekeliruan, akan diadakan perbaikan sebagaimana mestinya.',
  PKWT: '',
  EDARAN: '',
};
const SIGNATORY_KEY = 'hris-legal-signatory';
// Penanda tangan semua kontrak kerja (keputusan pemilik 25 Desember 2026); tetap bisa diganti di formulir
const CONTRACT_SIGNATORY = { name: 'Arif Gunawan Panggabean', role: 'Manager' };

const rupiah = (v: string | number) => `Rp ${Number(v).toLocaleString('id-ID')}`;
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const CATEGORY_LABEL: Record<Category, string> = { SK: 'Surat keputusan', PKWT: 'Kontrak kerja', EDARAN: 'Surat edaran' };
const CATEGORY_TINT: Record<Category, string> = { SK: 'bg-blue-100 text-blue-900', PKWT: 'bg-violet-100 text-violet-900', EDARAN: 'bg-emerald-100 text-emerald-900' };
type Status = 'active' | 'pending' | 'cancelled';
const statusOf = (d: LegalDoc): Status => (d.status === 'CANCELLED' ? 'cancelled' : APPLY_EFFECT[d.docType] && !d.appliedAt ? 'pending' : 'active');
const STATUS_LABEL: Record<Status, string> = { active: 'Berlaku', pending: 'Belum diterapkan', cancelled: 'Dibatalkan' };
const ICON = 'inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-600 hover:bg-slate-200 hover:text-slate-900 sm:h-9 sm:w-9';
const CELL = 'hidden px-2 py-3 md:table-cell xl:px-3';

/**
 * Surat & kontrak resmi dalam satu rekapan: arsip di server, nomor otomatis, terapkan ke data karyawan,
 * batalkan dengan alasan. `clause` = klausul dari SOP → Klausul Baku yang langsung dibuka di formulir surat baru.
 */
export default function LegalDocsModule({ clause, onClauseUsed }: { clause: string | null; onClauseUsed: () => void }) {
  const role = getSessionUser()?.role;
  const canManage = role === 'SUPER_ADMIN' || role === 'HR_ADMIN';
  const isStoreManager = role === 'STORE_MANAGER';
  const [docs, setDocs] = useState<LegalDoc[] | null>(null);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [outletId, setOutletId] = useState('');
  const [category, setCategory] = useState<'' | Category>('');
  const [status, setStatus] = useState<'' | Status>('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(!!clause && canManage);
  const [editing, setEditing] = useState<LegalDoc | null>(null);
  const [deleting, setDeleting] = useState<LegalDoc | null>(null);
  const [viewing, setViewing] = useState<LegalDoc | null>(null);
  const [applying, setApplying] = useState<LegalDoc | null>(null);
  const [cancelling, setCancelling] = useState<LegalDoc | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    return apiFetch<LegalDoc[]>('/legal-docs')
      .then((d) => {
        setDocs(d);
        setError(null);
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (!isStoreManager) apiFetch<OutletOption[]>('/outlets').then(setOutlets).catch(() => setOutlets([]));
  }, [isStoreManager]);

  const today = todayYmd();
  // Surat edaran berlaku untuk semua outlet, jadi tetap tampil saat satu outlet dipilih
  const inOutlet = useMemo(() => (docs ?? []).filter((d) => !outletId || d.category === 'EDARAN' || d.outletId === outletId), [docs, outletId]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inOutlet.filter(
      (d) =>
        (!category || d.category === category) &&
        (!status || statusOf(d) === status) &&
        (!q || [d.docNumber, d.title, d.employeeName, d.employeeNik, d.audience, d.subject].some((v) => v?.toLowerCase().includes(q))),
    );
  }, [inOutlet, category, status, query]);
  const count = (c: Category) => inOutlet.filter((d) => d.category === c).length;
  const pending = inOutlet.filter((d) => statusOf(d) === 'pending').length;

  if (creating || editing) {
    return (
      <IssueForm
        key={editing?.id ?? 'new'}
        editing={editing}
        pendingClause={clause}
        onClauseUsed={onClauseUsed}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onIssued={(doc) => {
          setCreating(false);
          setEditing(null);
          setNotice(`Surat ${doc.docNumber} ${editing ? 'diubah' : 'diterbitkan'}.`);
          setViewing(doc);
          load();
        }}
      />
    );
  }

  const actions = (d: LegalDoc) => {
    const effective = d.effectiveDate.slice(0, 10);
    const open = canManage && d.status === 'ISSUED' && !d.appliedAt;
    const early = effective > today;
    return [
      { label: 'Review & cetak', Icon: Eye, act: () => setViewing(d), tone: 'hover:bg-slate-200 hover:text-slate-900' },
      canManage && {
        label: d.appliedAt ? 'Sudah diterapkan, tidak bisa diubah' : d.status === 'CANCELLED' ? 'Sudah dibatalkan, tidak bisa diubah' : 'Edit',
        Icon: Pencil,
        act: () => setEditing(d),
        disabled: !open,
        tone: 'hover:bg-slate-200 hover:text-slate-900',
      },
      open && APPLY_EFFECT[d.docType] && {
        label: early ? `Bisa diterapkan mulai ${longDate(effective)}` : 'Terapkan ke data karyawan',
        Icon: Check,
        act: () => setApplying(d),
        disabled: early,
        tone: 'hover:bg-emerald-100 hover:text-emerald-800',
      },
      open && { label: 'Batalkan surat', Icon: Ban, act: () => setCancelling(d), tone: 'hover:bg-rose-100 hover:text-rose-700' },
      canManage && {
        label: d.appliedAt ? 'Sudah diterapkan, tidak bisa dihapus' : 'Hapus',
        Icon: Trash2,
        act: () => setDeleting(d),
        disabled: !!d.appliedAt,
        tone: 'hover:bg-rose-100 hover:text-rose-700',
      },
    ].flatMap((a) =>
      a
        ? [
            <button
              key={a.label}
              type="button"
              title={a.label}
              aria-label={`${a.label}: ${d.docNumber}`}
              disabled={'disabled' in a && a.disabled}
              onClick={() => {
                setNotice(null);
                a.act();
              }}
              className={`inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-600 disabled:opacity-40 sm:h-9 sm:w-9 ${a.tone}`}
            >
              <a.Icon className="h-4 w-4" aria-hidden />
            </button>,
          ]
        : [],
    );
  };
  const statusTag = (d: LegalDoc) => {
    const st = statusOf(d);
    const tint = st === 'pending' ? 'bg-yellow-300 text-ink' : st === 'cancelled' ? 'bg-slate-200 text-slate-800' : 'bg-emerald-100 text-emerald-900';
    return (
      <>
        <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${tint}`}>{d.appliedAt && st === 'active' ? 'Sudah diterapkan' : STATUS_LABEL[st]}</span>
        {d.cancelReason && <span className="mt-1 block max-w-[14rem] text-xs text-slate-600">{d.cancelReason}</span>}
      </>
    );
  };
  const target = (d: LegalDoc) =>
    d.category === 'EDARAN' ? (
      d.audience || 'Seluruh karyawan'
    ) : (
      <>
        <span className="block font-medium text-slate-900">{d.employeeName}</span>
        <span className="block text-xs text-slate-600">{d.outletName}</span>
        {d.targetOutlet && <span className="block text-xs text-slate-600">Ke cabang: {d.targetOutlet.name}</span>}
        {d.targetPosition && <span className="block text-xs text-slate-600">Jabatan baru: {d.targetPosition.title}</span>}
      </>
    );
  const period = (d: LegalDoc) => (
    <>
      {longDate(d.effectiveDate)}
      {d.expiredDate && <span className="block text-xs text-slate-600">s.d. {longDate(d.expiredDate)}</span>}
    </>
  );

  return (
    <div className="-m-4 text-sm sm:-m-6 lg:flex lg:h-[calc(100%+3rem)] lg:flex-col">
      <div className={BAR}>
        {outlets.length > 1 && (
          <select aria-label="Outlet" value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input font-medium sm:w-auto">
            <option value="">Semua outlet</option>
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        )}
        <select aria-label="Jenis surat" value={category} onChange={(e) => setCategory(e.target.value as '' | Category)} className="input w-auto flex-1 sm:flex-none">
          <option value="">Semua jenis</option>
          {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
            <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>
          ))}
        </select>
        <select aria-label="Status surat" value={status} onChange={(e) => setStatus(e.target.value as '' | Status)} className="input w-auto flex-1 sm:flex-none">
          <option value="">Semua status</option>
          {(Object.keys(STATUS_LABEL) as Status[]).map((v) => (
            <option key={v} value={v}>{STATUS_LABEL[v]}</option>
          ))}
        </select>
        <div className="relative min-w-[11rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
          <label htmlFor="legal-search" className="sr-only">Cari surat</label>
          <input id="legal-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nomor, judul, atau nama" className="input h-full pl-9" />
        </div>
        <button type="button" onClick={load} disabled={loading} aria-label="Muat ulang" title="Muat ulang" className="btn btn-secondary w-11 shrink-0 px-0 sm:w-10">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden />
        </button>
      </div>

      <article aria-label="Surat dan kontrak" className="min-w-0 bg-canvas lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        <PageHead
          title="Surat & kontrak"
          subtitle={outlets.find((o) => o.id === outletId)?.name ?? (isStoreManager ? 'Cabang Anda' : 'Semua outlet')}
          total={['surat', docs ? inOutlet.length : '–']}
          figures={([['Surat keputusan', count('SK')], ['Kontrak kerja', count('PKWT')], ['Surat edaran', count('EDARAN')], ['Belum diterapkan', pending]] as [string, number][]).map(([label, n]) => [label, docs ? n : '–'])}
          actions={canManage && (
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setCreating(true);
              }}
              className="btn btn-utama"
            >
              <Plus className="h-4 w-4" aria-hidden /> Buat surat
            </button>
          )}
        />

        {error && <p role="alert" className="alert-error mx-4 mt-4 sm:mx-8">{error}</p>}
        {notice && <p role="status" className="alert-success mx-4 mt-4 sm:mx-8">{notice}</p>}

        {docs === null ? (
          loading && (
            <p className="flex items-center justify-center gap-2 p-10 text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat surat…
            </p>
          )
        ) : shown.length === 0 ? (
          <p className="p-10 text-center text-slate-600">{docs.length === 0 ? 'Belum ada surat yang diterbitkan.' : 'Tidak ada surat yang cocok.'}</p>
        ) : (
          <table className="w-full text-left">
            <thead>
              <tr className="border-b-2 border-ink text-xs text-slate-700">
                <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">Surat</th>
                <th scope="col" className={`${CELL} font-medium`}>Jenis</th>
                <th scope="col" className={`${CELL} font-medium`}>Untuk</th>
                <th scope="col" className={`${CELL} font-medium`}>Berlaku</th>
                <th scope="col" className={`${CELL} font-medium`}>Status</th>
                <th scope="col" className="hidden py-3 pl-2 pr-8 text-right font-medium md:table-cell">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {shown.map((d) => (
                <tr key={d.id} className="align-top hover:bg-slate-50">
                  <td className="py-3 pl-4 pr-4 sm:pl-8 md:pr-2">
                    <button type="button" onClick={() => setViewing(d)} className="text-left font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900">
                      {TYPE_BY[d.docType]?.label ?? d.docType}
                    </button>
                    <span className="mt-0.5 block text-xs tabular-nums text-slate-600">{d.docNumber}</span>
                    {d.editedAt && <span className="block text-xs text-slate-600">Diubah {longDate(d.editedAt)}</span>}
                    <div className="mt-2 space-y-1.5 md:hidden">
                      <div>{target(d)}</div>
                      <div className="text-slate-700">{period(d)}</div>
                      <div>{statusTag(d)}</div>
                      <div className="-ml-3 flex">{actions(d)}</div>
                    </div>
                  </td>
                  <td className={`${CELL} whitespace-nowrap`}>
                    <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${CATEGORY_TINT[d.category]}`}>{CATEGORY_LABEL[d.category]}</span>
                  </td>
                  <td className={CELL}>{target(d)}</td>
                  <td className={`${CELL} whitespace-nowrap`}>{period(d)}</td>
                  <td className={CELL}>{statusTag(d)}</td>
                  <td className="hidden whitespace-nowrap py-1.5 pl-2 pr-6 text-right md:table-cell">{actions(d)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>

      {viewing && <DocViewer doc={viewing} onClose={() => setViewing(null)} />}
      {deleting && (
        <DeleteDialog
          doc={deleting}
          onClose={() => setDeleting(null)}
          onDone={() => {
            setNotice(`Surat ${deleting.docNumber} dihapus.`);
            setDeleting(null);
            load();
          }}
        />
      )}
      {applying && (
        <ApplyDialog
          doc={applying}
          onClose={() => setApplying(null)}
          onDone={() => {
            setNotice(`Surat ${applying.docNumber} diterapkan ke data karyawan.`);
            setApplying(null);
            load();
          }}
        />
      )}
      {cancelling && (
        <CancelDialog
          doc={cancelling}
          onClose={() => setCancelling(null)}
          onDone={() => {
            setNotice(`Surat ${cancelling.docNumber} dibatalkan.`);
            setCancelling(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function ApplyDialog({ doc, onClose, onDone }: { doc: LegalDoc; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  async function apply() {
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/legal-docs/${doc.id}/apply`, { method: 'POST' });
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }
  return (
    <Dialog title="Terapkan surat?" onClose={() => !saving && onClose()}>
      <p className="text-slate-700">
        {doc.docNumber}, {doc.employeeName}: {APPLY_EFFECT[doc.docType]}. Tidak bisa dibatalkan.
      </p>
      {error && <p role="alert" className="alert-error">{error}</p>}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" disabled={saving} onClick={onClose} className="btn btn-ghost">Batal</button>
        <button type="button" disabled={saving} onClick={apply} className="btn btn-primary">
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Terapkan
        </button>
      </div>
    </Dialog>
  );
}

function DeleteDialog({ doc, onClose, onDone }: { doc: LegalDoc; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  async function remove() {
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/legal-docs/${doc.id}`, { method: 'DELETE' });
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }
  return (
    <Dialog title="Hapus surat?" onClose={() => !saving && onClose()}>
      <p className="text-slate-700">
        {doc.docNumber}, {doc.employeeName ?? doc.title}. Surat hilang dari arsip dan tidak bisa dikembalikan. Nomornya tidak dipakai lagi.
        {doc.status === 'ISSUED' && ' Kalau hanya salah isi, pakai Edit atau Batalkan supaya arsipnya tetap ada.'}
      </p>
      {error && <p role="alert" className="alert-error">{error}</p>}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" disabled={saving} onClick={onClose} className="btn btn-ghost">Kembali</button>
        <button type="button" disabled={saving} onClick={remove} className="btn btn-danger">
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Hapus permanen
        </button>
      </div>
    </Dialog>
  );
}

function CancelDialog({ doc, onClose, onDone }: { doc: LegalDoc; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/legal-docs/${doc.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog title="Batalkan surat" onClose={() => !saving && onClose()}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-slate-700">
          <span className="font-mono">{doc.docNumber}</span> · {doc.title}. Surat yang dibatalkan tetap ada di arsip dengan alasannya.
        </p>
        <label className="block space-y-1">
          <span className="field-label">Alasan pembatalan</span>
          <input required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className="input" />
        </label>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" disabled={saving} onClick={onClose} className="btn btn-ghost">Kembali</button>
          <button type="submit" disabled={saving} className="btn btn-danger">
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Batalkan surat
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function readSignatory(): { name: string; role: string } {
  try {
    const v = JSON.parse(localStorage.getItem(SIGNATORY_KEY) ?? 'null');
    if (v && typeof v.name === 'string' && typeof v.role === 'string') return v;
  } catch {
    // Penyimpanan browser tidak tersedia; pakai isian kosong
  }
  return { name: '', role: '' };
}

function IssueForm({
  editing,
  pendingClause,
  onClauseUsed,
  onClose,
  onIssued,
}: {
  /** Surat yang diubah; kosong = surat baru */
  editing: LegalDoc | null;
  pendingClause: string | null;
  onClauseUsed: () => void;
  onClose: () => void;
  onIssued: (doc: LegalDoc) => void;
}) {
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [form, setForm] = useState(() => {
    if (editing) {
      return {
        docType: editing.docType,
        employeeId: editing.employeeId ?? '',
        targetOutletId: editing.targetOutlet?.id ?? '',
        targetPositionId: editing.targetPosition?.id ?? '',
        salaryAmount: editing.salaryAmount ? String(Number(editing.salaryAmount)) : '',
        audience: editing.audience ?? '',
        subject: editing.subject ?? '',
        title: editing.title,
        effectiveDate: editing.effectiveDate.slice(0, 10),
        expiredDate: editing.expiredDate?.slice(0, 10) ?? '',
        signatoryName: editing.signatoryName,
        signatoryRole: editing.signatoryRole,
        considerations: editing.considerations.join('\n'),
        decisions: editing.decisions.join('\n'),
        contentBody: editing.contentBody,
        probationMonths: String(editing.probationMonths ?? 0),
      };
    }
    const sig = readSignatory();
    return {
      docType: 'SK_PROMOSI' as DocType,
      employeeId: '',
      targetOutletId: '',
      targetPositionId: '',
      salaryAmount: '',
      audience: 'Seluruh pimpinan cabang dan kru',
      subject: '',
      title: TYPE_BY.SK_PROMOSI.title,
      effectiveDate: todayYmd(),
      expiredDate: '',
      signatoryName: sig.name,
      signatoryRole: sig.role,
      considerations: '',
      decisions: '',
      contentBody: pendingClause ? `${DEFAULT_BODY.SK}\n\n${pendingClause}` : DEFAULT_BODY.SK,
      probationMonths: '3',
    };
  });
  // Pasal kontrak mengikuti isian sampai HR mengubahnya sendiri
  const [customBody, setCustomBody] = useState(!!editing);
  const [pay, setPay] = useState<{ outletId: string; settings: PayRules } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch<EmployeeRecord[]>('/employees').then((d) => setEmployees(d.filter((e) => e.user.isActive))).catch((e) => setError((e as Error).message));
    apiFetch<OutletOption[]>('/outlets').then(setOutlets).catch(() => setOutlets([]));
    apiFetch<Department[]>('/departments').then(setDepartments).catch(() => setDepartments([]));
  }, []);

  // Klausulnya sudah masuk ke isi awal formulir di atas
  useEffect(onClauseUsed, [onClauseUsed]);

  const type = TYPE_BY[form.docType];
  const isEdaran = type.category === 'EDARAN';
  const employee = employees.find((e) => e.id === form.employeeId);
  const isContract = type.category === 'PKWT';
  const permanent = form.docType === 'PKWTT_TETAP';
  const outletOf = isContract ? outlets.find((o) => o.id === (editing?.outletId ?? employee?.outletId)) : undefined;
  const payOutlet = outletOf?.id;
  useEffect(() => {
    if (!payOutlet) return;
    let live = true;
    apiFetch<{ settings: PayRules }>(`/payroll/settings/outlets/${payOutlet}`)
      .then((d) => live && setPay({ outletId: payOutlet, settings: d.settings }))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [payOutlet]);
  const office = outletOf?.kind === 'KANTOR';
  const missing = isContract && employee ? [!employee.birthDate && 'tanggal lahir', !employee.gender && 'jenis kelamin', !employee.address?.trim() && 'alamat KTP'].filter(Boolean) : [];
  const generated =
    isContract && employee && outletOf && pay?.outletId === outletOf.id && form.effectiveDate && (permanent || form.expiredDate)
      ? contractBody({
          permanent,
          position: editing?.positionTitle ?? employee.position.title,
          outlet: outletOf.name,
          outletAddress: outletOf.address,
          start: form.effectiveDate,
          end: form.expiredDate,
          reason: form.subject.trim() || '…',
          probationMonths: Number(form.probationMonths),
          salary: Number(form.salaryAmount),
          office,
          paydayDay: outletOf.paydayDay,
          pay: pay.settings,
        })
      : '';
  const body = isContract && !customBody ? generated : form.contentBody;
  const editBody = (contentBody: string) => {
    setCustomBody(true);
    setForm((f) => ({ ...f, contentBody }));
  };
  const addClause = (text: string) => editBody(body ? `${body}\n\n${text}` : text);
  const preview: LegalDoc | null =
    isContract && employee
      ? {
          ...(editing ?? { id: '', docNumber: 'nomor dibuat saat terbit', createdAt: todayYmd(), status: 'ISSUED', cancelReason: null, appliedAt: null, editedAt: null }),
          docType: form.docType,
          category: 'PKWT',
          employeeId: employee.id,
          employeeName: editing?.employeeName ?? employee.fullName,
          employeeNik: editing?.employeeNik ?? employee.nik,
          positionTitle: editing?.positionTitle ?? employee.position.title,
          outletId: employee.outletId,
          outletName: editing?.outletName ?? employee.outlet.name,
          targetPosition: null,
          targetOutlet: null,
          salaryAmount: form.salaryAmount || null,
          audience: null,
          subject: form.subject,
          title: form.title,
          effectiveDate: form.effectiveDate,
          expiredDate: form.expiredDate || null,
          signatoryName: form.signatoryName,
          signatoryRole: form.signatoryRole,
          contentBody: body,
          considerations: [],
          decisions: [],
          probationMonths: Number(form.probationMonths),
          party: {
            birthPlace: employee.birthPlace,
            birthDate: employee.birthDate?.slice(0, 10) ?? '',
            gender: employee.gender ?? '',
            address: employee.address ?? '',
            outletAddress: outletOf?.address ?? '',
            outletCity: outletOf?.city ?? null,
          },
        }
      : null;

  function pickEmployee(id: string) {
    const e = employees.find((x) => x.id === id);
    // Karyawan yang sudah lewat 3 bulan tidak perlu masa percobaan lagi
    setForm((f) => ({ ...f, employeeId: id, probationMonths: e && periodEnd(e.joinDate.slice(0, 10), 3) < f.effectiveDate ? '0' : '3' }));
  }

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [key]: e.target.value });

  function changeType(docType: DocType) {
    const next = TYPE_BY[docType];
    const wasContract = isContract;
    const sig = next.category === 'PKWT' ? CONTRACT_SIGNATORY : readSignatory();
    setCustomBody(false);
    setForm((f) => ({
      ...f,
      docType,
      title: next.title,
      ...((next.category === 'PKWT') !== wasContract && { signatoryName: sig.name, signatoryRole: sig.role }),
      contentBody: next.category === 'EDARAN' ? EDARAN_TEMPLATES[docType] ?? '' : f.contentBody && TYPE_BY[f.docType].category === 'SK' ? f.contentBody : DEFAULT_BODY[next.category],
      subject: next.category === 'EDARAN' ? next.title : '',
      expiredDate: docType === 'PKWT_KRU' ? f.expiredDate : '',
    }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        docType: form.docType,
        title: form.title,
        effectiveDate: form.effectiveDate,
        signatoryName: form.signatoryName,
        signatoryRole: form.signatoryRole,
        contentBody: body,
        considerations: isContract ? [] : lines(form.considerations),
        decisions: isContract ? [] : lines(form.decisions),
        ...(form.docType === 'PKWT_KRU' && { subject: form.subject }),
        ...(permanent && { probationMonths: Number(form.probationMonths) }),
        ...(isEdaran
          ? { audience: form.audience, subject: form.subject }
          : {
              employeeId: form.employeeId,
              ...(form.targetOutletId && { targetOutletId: form.targetOutletId }),
              ...(form.targetPositionId && { targetPositionId: form.targetPositionId }),
              ...(form.salaryAmount && { salaryAmount: Number(form.salaryAmount) }),
              ...(form.expiredDate && { expiredDate: form.expiredDate }),
            }),
      };
      const doc = await apiFetch<LegalDoc>(editing ? `/legal-docs/${editing.id}` : '/legal-docs', { method: editing ? 'PUT' : 'POST', body: JSON.stringify(payload) });
      try {
        if (!isContract) localStorage.setItem(SIGNATORY_KEY, JSON.stringify({ name: form.signatoryName, role: form.signatoryRole }));
      } catch {
        // Tidak bisa mengingat penanda tangan di perangkat ini; tidak masalah
      }
      onIssued(doc);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className={isContract ? 'card grid gap-6 p-4 xl:grid-cols-[minmax(0,1fr)_30rem]' : 'card p-4'}>
    <div className="min-w-0 space-y-4">
      <div>
        <h2 className="text-base font-semibold text-slate-900">{editing ? `Edit surat ${editing.docNumber}` : 'Buat surat'}</h2>
        <p className="text-sm text-slate-600">
          {editing
            ? 'Nomor, jenis surat, dan karyawannya tetap. Kalau surat sudah dicetak, cetak ulang setelah disimpan.'
            : 'Nomor surat dibuat otomatis saat diterbitkan. Surat masih bisa diedit selama belum diterapkan ke data karyawan.'}
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block space-y-1">
          <span className="field-label">Jenis surat</span>
          <select disabled={!!editing} value={form.docType} onChange={(e) => changeType(e.target.value as DocType)} className="input">
            {(['SK', 'PKWT', 'EDARAN'] as const).map((c) => (
              <optgroup key={c} label={c === 'SK' ? 'Surat keputusan' : c === 'PKWT' ? 'Kontrak kerja' : 'Surat edaran'}>
                {TYPES.filter((t) => t.category === c).map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </optgroup>
            ))}
          </select>
          {isContract && (
            <span className="text-xs text-slate-600">
              {permanent ? 'Untuk kru harian outlet. Boleh memakai masa percobaan sampai 3 bulan.' : 'Hanya untuk pekerjaan sementara, musiman, atau outlet baru. Paling lama 2 tahun, tanpa masa percobaan.'}
            </span>
          )}
        </label>
        {!isContract && (
          <label className="block space-y-1">
            <span className="field-label">Judul / tentang</span>
            <input required maxLength={200} value={form.title} onChange={set('title')} className="input" />
          </label>
        )}

        {isEdaran ? (
          <>
            <label className="block space-y-1">
              <span className="field-label">Ditujukan kepada</span>
              <input maxLength={300} value={form.audience} onChange={set('audience')} className="input" />
            </label>
            <label className="block space-y-1">
              <span className="field-label">Perihal</span>
              <input maxLength={200} value={form.subject} onChange={set('subject')} className="input" />
            </label>
          </>
        ) : (
          <>
            <label className="block space-y-1 md:col-span-2">
              <span className="field-label">Karyawan</span>
              <select required disabled={!!editing} value={form.employeeId} onChange={(e) => pickEmployee(e.target.value)} className="input">
                <option value="">{editing ? editing.employeeName : 'Pilih karyawan'}</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.fullName} · {e.position.title} · {e.outlet.name}</option>
                ))}
              </select>
              {employee && <span className="text-xs text-slate-500">Sekarang: {employee.position.title} di {employee.outlet.name}, NIK {employee.nik}</span>}
              {missing.length > 0 && (
                <p role="alert" className="alert-error">
                  Data belum lengkap: {missing.join(', ')}. Kontrak belum bisa {editing ? 'disimpan' : 'diterbitkan'}. Lengkapi dulu di Data Karyawan.
                </p>
              )}
            </label>
            {(form.docType === 'SK_MUTASI' || form.docType === 'SK_PROMOSI') && (
              <label className="block space-y-1">
                <span className="field-label">{form.docType === 'SK_MUTASI' ? 'Cabang tujuan' : 'Cabang baru (opsional)'}</span>
                <select required={form.docType === 'SK_MUTASI'} value={form.targetOutletId} onChange={set('targetOutletId')} className="input">
                  <option value="">{form.docType === 'SK_MUTASI' ? 'Pilih cabang' : 'Tetap di cabang sekarang'}</option>
                  {outlets.filter((o) => o.id !== employee?.outletId).map((o) => (
                    <option key={o.id} value={o.id}>{o.name}</option>
                  ))}
                </select>
              </label>
            )}
            {form.docType === 'SK_PROMOSI' && (
              <label className="block space-y-1">
                <span className="field-label">Jabatan baru</span>
                <select required value={form.targetPositionId} onChange={set('targetPositionId')} className="input">
                  <option value="">Pilih jabatan</option>
                  {departments.map((d) => (
                    <optgroup key={d.id} label={d.name}>
                      {d.positions.map((p) => (
                        <option key={p.id} value={p.id}>{p.title}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
            )}
            {(form.docType === 'SK_PENYESUAIAN_GAJI' || isContract) && (
              <label className="block space-y-1">
                <span className="field-label">Gaji pokok per bulan (Rp){isContract && !office ? ' (kosong = ikut aturan gaji)' : ''}</span>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  required={!isContract || office}
                  value={form.salaryAmount}
                  onChange={set('salaryAmount')}
                  className="input"
                />
                <span className="text-xs text-slate-500">Hanya tercantum di surat; perhitungan gaji tetap mengikuti aturan cabang (menu Cabang).</span>
              </label>
            )}
          </>
        )}

        <label className="block space-y-1">
          <span className="field-label">{isContract ? 'Mulai berlaku' : 'Tanggal berlaku'}</span>
          <input required type="date" value={form.effectiveDate} onChange={set('effectiveDate')} className="input" />
        </label>
        {form.docType === 'PKWT_KRU' && (
          <>
            <label className="block space-y-1">
              <span className="field-label">Tanggal berakhir kontrak</span>
              <input required type="date" min={form.effectiveDate} max={form.effectiveDate && periodEnd(form.effectiveDate, 24)} value={form.expiredDate} onChange={set('expiredDate')} className="input" />
            </label>
            <label className="block space-y-1">
              <span className="field-label">Alasan pekerjaan ini sementara</span>
              <input required maxLength={200} value={form.subject} onChange={set('subject')} placeholder="Contoh: pembukaan outlet baru" className="input" />
            </label>
          </>
        )}
        {permanent && (
          <label className="block space-y-1">
            <span className="field-label">Masa percobaan</span>
            <select value={form.probationMonths} onChange={set('probationMonths')} className="input">
              <option value="0">Tanpa masa percobaan</option>
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>{n} bulan{form.effectiveDate && `, sampai ${longDate(periodEnd(form.effectiveDate, n))}`}</option>
              ))}
            </select>
          </label>
        )}
        <label className="block space-y-1">
          <span className="field-label">Nama penanda tangan</span>
          <input required maxLength={100} value={form.signatoryName} onChange={set('signatoryName')} className="input" />
        </label>
        <label className="block space-y-1">
          <span className="field-label">Jabatan penanda tangan</span>
          <input required maxLength={100} value={form.signatoryRole} onChange={set('signatoryRole')} className="input" />
        </label>
      </div>

      {!isEdaran && !isContract && (
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block space-y-1">
            <span className="field-label">Menimbang (satu butir per baris, opsional)</span>
            <textarea rows={3} value={form.considerations} onChange={set('considerations')} className="input" />
          </label>
          <label className="block space-y-1">
            <span className="field-label">Memutuskan (satu butir per baris, opsional)</span>
            <textarea rows={3} value={form.decisions} onChange={set('decisions')} className="input" />
          </label>
        </div>
      )}
      <label className="block space-y-1">
        <span className="field-label">{isContract ? 'Isi pasal' : 'Isi surat'}</span>
        <textarea required rows={isContract ? 14 : 8} maxLength={20000} value={body} onChange={(e) => editBody(e.target.value)} placeholder={isContract ? 'Tersusun sendiri setelah karyawan dan tanggal diisi' : undefined} className="input" />
      </label>
      {isContract && customBody && generated && body !== generated && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-700">
          <p className="min-w-0 flex-1">Isi pasal berbeda dari susunan otomatis, jadi perubahan tanggal, gaji, atau masa percobaan tidak ikut masuk ke pasal.</p>
          <button type="button" onClick={() => setCustomBody(false)} className="btn btn-ghost">
            <RefreshCw className="h-4 w-4" aria-hidden /> Susun ulang pasal
          </button>
        </div>
      )}
      <label className="block space-y-1 md:max-w-md">
        <span className="field-label">Tambahkan klausul baku ke isi surat</span>
        <select
          value=""
          onChange={(e) => {
            const c = LEGAL_CLAUSES.find((x) => x.id === e.target.value);
            if (c) addClause(c.text);
          }}
          className="input"
        >
          <option value="">Pilih klausul</option>
          {LEGAL_CLAUSES.map((c) => (
            <option key={c.id} value={c.id}>{c.title}</option>
          ))}
        </select>
      </label>
      {error && <p role="alert" className="alert-error">{error}</p>}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" disabled={saving} onClick={onClose} className="btn btn-ghost">Batal</button>
        <button type="submit" disabled={saving || missing.length > 0} className="btn btn-primary">
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {editing ? 'Simpan perubahan' : isContract ? 'Terbitkan kontrak' : 'Terbitkan surat'}
        </button>
      </div>
    </div>
    {isContract && (
      <div className="min-w-0 space-y-2">
        <h3 className="field-label">Hasil cetak</h3>
        {preview ? (
          <iframe title="Hasil cetak kontrak" srcDoc={docHtml(preview, window.location.origin)} className="h-[42rem] w-full rounded-md border border-slate-300 bg-white" />
        ) : (
          <p className="text-sm text-slate-600">Pilih karyawan untuk melihat kontraknya.</p>
        )}
      </div>
    )}
    </form>
  );
}

/** Klausul acuan (menu SOP → Klausul Baku); HR membukanya langsung di formulir surat baru. */
export function ClauseLibrary({ onUse }: { onUse: (text: string) => void }) {
  const canUse = ['SUPER_ADMIN', 'HR_ADMIN'].includes(getSessionUser()?.role ?? '');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const api = usePeek({ width: 520, min: 320 });
  const categories = Array.from(new Set(LEGAL_CLAUSES.map((c) => c.category)));
  const q = query.trim().toLowerCase();
  const shown = LEGAL_CLAUSES.filter((c) => (!category || c.category === category) && (!q || `${c.title} ${c.category} ${c.text}`.toLowerCase().includes(q)));
  const opened = LEGAL_CLAUSES.find((c) => c.id === openId);
  const peeked = LEGAL_CLAUSES.find((c) => c.id === api.peek?.id);
  return (
    <>
      <ModulePage
        onScroll={api.close}
        bar={
          <>
            <select aria-label="Kategori klausul" value={category} onChange={(e) => setCategory(e.target.value)} className="input font-medium sm:w-auto">
              <option value="">Semua kategori</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <div className="relative min-w-[11rem] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
              <label htmlFor="clause-search" className="sr-only">Cari klausul</label>
              <input id="clause-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari judul atau isi klausul" className="input h-full pl-9" />
            </div>
          </>
        }
        title="Klausul baku"
        subtitle="Kalimat acuan untuk isi surat dan kontrak"
        total={['Klausul', LEGAL_CLAUSES.length]}
        figures={[['Kategori', categories.length]]}
      >
        {shown.length === 0 ? (
          <p className="p-10 text-center text-slate-600">Tidak ada klausul yang cocok.</p>
        ) : (
          <table className="w-full text-left">
            <thead>
              <tr className="border-b-2 border-ink text-xs text-slate-700">
                <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">Klausul</th>
                <th scope="col" className={`${CELL} font-medium`}>Dasar</th>
                <th scope="col" className="py-3 pl-2 pr-4 text-right font-medium sm:pr-8">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {shown.map((c) => (
                <tr key={c.id} className="align-top hover:bg-slate-50">
                  <td className="py-3 pl-4 pr-2 sm:pl-8">
                    <button
                      type="button"
                      onClick={() => {
                        api.close();
                        setOpenId(c.id);
                      }}
                      onPointerEnter={(e) => api.enter(e, c.id)}
                      onPointerLeave={api.leave}
                      className="text-left font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900"
                    >
                      {c.title}
                    </button>
                    <span className="mt-0.5 block text-xs text-slate-600">{c.category}</span>
                  </td>
                  <td className={`${CELL} max-w-[20rem] text-slate-700`}>{c.legalReference ?? '-'}</td>
                  <td data-actions className="whitespace-nowrap py-1.5 pl-2 pr-2 text-right sm:pr-6">
                    <button type="button" title="Baca klausul" aria-label={`Baca: ${c.title}`} onClick={() => setOpenId(c.id)} className={ICON}>
                      <Eye className="h-4 w-4" aria-hidden />
                    </button>
                    {canUse && (
                      <button type="button" title="Pakai di surat baru" aria-label={`Pakai di surat baru: ${c.title}`} onClick={() => onUse(c.text)} className={ICON}>
                        <Copy className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </ModulePage>
      {peeked && !opened && (
        <PeekCard api={api}>
          <p className="p-4 leading-relaxed text-slate-800">{peeked.text}</p>
        </PeekCard>
      )}
      {opened && (
        <Dialog wide title={opened.title} onClose={() => setOpenId(null)}>
          <p className="text-xs text-slate-600">{[opened.category, opened.legalReference].filter(Boolean).join(', ')}</p>
          <p className="leading-relaxed text-slate-800">{opened.text}</p>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={() => setOpenId(null)} className="btn btn-ghost">Tutup</button>
            {canUse && <button type="button" onClick={() => onUse(opened.text)} className="btn btn-primary">Pakai di surat baru</button>}
          </div>
        </Dialog>
      )}
    </>
  );
}

/** Umur genap pada tanggal `on` */
function ageOn(birth: string, on: string) {
  return Number(on.slice(0, 4)) - Number(birth.slice(0, 4)) - (on.slice(5) < birth.slice(5) ? 1 : 0);
}

/** Cetakan kontrak kerja: para pihak, pasal bernomor, dua tanda tangan. */
function contractHtml(d: LegalDoc, p: ContractParty, origin: string): string {
  const row = (k: string, v: string) => `<tr><td class="k">${k}</td><td>:</td><td>${esc(v || '-')}</td></tr>`;
  // Tanggal WIB, bukan UTC: surat yang terbit dini hari tetap bertanggal hari itu
  const signed = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(d.createdAt));
  const day = new Intl.DateTimeFormat('id-ID', { weekday: 'long', timeZone: 'UTC' }).format(new Date(signed));
  const articles = d.contentBody
    .split(/\n{2,}/)
    .map((block) => {
      const [first, second, ...rest] = block.split('\n');
      const isArticle = /^Pasal \d+$/.test(first.trim());
      const text = (isArticle ? rest : block.split('\n'))
        .map((l) => {
          const m = l.match(/^(\d+)\.\s+(.*)$/);
          return m ? `<p class="n"><span>${m[1]}.</span>${esc(m[2])}</p>` : `<p>${esc(l)}</p>`;
        })
        .join('');
      return isArticle ? `<h2>${esc(first)}<br>${esc(second ?? '')}</h2>${text}` : text;
    })
    .join('');
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${esc(d.docNumber)}</title>
<style>
@page { size: A4; margin: 16mm 20mm 20mm; @bottom-left { content: "Paraf: ______ / ______"; font: 8pt Arial; } @bottom-right { content: "Halaman " counter(page) " dari " counter(pages); font: 8pt Arial; } }
body { font: 11pt/1.5 'Times New Roman', serif; color: #111; margin: 0; }
@media screen { body { padding: 20px; } }
img.kop { width: 100%; display: block; margin-bottom: 12px; }
h1 { text-align: center; font-size: 14pt; margin: 4px 0 0; } .no { text-align: center; margin: 0 0 12px; }
h2 { font-size: 11pt; text-align: center; margin: 13px 0 3px; break-after: avoid; }
p { margin: 0 0 5px; text-align: justify; orphans: 2; widows: 2; } p.n { padding-left: 24px; position: relative; break-inside: avoid; } p.n span { position: absolute; left: 0; }
table { border-collapse: collapse; margin: 2px 0 8px 12px; } td { padding: 1px 4px; vertical-align: top; } td.k { width: 140px; }
.ttd { display: grid; grid-template-columns: 1fr 1fr; text-align: center; margin-top: 22px; break-inside: avoid; } .space { height: 78px; display: flex; align-items: center; justify-content: center; } .space span { border: 1px dashed #777; padding: 12px 8px; font: 8pt Arial; color: #666; }
.void { border: 2px solid #b91c1c; color: #b91c1c; padding: 6px 10px; text-align: center; font-weight: bold; margin-bottom: 12px; }
</style></head><body>
<img class="kop" src="${origin}/kop-surat-barokah.jpg" alt="Kop surat Barokah Grup">
${d.status === 'CANCELLED' ? `<div class="void">DIBATALKAN: ${esc(d.cancelReason ?? '')}</div>` : ''}
<h1>${d.docType === 'PKWTT_TETAP' ? 'PERJANJIAN KERJA WAKTU TIDAK TERTENTU' : 'PERJANJIAN KERJA WAKTU TERTENTU'}</h1>
<p class="no">Nomor: ${esc(d.docNumber)}</p>
<p>Pada hari ini, ${day}, ${longDate(signed)}, bertempat di ${esc(p.outletCity || 'Tebing Tinggi')}, dibuat perjanjian kerja antara:</p>
<table>${row('Nama', d.signatoryName)}${row('Jabatan', d.signatoryRole)}${row('Perusahaan', `Barokah Grup, unit usaha ${d.outletName ?? '-'}`)}${row('Jenis usaha', 'Restoran')}${row('Alamat', 'Jl. Pahlawan No. 10J, Ps. Gambir, Kec. Tebing Tinggi Kota, Kota Tebing Tinggi, Sumatera Utara 20631')}${row('Alamat unit usaha', p.outletAddress)}</table>
<p>selanjutnya disebut <b>PIHAK PERTAMA</b>, dan</p>
<table>${row('Nama', d.employeeName ?? '')}${row('NIK', d.employeeNik ?? '')}${row('Tempat, tanggal lahir', p.birthDate && `${p.birthPlace ? `${p.birthPlace}, ` : ''}${longDate(p.birthDate)} (${ageOn(p.birthDate, signed)} tahun)`)}${row('Jenis kelamin', p.gender)}${row('Alamat', p.address)}</table>
<p>selanjutnya disebut <b>PIHAK KEDUA</b>. Kedua pihak sepakat mengikatkan diri dengan ketentuan berikut.</p>
${articles}
<div class="ttd"><div>PIHAK PERTAMA<br>${esc(d.signatoryRole)}<div class="space"><span>Meterai</span></div><b><u>${esc(d.signatoryName)}</u></b></div><div>PIHAK KEDUA<br>${esc(d.positionTitle ?? 'Karyawan')}<div class="space"></div><b><u>${esc(d.employeeName ?? '')}</u></b></div></div>
</body></html>`;
}

function docHtml(d: LegalDoc, origin: string): string {
  if (d.category === 'PKWT' && d.party) return contractHtml(d, d.party, origin);
  const row = (k: string, v: string) => `<tr><td class="k">${esc(k)}</td><td>: ${esc(v)}</td></tr>`;
  const list = (items: string[]) => `<ol>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ol>`;
  const rows =
    d.category === 'EDARAN'
      ? [row('Perihal', d.subject || d.title), row('Ditujukan kepada', d.audience || 'Seluruh karyawan'), row('Berlaku', longDate(d.effectiveDate))]
      : [
          row('Nama', d.employeeName ?? '-'),
          row('NIK', d.employeeNik ?? '-'),
          row('Jabatan', d.targetPosition ? `${d.targetPosition.title} (sebelumnya ${d.positionTitle})` : d.positionTitle ?? '-'),
          row('Penempatan', d.targetOutlet ? `${d.targetOutlet.name} (sebelumnya ${d.outletName})` : d.outletName ?? '-'),
          ...(d.salaryAmount ? [row('Gaji pokok', `${rupiah(d.salaryAmount)} per bulan`)] : []),
          row('Berlaku', d.expiredDate ? `${longDate(d.effectiveDate)} s.d. ${longDate(d.expiredDate)}` : longDate(d.effectiveDate)),
        ];
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${esc(d.docNumber)}</title>
<style>
@page { size: A4; margin: 18mm 18mm 20mm; }
body { font-family: 'Times New Roman', serif; color: #111; font-size: 12pt; line-height: 1.55; margin: 0; }
img.kop { width: 100%; display: block; margin-bottom: 14px; }
h1 { text-align: center; font-size: 14pt; margin: 6px 0 0; letter-spacing: .5px; }
.no { text-align: center; margin: 0 0 14px; }
.tentang { text-align: center; font-weight: bold; margin-bottom: 14px; }
table { border-collapse: collapse; margin: 6px 0 12px; } td { padding: 2px 6px; vertical-align: top; } td.k { width: 150px; }
.body { white-space: pre-wrap; text-align: justify; }
.ttd { margin-top: 36px; width: 260px; margin-left: auto; text-align: center; }
.ttd .space { height: 70px; }
.void { border: 2px solid #b91c1c; color: #b91c1c; padding: 6px 10px; text-align: center; font-weight: bold; margin-bottom: 12px; }
</style></head><body>
<img class="kop" src="${origin}/kop-surat-barokah.jpg" alt="Kop surat Barokah Grup">
${d.status === 'CANCELLED' ? `<div class="void">DIBATALKAN: ${esc(d.cancelReason ?? '')}</div>` : ''}
<h1>${DOC_HEADING[d.category]}</h1>
<p class="no">Nomor: ${esc(d.docNumber)}</p>
<p class="tentang">Tentang: ${esc(d.title)}</p>
${d.considerations.length ? `<p><b>Menimbang:</b></p>${list(d.considerations)}` : ''}
<p>${d.category === 'EDARAN' ? 'Disampaikan kepada seluruh pihak terkait:' : 'Dengan ini menetapkan kepada:'}</p>
<table>${rows.join('')}</table>
${d.decisions.length ? `<p><b>Memutuskan:</b></p>${list(d.decisions)}` : ''}
<div class="body">${esc(d.contentBody)}</div>
<div class="ttd">Ditetapkan pada ${esc(longDate(d.createdAt.slice(0, 10)))}<br>${esc(d.signatoryRole)}<div class="space"></div><b><u>${esc(d.signatoryName)}</u></b></div>
</body></html>`;
}

function DocViewer({ doc, onClose }: { doc: LegalDoc; onClose: () => void }) {
  const html = useMemo(() => docHtml(doc, typeof window === 'undefined' ? '' : window.location.origin), [doc]);
  function print() {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(html);
    w.document.close();
    w.addEventListener('load', () => w.print());
  }
  return (
    <Dialog wide title={`${TYPE_BY[doc.docType]?.label ?? 'Surat'} · ${doc.docNumber}`} onClose={onClose}>
      <div className="space-y-3">
        {doc.appliedAt && (
          <p className="text-sm text-emerald-800">Sudah diterapkan ke data karyawan pada {longDate(doc.appliedAt.slice(0, 10))}.</p>
        )}
        <iframe title="Pratinjau surat" srcDoc={html} className="h-[60vh] w-full rounded-md border border-slate-200 bg-white" />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" onClick={onClose} className="btn btn-ghost">Tutup</button>
          <button type="button" onClick={print} className="btn btn-primary">
            <Printer className="h-4 w-4" aria-hidden /> Cetak
          </button>
        </div>
      </div>
    </Dialog>
  );
}
