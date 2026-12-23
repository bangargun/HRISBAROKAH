'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Dialog from '@/components/Dialog';
import LeaveDialog from '@/components/LeaveDialog';
import { CheckCircle2, Loader2, Paperclip, Plus, RefreshCw, Wallet, XCircle } from 'lucide-react';
import { getSessionUser } from '@/lib/auth';
import {
  AdminRequest,
  AdminRequestsStore,
  REQUEST_STATUS_LABEL,
  REQUEST_TYPE_LABEL,
  RequestStatus,
  RequestType,
  LEAVE_TYPES,
  actionFor,
  canManageLeave,
  isPending,
} from '@/lib/requests';

interface Props {
  store: AdminRequestsStore;
  title: string;
  description: string;
  /** Jenis pengajuan yang ditampilkan; kosong berarti semua jenis. */
  types?: RequestType[];
  /** Hanya tampilkan status ini (misalnya arsip yang sudah disetujui). */
  statuses?: RequestStatus[];
  initialFilter?: Filter;
  /** Pengajuan yang dibuka dari kotak masuk: digulir ke tengah dan disorot. */
  focusId?: string | null;
}

type Filter = 'mine' | 'pending' | 'done' | 'all';

const STATUS_STYLE: Record<RequestStatus, string> = {
  PENDING_STORE_MANAGER: 'bg-amber-50 text-amber-800 border-amber-200',
  PENDING_HR: 'bg-sky-50 text-sky-800 border-sky-200',
  APPROVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  DISBURSED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  REJECTED: 'bg-rose-50 text-rose-800 border-rose-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-200',
};

const dateFmt = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });

function formatDate(value: string | null) {
  return value ? dateFmt.format(new Date(value)) : '-';
}

function periodText(req: AdminRequest) {
  if (!req.startDate) return '-';
  const start = formatDate(req.startDate);
  const end = req.endDate && req.endDate !== req.startDate ? ` – ${formatDate(req.endDate)}` : '';
  return `${start}${end}${req.totalDays ? ` (${req.totalDays} hari)` : ''}`;
}

export default function RequestsApprovalModule({ store, title, description, types, statuses, initialFilter, focusId }: Props) {
  const role = getSessionUser()?.role;
  const [filter, setFilter] = useState<Filter>(initialFilter ?? (statuses ? 'all' : 'mine'));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [rejecting, setRejecting] = useState<AdminRequest | null>(null);
  const [cancelling, setCancelling] = useState<AdminRequest | null>(null);
  const [adding, setAdding] = useState(false);
  // Halaman Kasbon memakai daftar yang sama tanpa urusan libur
  const canAdd = !types && canManageLeave(role);
  const [typeFilter, setTypeFilter] = useState<RequestType | 'ALL'>('ALL');

  const ofTypes = useMemo(
    () =>
      store.requests.filter(
        (r) => (!types || types.includes(r.type)) && (!statuses || statuses.includes(r.status)),
      ),
    [store.requests, types, statuses],
  );
  // Pilihan jenis hanya dari jenis yang memang ada di daftar
  const typeOptions = Array.from(new Set(ofTypes.map((r) => r.type)));
  const scoped = typeFilter === 'ALL' ? ofTypes : ofTypes.filter((r) => r.type === typeFilter);

  const mine = scoped.filter((r) => actionFor(r, role));
  const counts = {
    mine: mine.length,
    pending: scoped.filter((r) => isPending(r.status)).length,
    done: scoped.filter((r) => !isPending(r.status)).length,
    all: scoped.length,
  };

  const visible =
    filter === 'mine'
      ? mine
      : filter === 'pending'
        ? scoped.filter((r) => isPending(r.status))
        : filter === 'done'
          ? scoped.filter((r) => !isPending(r.status))
          : scoped;

  useEffect(() => {
    if (focusId) document.getElementById(`request-${focusId}`)?.scrollIntoView({ block: 'center' });
  }, [focusId]);

  async function run(req: AdminRequest, task: () => Promise<void>, success: string) {
    setBusyId(req.id);
    setNotice(null);
    try {
      await task();
      setNotice({ kind: 'ok', text: success });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  function approve(req: AdminRequest) {
    const action = actionFor(req, role);
    if (action === 'sm-review' || action === 'hr-review') {
      const next = action === 'sm-review' ? 'diteruskan ke HR' : 'disetujui';
      run(req, () => store.review(req.id, action, 'APPROVE'), `Pengajuan ${req.employee.fullName} ${next}.`);
    } else if (action === 'disburse') {
      run(req, () => store.disburse(req.id), `Kasbon ${req.employee.fullName} ditandai sudah dicairkan.`);
    }
  }

  function reject(req: AdminRequest, notes: string) {
    const action = actionFor(req, role);
    if (action !== 'sm-review' && action !== 'hr-review') return;
    setRejecting(null);
    run(req, () => store.review(req.id, action, 'REJECT', notes), `Pengajuan ${req.employee.fullName} ditolak.`);
  }

  const filters: { id: Filter; label: string }[] = statuses
    ? [{ id: 'all', label: 'Semua' }]
    : [
        { id: 'mine', label: 'Perlu tindakan Anda' },
        { id: 'pending', label: 'Sedang diproses' },
        { id: 'done', label: 'Selesai' },
        { id: 'all', label: 'Semua' },
      ];

  return (
    <section className="card text-sm">
      <header className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <p className="mt-0.5 max-w-2xl text-xs text-slate-500">{description}</p>
        </div>
        <div className="flex flex-wrap gap-2 self-start">
          <button type="button" onClick={() => store.reload()} disabled={store.loading} className="btn btn-secondary">
            <RefreshCw className={`h-4 w-4 ${store.loading ? 'animate-spin' : ''}`} aria-hidden />
            Muat ulang
          </button>
          {canAdd && (
            <button type="button" onClick={() => setAdding(true)} className="btn btn-primary">
              <Plus className="h-4 w-4" aria-hidden /> Tambah libur
            </button>
          )}
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 px-4 pt-4">
        {typeOptions.length > 1 && (
          <>
            <label className="sr-only" htmlFor="request-type-filter">Jenis pengajuan</label>
            <select
              id="request-type-filter"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as RequestType | 'ALL')}
              className="input w-auto"
            >
              <option value="ALL">Semua jenis</option>
              {typeOptions.map((t) => (
                <option key={t} value={t}>{REQUEST_TYPE_LABEL[t]}</option>
              ))}
            </select>
          </>
        )}
        <div className="segmented flex-wrap" role="group" aria-label="Saring pengajuan">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className="segmented-item"
            >
              {f.label} <span className="tabular-nums opacity-80">({counts[f.id]})</span>
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <p
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`mx-4 mt-4 rounded-md border px-3 py-2 ${
            notice.kind === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {notice.text}
        </p>
      )}

      <div className="p-4">
        {store.error && store.requests.length === 0 ? (
          <div role="alert" className="rounded-md border border-rose-200 bg-rose-50 p-6 text-center text-rose-800">
            <p className="font-medium">{store.error}</p>
            <button type="button" onClick={() => store.reload()} className="btn btn-secondary mt-3">
              Coba lagi
            </button>
          </div>
        ) : store.loading && store.requests.length === 0 ? (
          <div className="flex items-center justify-center gap-2 p-10 text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat pengajuan…
          </div>
        ) : visible.length === 0 ? (
          <div className="empty-state">
            <p className="font-medium text-slate-800">
              {filter === 'mine' ? 'Tidak ada pengajuan yang menunggu tindakan Anda.' : 'Belum ada pengajuan.'}
            </p>
            <p className="mt-1">Pengajuan yang dikirim kru dari aplikasi HP akan muncul di sini.</p>
          </div>
        ) : (
          <div className="-mx-4 overflow-x-auto border-t border-slate-200">
            <table className="w-full text-left">
              <thead>
                <tr className="table-head">
                  <th scope="col" className="px-4 py-3">Karyawan</th>
                  <th scope="col" className="px-3 py-3">Jenis</th>
                  <th scope="col" className="px-3 py-3">Periode / Nominal</th>
                  <th scope="col" className="px-3 py-3">Alasan</th>
                  <th scope="col" className="px-3 py-3">Status</th>
                  <th scope="col" className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((req) => (
                  <RequestRow
                    key={req.id}
                    req={req}
                    focused={req.id === focusId}
                    action={actionFor(req, role)}
                    busy={busyId === req.id}
                    disabled={busyId !== null}
                    onApprove={() => approve(req)}
                    onReject={() => setRejecting(req)}
                    onCancel={canManageLeave(role) && req.status === 'APPROVED' && LEAVE_TYPES.includes(req.type) ? () => setCancelling(req) : undefined}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {adding && (
        <LeaveDialog
          onClose={() => setAdding(false)}
          onSaved={(text) => {
            setAdding(false);
            setNotice({ kind: 'ok', text });
            store.reload();
          }}
        />
      )}
      {cancelling && (
        <Dialog title={`Batalkan ${REQUEST_TYPE_LABEL[cancelling.type].toLowerCase()} ${cancelling.employee.fullName}?`} onClose={() => setCancelling(null)}>
          <p className="text-slate-700">
            {periodText(cancelling)}. Hari yang tidak ada absennya akan dihitung tidak masuk{cancelling.type === 'CUTI_TAHUNAN' ? ', dan kuota cuti dikembalikan' : ''}. Karyawan diberi tahu.
          </p>
          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
            <button type="button" onClick={() => setCancelling(null)} className="btn btn-ghost px-4">Tidak jadi</button>
            <button
              type="button"
              onClick={() => {
                setCancelling(null);
                run(cancelling, () => store.cancelLeave(cancelling.id), `Libur ${cancelling.employee.fullName} dibatalkan.`);
              }}
              className="btn btn-danger px-4"
            >
              Batalkan libur
            </button>
          </div>
        </Dialog>
      )}
      {rejecting && (
        <RejectDialog req={rejecting} onCancel={() => setRejecting(null)} onConfirm={(notes) => reject(rejecting, notes)} />
      )}
    </section>
  );
}

function RequestRow({
  req,
  focused,
  action,
  busy,
  disabled,
  onApprove,
  onReject,
  onCancel,
}: {
  req: AdminRequest;
  focused: boolean;
  action: ReturnType<typeof actionFor>;
  busy: boolean;
  disabled: boolean;
  onApprove: () => void;
  onReject: () => void;
  /** Hanya untuk libur yang sudah disetujui */
  onCancel?: () => void;
}) {
  const notes = [req.managerNotes && `Kepala Cabang: ${req.managerNotes}`, req.hrNotes && `HR: ${req.hrNotes}`].filter(
    Boolean,
  );

  return (
    <tr id={`request-${req.id}`} className={`align-top ${focused ? 'bg-brand-100' : 'hover:bg-slate-50'}`}>
      <td className="px-4 py-3">
        <div className="font-medium text-slate-900">{req.employee.fullName}</div>
        <div className="text-xs text-slate-500">
          {req.employee.position.title} · {req.employee.outlet.name}
        </div>
        <div className="font-mono text-xs text-slate-500">NIK {req.employee.nik}</div>
      </td>
      <td className="px-3 py-3">
        <div className="text-slate-800">{REQUEST_TYPE_LABEL[req.type]}</div>
        <div className="text-xs text-slate-500">Diajukan {formatDate(req.createdAt)}</div>
        {req.type === 'CUTI_TAHUNAN' && (
          <div className="text-xs text-slate-500">Sisa cuti: {req.employee.leaveBalance} hari</div>
        )}
      </td>
      <td className="px-3 py-3 text-slate-700">
        {req.kasbonLoan ? (
          <>
            <div className="font-medium tabular-nums text-slate-900">{rupiah.format(Number(req.kasbonLoan.amount))}</div>
            {req.kasbonLoan.neededDate && (
              <div className="text-xs text-slate-500">Dibutuhkan {formatDate(req.kasbonLoan.neededDate.slice(0, 10) + 'T00:00:00')}</div>
            )}
            {req.kasbonLoan.tenorMonths > 1 ? (
              <div className="text-xs text-slate-500">
                {req.kasbonLoan.tenorMonths}× cicilan {rupiah.format(Number(req.kasbonLoan.monthlyDeduction))}
              </div>
            ) : (
              <div className="text-xs text-slate-500">Dipotong sekaligus di gaji berikutnya</div>
            )}
          </>
        ) : (
          periodText(req)
        )}
      </td>
      <td className="max-w-xs px-3 py-3 text-slate-700">
        {req.type === 'SAKIT' && req.sickType && (
          <p className="text-xs font-medium text-slate-600">
            {req.sickType === 'RAWAT_INAP' ? 'Rawat inap, surat RS (3 hari pertama dibayar)' : req.sickType === 'TANPA_SURAT' ? 'Sakit tanpa surat (tidak dibayar)' : 'Rawat jalan, surat dokter (tidak dibayar)'}
          </p>
        )}
        <p className="whitespace-pre-line">{req.reason}</p>
        {req.attachmentUrl && (
          <a href={req.attachmentUrl} target="_blank" rel="noreferrer" className="link mt-1 inline-flex items-center gap-1 text-xs">
            <Paperclip className="h-3.5 w-3.5" aria-hidden /> Lampiran
          </a>
        )}
      </td>
      <td className="px-3 py-3">
        <span className={`inline-block whitespace-nowrap rounded border px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[req.status]}`}>
          {REQUEST_STATUS_LABEL[req.status]}
        </span>
        {notes.map((n) => (
          <p key={n as string} className="mt-1 max-w-[14rem] text-xs text-slate-500">
            {n}
          </p>
        ))}
      </td>
      <td className="px-4 py-3">
        <div className="flex justify-end gap-1.5">
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin text-slate-500" aria-label="Memproses" />
          ) : action === 'disburse' ? (
            <button type="button" onClick={onApprove} disabled={disabled} className="btn btn-sm btn-dark">
              <Wallet className="h-4 w-4" aria-hidden /> Tandai dicairkan
            </button>
          ) : action ? (
            <>
              <button type="button" onClick={onApprove} disabled={disabled} className="btn btn-sm btn-dark">
                <CheckCircle2 className="h-4 w-4" aria-hidden />
                {action === 'sm-review' ? 'Setujui & teruskan' : 'Setujui'}
              </button>
              <button type="button" onClick={onReject} disabled={disabled} className="btn btn-sm btn-danger-outline">
                <XCircle className="h-4 w-4" aria-hidden /> Tolak
              </button>
            </>
          ) : onCancel ? (
            <button type="button" onClick={onCancel} disabled={disabled} className="btn btn-sm btn-danger-outline">Batalkan</button>
          ) : (
            <span className="text-xs text-slate-500">-</span>
          )}
        </div>
      </td>
    </tr>
  );
}

function RejectDialog({
  req,
  onCancel,
  onConfirm,
}: {
  req: AdminRequest;
  onCancel: () => void;
  onConfirm: (notes: string) => void;
}) {
  const [notes, setNotes] = useState('');
  const trimmed = notes.trim();

  return (
    <Dialog title={`Tolak ${REQUEST_TYPE_LABEL[req.type].toLowerCase()} ${req.employee.fullName}`} onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (trimmed) onConfirm(trimmed);
        }}
        className="space-y-3"
      >
        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Alasan penolakan (dilihat oleh karyawan)</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            required
            className="input"
          />
        </label>
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" onClick={onCancel} className="btn btn-ghost px-4">
            Batal
          </button>
          <button type="submit" disabled={!trimmed} className="btn btn-danger px-4">
            Tolak pengajuan
          </button>
        </div>
      </form>
    </Dialog>
  );
}
