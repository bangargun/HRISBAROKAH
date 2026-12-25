'use client';

import { todayYmd } from '@/lib/ymd';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, Check, Copy, Eye, FileSignature, Loader2, Pencil, Plus, Printer, RefreshCw, Search, Send, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import { articleSummaries, contractBody, longDate, periodEnd, type ContractInput, type PayRules } from '@/lib/contract';
import { docHtml, isContract as isContractType, printDoc, stageLabel, type Category, type DocType, type LegalDoc } from '@/lib/legalDoc';
import { EDARAN_TEMPLATES, LEGAL_CLAUSES } from '@/lib/legalTemplates';
import CompanyRulesDialog from '@/components/sop/CompanyRulesDialog';
import ContractDialog from '@/components/ContractDialog';
import Dialog from '@/components/Dialog';
import ModulePage, { BAR, PageHead } from '@/components/ModulePage';
import { PeekCard, usePeek } from '@/components/Peek';
import type { EmployeeRecord } from '@/components/EmployeeDialog';

interface OutletOption { id: string; name: string; kind?: 'RESTO' | 'KANTOR'; address: string; city: string | null; paydayDay: number }
interface Department { id: string; name: string; positions: { id: string; title: string }[] }

/** Peraturan perusahaan: satu baris per cabang, disusun server dari aturan cabang itu. */
interface RulesRow { outletId: string; outletName: string; published: { effectiveDate: string } | null; changed: boolean }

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
};
const DEFAULT_BODY: Record<Category, string> = {
  SK: 'Keputusan ini berlaku sejak tanggal yang ditetapkan. Apabila di kemudian hari terdapat kekeliruan, akan diadakan perbaikan sebagaimana mestinya.',
  PKWT: '',
  EDARAN: '',
};
const SIGNATORY_KEY = 'hris-legal-signatory';
// Penanda tangan semua kontrak kerja (keputusan pemilik 25 Desember 2026); tetap bisa diganti di formulir
const CONTRACT_SIGNATORY = { name: 'Arif Gunawan Panggabean', role: 'Manager' };

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const CATEGORY_LABEL: Record<Category, string> = { SK: 'Surat keputusan', PKWT: 'Kontrak kerja', EDARAN: 'Surat edaran' };
const CATEGORY_TINT: Record<Category, string> = { SK: 'bg-blue-100 text-blue-900', PKWT: 'bg-violet-100 text-violet-900', EDARAN: 'bg-emerald-100 text-emerald-900' };
type Status = 'active' | 'pending' | 'cancelled';
// Kontrak selesai setelah ditandatangani; SK selesai setelah diterapkan
const statusOf = (d: LegalDoc): Status =>
  d.status === 'CANCELLED' ? 'cancelled' : (isContractType(d.docType) ? !d.signedAt && !d.appliedAt : APPLY_EFFECT[d.docType] && !d.appliedAt) ? 'pending' : 'active';
const STATUS_LABEL: Record<Status, string> = { active: 'Berlaku', pending: 'Belum selesai', cancelled: 'Dibatalkan' };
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
  const [rules, setRules] = useState<RulesRow[]>([]);
  const [rulesOf, setRulesOf] = useState<string | null>(null);
  const [category, setCategory] = useState<'' | Category | 'RULES'>('');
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
  const [approving, setApproving] = useState<LegalDoc | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    return Promise.all([apiFetch<LegalDoc[]>('/legal-docs'), apiFetch<RulesRow[]>('/legal-docs/rules')])
      .then(([d, r]) => {
        setDocs(d);
        setRules(r);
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
  const rulesPending = (r: RulesRow) => !r.published || r.changed;
  const rulesIn = rules.filter((r) => !outletId || r.outletId === outletId);
  const rulesShown = rulesIn.filter(
    (r) =>
      (!category || category === 'RULES') &&
      (!status || status === (rulesPending(r) ? 'pending' : 'active')) &&
      `peraturan perusahaan ${r.outletName}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const pending = inOutlet.filter((d) => statusOf(d) === 'pending').length + rulesIn.filter(rulesPending).length;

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
          if (doc.approval) setApproving(doc);
          else setViewing(doc);
          load();
        }}
      />
    );
  }

  const actions = (d: LegalDoc) => {
    const effective = d.effectiveDate.slice(0, 10);
    const open = canManage && d.status === 'ISSUED' && !d.appliedAt && !d.signedAt;
    const locked = d.signedAt ? 'Sudah ditandatangani' : 'Sudah diterapkan';
    const early = effective > today;
    return [
      { label: 'Review & cetak', Icon: Eye, act: () => setViewing(d), tone: 'hover:bg-slate-200 hover:text-slate-900' },
      canManage && {
        label: d.appliedAt || d.signedAt ? `${locked}, tidak bisa diubah` : d.status === 'CANCELLED' ? 'Sudah dibatalkan, tidak bisa diubah' : 'Edit',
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
      canManage && d.approval && d.status === 'ISSUED' && (d.signedAt || !d.appliedAt) && {
        label: d.approval.stage === 'DRAFT' ? 'Kirim ke kru' : 'Persetujuan kru',
        Icon: d.approval.stage === 'DRAFT' ? Send : FileSignature,
        act: () => setApproving(d),
        tone: 'hover:bg-emerald-100 hover:text-emerald-800',
      },
      open && { label: 'Batalkan surat', Icon: Ban, act: () => setCancelling(d), tone: 'hover:bg-rose-100 hover:text-rose-700' },
      canManage && {
        label: d.appliedAt || d.signedAt ? `${locked}, tidak bisa dihapus` : 'Hapus',
        Icon: Trash2,
        act: () => setDeleting(d),
        disabled: !!(d.appliedAt || d.signedAt),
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
    if (d.approval && st !== 'cancelled' && (d.signedAt || !d.appliedAt)) {
      const { text, tint } = stageLabel(d);
      return <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${tint}`}>{text}</span>;
    }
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
        <select aria-label="Jenis surat" value={category} onChange={(e) => setCategory(e.target.value as '' | Category | 'RULES')} className="input w-auto flex-1 sm:flex-none">
          <option value="">Semua jenis</option>
          <option value="RULES">Peraturan perusahaan</option>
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
          total={['surat', docs ? inOutlet.length + rulesIn.filter((r) => r.published).length : '–']}
          figures={([['Peraturan perusahaan', rulesIn.filter((r) => r.published).length], ['Surat keputusan', count('SK')], ['Kontrak kerja', count('PKWT')], ['Surat edaran', count('EDARAN')], ['Belum selesai', pending]] as [string, number][]).map(([label, n]) => [label, docs ? n : '–'])}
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
        ) : shown.length + rulesShown.length === 0 ? (
          <p className="p-10 text-center text-slate-600">{docs.length + rules.length === 0 ? 'Belum ada surat yang diterbitkan.' : 'Tidak ada surat yang cocok.'}</p>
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
              {rulesShown.map((r) => {
                const label = canManage && rulesPending(r) ? 'Review & terbitkan' : 'Review & cetak';
                const date = r.published ? longDate(r.published.effectiveDate) : '–';
                const tag = (
                  <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${rulesPending(r) ? 'bg-yellow-300 text-ink' : 'bg-emerald-100 text-emerald-900'}`}>
                    {!r.published ? 'Belum terbit' : r.changed ? 'Aturan berubah, terbitkan ulang' : 'Terbit ke kru'}
                  </span>
                );
                const action = (
                  <button type="button" title={label} aria-label={`${label}: Peraturan perusahaan ${r.outletName}`} onClick={() => setRulesOf(r.outletId)} className={ICON}>
                    {canManage && rulesPending(r) ? <Send className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                  </button>
                );
                return (
                  <tr key={r.outletId} className="align-top hover:bg-slate-50">
                    <td className="py-3 pl-4 pr-4 sm:pl-8 md:pr-2">
                      <button type="button" onClick={() => setRulesOf(r.outletId)} className="text-left font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900">
                        Peraturan Perusahaan
                      </button>
                      <div className="mt-2 space-y-1.5 md:hidden">
                        <div>{r.outletName}</div>
                        {r.published && <div className="text-slate-700">{date}</div>}
                        <div>{tag}</div>
                        <div className="-ml-3 flex">{action}</div>
                      </div>
                    </td>
                    <td className={`${CELL} whitespace-nowrap`}>
                      <span className="rounded bg-orange-100 px-1.5 py-0.5 text-xs font-medium text-orange-900">Peraturan perusahaan</span>
                    </td>
                    <td className={CELL}>{r.outletName}</td>
                    <td className={`${CELL} whitespace-nowrap`}>{date}</td>
                    <td className={CELL}>{tag}</td>
                    <td className="hidden whitespace-nowrap py-1.5 pl-2 pr-6 text-right md:table-cell">{action}</td>
                  </tr>
                );
              })}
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

      {rulesOf && <CompanyRulesDialog outletId={rulesOf} onClose={() => setRulesOf(null)} onPublished={load} />}
      {viewing && <DocViewer doc={viewing} onClose={() => setViewing(null)} />}
      {approving && (
        <ContractDialog
          doc={approving}
          onClose={() => setApproving(null)}
          onChanged={(d, message) => {
            setApproving(d);
            setNotice(message);
            load();
          }}
          onEdit={() => {
            setEditing(approving);
            setApproving(null);
          }}
        />
      )}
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

export function IssueForm({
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
  const outletOf = isContract ? outlets.find((o) => o.id === employee?.outletId) : undefined;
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
  const joinDate = employee?.joinDate.slice(0, 10) ?? '';
  // Masa percobaan dihitung dari tanggal masuk: yang sudah lewat saat kontrak berlaku tidak bisa dipilih
  const trialLeft = (months: number) => !!employee && employee.status !== 'PERMANENT' && !!form.effectiveDate && periodEnd(joinDate, months) >= form.effectiveDate;
  const probation = trialLeft(Number(form.probationMonths)) ? Number(form.probationMonths) : 0;
  const input: ContractInput | null =
    isContract && employee && outletOf && pay?.outletId === outletOf.id && form.effectiveDate && (permanent || form.expiredDate)
      ? {
          permanent,
          joinDate,
          position: employee.position.title,
          outlet: outletOf.name,
          outletAddress: outletOf.address,
          start: form.effectiveDate,
          end: form.expiredDate,
          reason: form.subject.trim() || '…',
          probationMonths: probation,
          salary: Number(form.salaryAmount),
          office,
          paydayDay: outletOf.paydayDay,
          pay: pay.settings,
        }
      : null;
  const generated = input ? contractBody(input) : '';
  const body = isContract && !customBody ? generated : form.contentBody;
  const editBody = (contentBody: string) => {
    setCustomBody(true);
    setForm((f) => ({ ...f, contentBody }));
  };
  const addClause = (text: string) => editBody(body ? `${body}\n\n${text}` : text);
  const preview: LegalDoc | null =
    isContract && employee
      ? {
          ...(editing ?? { id: '', docNumber: 'nomor dibuat saat terbit', createdAt: todayYmd(), status: 'ISSUED', cancelReason: null, appliedAt: null, editedAt: null, sentAt: null, signedAt: null }),
          approval: null,
          crewSignedAt: null,
          docType: form.docType,
          category: 'PKWT',
          employeeId: employee.id,
          employeeName: employee.fullName,
          employeeNik: employee.nik,
          positionTitle: employee.position.title,
          outletId: employee.outletId,
          outletName: employee.outlet.name,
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
          probationMonths: probation,
          party: {
            birthPlace: employee.birthPlace,
            birthDate: employee.birthDate?.slice(0, 10) ?? '',
            gender: employee.gender ?? '',
            address: employee.address ?? '',
            outletAddress: outletOf?.address ?? '',
            outletCity: outletOf?.city ?? null,
            joinDate,
          },
        }
      : null;

  // Penanda tangan kontrak: Manager, kecuali pada kontrak Manager itu sendiri
  const signatoryFor = (name: string | undefined) => (name?.trim().toLowerCase() === CONTRACT_SIGNATORY.name.toLowerCase() ? { name: '', role: '' } : CONTRACT_SIGNATORY);

  function pickEmployee(id: string) {
    const sig = signatoryFor(employees.find((x) => x.id === id)?.fullName);
    setForm((f) => ({ ...f, employeeId: id, probationMonths: '3', ...(isContract && { signatoryName: sig.name, signatoryRole: sig.role }) }));
  }

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [key]: e.target.value });

  function changeType(docType: DocType) {
    const next = TYPE_BY[docType];
    const wasContract = isContract;
    const sig = next.category === 'PKWT' ? signatoryFor(employee?.fullName) : readSignatory();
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
        ...(permanent && { probationMonths: probation }),
        ...(input && { articleSummaries: articleSummaries(body, input) }),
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
            ? editing.sentAt
              ? 'Kontrak ini sudah dikirim ke kru. Bagian yang Anda ubah perlu dibaca dan disetujui lagi oleh kru, lalu ditandatangani ulang di HP.'
              : 'Nomor, jenis surat, dan karyawannya tetap. Kalau surat sudah dicetak, cetak ulang setelah disimpan.'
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
              {employee && <span className="text-xs text-slate-500">Sekarang: {employee.position.title} di {employee.outlet.name}, NIK {employee.nik}, masuk {longDate(employee.joinDate)}</span>}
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
            <select value={probation} onChange={set('probationMonths')} className="input">
              <option value="0">Tanpa masa percobaan</option>
              {[1, 2, 3].filter(trialLeft).map((n) => (
                <option key={n} value={n}>{n} bulan sejak masuk, sampai {longDate(periodEnd(joinDate, n))}</option>
              ))}
            </select>
            {employee && !trialLeft(3) && (
              <span className="text-xs text-slate-600">
                {employee.status === 'PERMANENT' ? 'Sudah berstatus Tetap, jadi tanpa masa percobaan.' : `Masuk ${longDate(joinDate)}: masa percobaan 3 bulan sudah lewat.`}
              </span>
            )}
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
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {editing ? 'Simpan perubahan' : isContract ? 'Simpan kontrak' : 'Terbitkan surat'}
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

function DocViewer({ doc, onClose }: { doc: LegalDoc; onClose: () => void }) {
  const html = useMemo(() => docHtml(doc, typeof window === 'undefined' ? '' : window.location.origin), [doc]);
  // Kontrak baru dicetak setelah kru menyetujui semua pasal dan menandatangani di HP
  const waiting = isContractType(doc.docType) && !doc.crewSignedAt && !doc.appliedAt;
  return (
    <Dialog wide title={`${TYPE_BY[doc.docType]?.label ?? 'Surat'} · ${doc.docNumber}`} onClose={onClose}>
      <div className="space-y-3">
        {doc.appliedAt && (
          <p className="text-sm text-emerald-800">Sudah diterapkan ke data karyawan pada {longDate(doc.appliedAt.slice(0, 10))}.</p>
        )}
        <iframe title="Pratinjau surat" srcDoc={html} className="h-[60vh] w-full rounded-md border border-slate-200 bg-white" />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" onClick={onClose} className="btn btn-ghost">Tutup</button>
          {waiting && <p className="mr-auto self-center text-sm text-slate-700">Bisa dicetak setelah kru menyetujui semua pasal di HP.</p>}
          <button type="button" disabled={waiting} onClick={() => printDoc(doc)} className="btn btn-primary">
            <Printer className="h-4 w-4" aria-hidden /> Cetak
          </button>
        </div>
      </div>
    </Dialog>
  );
}
