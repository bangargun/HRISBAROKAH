'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Check, Copy, Link2, Loader2, RefreshCw, X } from 'lucide-react';
import { apiBlob, apiFetch } from '@/lib/api';
import Dialog from '@/components/Dialog';
import { STATUSES, type OutletOption, type PositionOption } from '@/components/EmployeeDialog';

type Status = 'PENDING' | 'ACCEPTED' | 'REJECTED';

export interface RegistrationRow {
  id: string;
  status: Status;
  nik: string;
  fullName: string;
  phone: string;
  createdAt: string;
  reviewedAt: string | null;
  note: string | null;
  registered: boolean;
  outlet: { name: string };
  position: { title: string };
  reviewedBy: { username: string } | null;
}

interface Detail {
  id: string;
  status: Status;
  nik: string;
  fullName: string;
  birthPlace: string;
  birthDate: string;
  gender: string;
  religion: string;
  maritalStatus: string;
  dependents: number;
  phone: string;
  email: string | null;
  address: string;
  domicileAddress: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  joinDate: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  createdAt: string;
  outlet: { id: string; name: string };
  position: { id: string; title: string };
  current: {
    id: string;
    fullName: string;
    username: string;
    role: string;
    isActive: boolean;
    outlet: { id: string; name: string };
    position: { id: string; title: string };
    status: string;
    joinDate: string;
  } | null;
  changes: { key: string; label: string; from: string | null; to: string | null }[];
}

export interface AcceptResult {
  created: boolean;
  employeeId: string;
  fullName: string;
  username: string | null;
  generatedPassword: string | null;
  emailSkipped: boolean;
}

const STATUS_LABEL: Record<Status, string> = { PENDING: 'Menunggu', ACCEPTED: 'Diterima', REJECTED: 'Ditolak' };
const STATUS_CLASS: Record<Status, string> = { PENDING: 'badge badge-warning', ACCEPTED: 'badge badge-success', REJECTED: 'badge badge-neutral' };
const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dateOnly = (ymd: string) =>
  new Date(`${ymd}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const BANK_KEYS = ['bankName', 'bankAccountNumber', 'bankAccountHolder'];

/** Link formulir: satu untuk semua kru; diganti bila tersebar ke orang yang tidak semestinya. */
function LinkCard({ showToast }: { showToast: (msg: string) => void }) {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiFetch<{ code: string }>('/registrations/link')
      .then((r) => setCode(r.code))
      .catch((e) => setError((e as Error).message));
  }, []);
  const url = code ? `${window.location.origin}/daftar?k=${code}` : '';

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      showToast('Link formulir disalin');
    } catch {
      showToast('Salin gagal; pilih teks link lalu salin manual');
    }
  }

  async function rotate() {
    setBusy(true);
    try {
      setCode((await apiFetch<{ code: string }>('/registrations/link/rotate', { method: 'POST' })).code);
      setConfirming(false);
      showToast('Link baru dibuat; link lama tidak berlaku lagi');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card space-y-3 p-4">
      <div className="flex items-start gap-3">
        <Link2 className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-hidden />
        <div className="space-y-1">
          <h3 className="font-semibold text-slate-900">Link formulir data karyawan</h3>
          <p className="text-sm text-slate-600">
            Bagikan ke kru (misalnya di grup WhatsApp). Kru mengisi data diri, kontak darurat, data kerja, rekening dan foto wajah
            dari HP tanpa login. Isian masuk ke Daftar Karyawan dan baru tersimpan setelah Anda terima.
          </p>
        </div>
      </div>
      {error && <p role="alert" className="alert-error">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <input readOnly value={url || 'Memuat…'} aria-label="Link formulir" onFocus={(e) => e.target.select()} className="input min-w-0 flex-1 font-mono text-xs" />
        <button type="button" disabled={!code} onClick={copy} className="btn btn-primary">
          <Copy className="h-4 w-4" aria-hidden /> Salin link
        </button>
        <button type="button" disabled={!code} onClick={() => setConfirming(true)} className="btn btn-secondary">
          <RefreshCw className="h-4 w-4" aria-hidden /> Ganti link
        </button>
      </div>
      {confirming && (
        <Dialog title="Ganti link formulir?" onClose={() => !busy && setConfirming(false)}>
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              Link lama langsung tidak bisa dipakai, termasuk oleh kru yang belum selesai mengisi. Bagikan link baru ke grup setelah ini.
              Isian yang sudah masuk tidak terpengaruh.
            </p>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="btn btn-ghost">Batal</button>
              <button type="button" disabled={busy} onClick={rotate} className="btn btn-danger">
                {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Ganti link
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** Formulir data karyawan dari link publik yang menunggu pemeriksaan HR. */
export default function RegistrationsModule({ showToast, onChanged }: { showToast: (msg: string) => void; onChanged: () => void }) {
  const [view, setView] = useState<'PENDING' | 'DONE'>('PENDING');
  const [rows, setRows] = useState<RegistrationRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [result, setResult] = useState<AcceptResult | null>(null);

  const load = useCallback(() => {
    setRows(null);
    setError(null);
    apiFetch<RegistrationRow[]>(`/registrations${view === 'PENDING' ? '?status=PENDING' : ''}`)
      .then(setRows)
      .catch((e) => setError((e as Error).message));
  }, [view]);
  useEffect(load, [load]);

  const afterDecision = () => {
    setOpenId(null);
    onChanged();
    load();
  };

  return (
    <div className="space-y-4">
      <LinkCard showToast={showToast} />

      <div className="flex justify-end">
        <div role="tablist" aria-label="Tampilan" className="inline-flex rounded-md border border-slate-200 p-0.5">
          {(['PENDING', 'DONE'] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={`rounded px-3 py-1.5 text-sm ${view === v ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
            >
              {v === 'PENDING' ? 'Menunggu' : 'Riwayat'}
            </button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="alert-error">{error}</p>}

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="table-head">
            <tr>
              <th scope="col" className="px-4 py-3">Nama</th>
              <th scope="col" className="px-4 py-3">Cabang · jabatan (isian)</th>
              <th scope="col" className="px-4 py-3">Dikirim</th>
              <th scope="col" className="px-4 py-3 text-right">{view === 'PENDING' ? 'Tindakan' : 'Status'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows === null ? (
              <tr><td colSpan={4} className="px-4 py-6 text-slate-500">Memuat…</td></tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="empty-state">
                  {view === 'PENDING' ? 'Tidak ada formulir yang menunggu.' : 'Belum ada formulir yang diproses.'}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-900">{r.fullName}</span>
                      <span className={r.registered ? 'badge badge-info' : 'badge badge-neutral'}>{r.registered ? 'Sudah terdaftar' : 'Baru'}</span>
                    </div>
                    <div className="font-mono text-xs text-slate-500">NIK {r.nik}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{r.outlet.name} · {r.position.title}</td>
                  <td className="px-4 py-3 text-slate-600">{dateTime(r.createdAt)}</td>
                  <td className="px-4 py-3 text-right">
                    {r.status === 'PENDING' ? (
                      <button type="button" onClick={() => setOpenId(r.id)} className="btn btn-sm btn-primary">Periksa</button>
                    ) : (
                      <div className="space-y-1">
                        <span className={STATUS_CLASS[r.status]}>{STATUS_LABEL[r.status]}</span>
                        <div className="text-xs text-slate-500">
                          {r.reviewedBy?.username ?? '–'}{r.reviewedAt ? ` · ${dateTime(r.reviewedAt)}` : ''}
                        </div>
                        {r.note && <div className="text-xs text-slate-600">{r.note}</div>}
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {openId && (
        <ReviewDialog
          id={openId}
          onClose={() => setOpenId(null)}
          onAccepted={(res) => {
            showToast(res.created ? `${res.fullName} ditambahkan sebagai karyawan` : `Data ${res.fullName} diperbarui`);
            if (res.created || res.emailSkipped) setResult(res);
            afterDecision();
          }}
          onRejected={(name) => {
            showToast(`Formulir ${name} ditolak`);
            afterDecision();
          }}
        />
      )}
      {result && <AcceptedDialog result={result} onClose={() => setResult(null)} showToast={showToast} />}
    </div>
  );
}

function Item({ label, value, wide }: { label: string; value: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="text-sm text-slate-900">{value || '–'}</dd>
    </div>
  );
}

export function ReviewDialog({
  id,
  onClose,
  onAccepted,
  onRejected,
}: {
  id: string;
  onClose: () => void;
  onAccepted: (r: AcceptResult) => void;
  onRejected: (name: string) => void;
}) {
  const [d, setD] = useState<Detail | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [positions, setPositions] = useState<PositionOption[]>([]);
  const [placement, setPlacement] = useState({ outletId: '', positionId: '', status: 'PROBATION', joinDate: '' });
  const [base, setBase] = useState(placement);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    let url: string | null = null;
    Promise.all([
      apiFetch<Detail>(`/registrations/${id}`),
      apiFetch<OutletOption[]>('/outlets'),
      apiFetch<PositionOption[]>('/employees/positions'),
    ])
      .then(([detail, o, p]) => {
        setD(detail);
        setOutlets(o);
        setPositions(p);
        const c = detail.current;
        // Karyawan terdaftar: mulai dari penempatan sekarang; formulir tidak memindahkan cabang/jabatan
        const start = c
          ? { outletId: c.outlet.id, positionId: c.position.id, status: c.status, joinDate: c.joinDate }
          : { outletId: detail.outlet.id, positionId: detail.position.id, status: 'PROBATION', joinDate: detail.joinDate };
        setPlacement(start);
        setBase(c ? start : { ...start, status: '' });
      })
      .catch((e) => setError((e as Error).message));
    apiBlob(`/registrations/${id}/selfie`)
      .then((blob) => {
        url = URL.createObjectURL(blob);
        setPhoto(url);
      })
      .catch(() => setPhoto(null));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);

  const set = (key: keyof typeof placement) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setPlacement((p) => ({ ...p, [key]: e.target.value }));

  async function accept() {
    setBusy(true);
    setError(null);
    // Hanya yang diubah HR (atau, untuk karyawan baru, status kerja) yang dikirim
    const body = Object.fromEntries(Object.entries(placement).filter(([k, v]) => v && v !== base[k as keyof typeof base]));
    try {
      onAccepted(await apiFetch<AcceptResult>(`/registrations/${id}/accept`, { method: 'POST', body: JSON.stringify(body) }));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function reject(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/registrations/${id}/reject`, { method: 'POST', body: JSON.stringify({ note }) });
      onRejected(d?.fullName ?? '');
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const bankChanged = d?.changes.some((c) => BANK_KEYS.includes(c.key));
  const holderDiffers = d && d.bankAccountHolder.trim().toLowerCase() !== d.fullName.trim().toLowerCase();
  const heading = 'text-xs font-semibold uppercase tracking-wide text-slate-500';

  return (
    <Dialog title={d ? `Formulir ${d.fullName}` : 'Formulir data karyawan'} onClose={() => !busy && onClose()} wide>
      {!d ? (
        error ? <p role="alert" className="alert-error">{error}</p> : <Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-400" aria-label="Memuat" />
      ) : (
        <div className="space-y-5 text-sm">
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="shrink-0">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt={`Foto wajah ${d.fullName}`} className="h-56 w-44 rounded-md border border-slate-200 object-cover" />
              ) : (
                <div className="flex h-56 w-44 items-center justify-center rounded-md border border-dashed border-slate-300 text-xs text-slate-500">Foto tidak tersedia</div>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              {d.current ? (
                <p className="alert-warning">
                  NIK ini sudah terdaftar atas nama <b>{d.current.fullName}</b> ({d.current.username}, {d.current.outlet.name}).
                  Menerima formulir ini memperbarui data karyawan tersebut.
                </p>
              ) : (
                <p className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sky-900">
                  Karyawan baru. Menerima formulir ini membuat data karyawan dan akun aplikasi kru (username = NIK).
                </p>
              )}
              <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                <Item label="NIK" value={<span className="font-mono">{d.nik}</span>} />
                <Item label="Dikirim" value={dateTime(d.createdAt)} />
                <Item label="Tempat, tanggal lahir" value={`${d.birthPlace}, ${dateOnly(d.birthDate)}`} />
                <Item label="Jenis kelamin" value={d.gender} />
                <Item label="Agama" value={d.religion} />
                <Item label="Status pernikahan" value={`${d.maritalStatus} · ${d.dependents} tanggungan`} />
                <Item label="No HP" value={d.phone} />
                <Item label="Email" value={d.email} />
              </dl>
            </div>
          </div>

          <dl className="grid gap-x-4 gap-y-2 border-t border-slate-100 pt-4 sm:grid-cols-2">
            <Item label="Alamat KTP" value={d.address} wide />
            <Item label="Alamat domisili" value={d.domicileAddress === d.address ? 'Sama dengan KTP' : d.domicileAddress} wide />
            <Item label="Kontak darurat" value={`${d.emergencyName} (${d.emergencyRelation})`} />
            <Item label="No HP kontak darurat" value={d.emergencyPhone} />
            <Item
              label="Rekening gaji"
              value={<span>{d.bankName} <span className="font-mono">{d.bankAccountNumber}</span> a.n. {d.bankAccountHolder}</span>}
              wide
            />
          </dl>
          {holderDiffers && <p className="text-xs font-medium text-amber-700">Nama pemilik rekening berbeda dari nama karyawan.</p>}

          {d.current && (
            <div className="space-y-2 border-t border-slate-100 pt-4">
              <p className={heading}>Yang berubah dari data sekarang</p>
              {d.changes.length === 0 ? (
                <p className="text-slate-600">Tidak ada perbedaan dengan data karyawan sekarang (selain foto).</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
                  {d.changes.map((c) => (
                    <li key={c.key} className="grid grid-cols-[9rem_1fr] gap-2 px-3 py-2 sm:grid-cols-[11rem_1fr]">
                      <span className="text-slate-500">{c.label}</span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-slate-500 line-through">{c.from ?? 'kosong'}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-label="menjadi" />
                        <span className="font-medium text-slate-900">{c.to}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {bankChanged && (
                <p className="alert-warning">Rekening gaji berubah. Pastikan rekening baru memang milik karyawan ini sebelum menerima.</p>
              )}
              {(d.outlet.id !== d.current.outlet.id || d.position.id !== d.current.position.id) && (
                <p className="text-xs text-slate-600">
                  Di formulir, kru memilih {d.position.title} di {d.outlet.name}; sekarang {d.current.position.title} di{' '}
                  {d.current.outlet.name}. Cabang dan jabatan tidak ikut berubah kecuali Anda ganti di bawah.
                </p>
              )}
            </div>
          )}

          <div className="space-y-3 border-t border-slate-100 pt-4">
            <p className={heading}>Penempatan</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Cabang</span>
                <select value={placement.outletId} onChange={set('outletId')} className="input">
                  {outlets.some((o) => o.id === placement.outletId) ? null : <option value={placement.outletId}>{d.current?.outlet.name ?? d.outlet.name}</option>}
                  {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Jabatan</span>
                <select value={placement.positionId} onChange={set('positionId')} className="input">
                  {positions.map((p) => <option key={p.id} value={p.id}>{p.title} · {p.department.name}</option>)}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Status kerja</span>
                <select value={placement.status} onChange={set('status')} className="input">
                  {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Tanggal masuk</span>
                <input type="date" value={placement.joinDate} onChange={set('joinDate')} className="input" />
              </label>
            </div>
          </div>

          {rejecting ? (
            <form onSubmit={reject} className="space-y-3 border-t border-slate-100 pt-4">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Alasan penolakan (untuk catatan HR)</span>
                <textarea
                  required
                  minLength={5}
                  maxLength={300}
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Misalnya: bukan karyawan Barokah Grup, atau foto wajah tidak jelas"
                  className="input"
                />
              </label>
              {error && <p role="alert" className="alert-error">{error}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" disabled={busy} onClick={() => setRejecting(false)} className="btn btn-ghost">Batal</button>
                <button type="submit" disabled={busy} className="btn btn-danger">
                  {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Tolak formulir
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3 border-t border-slate-100 pt-4">
              {error && <p role="alert" className="alert-error">{error}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" disabled={busy} onClick={() => setRejecting(true)} className="btn btn-ghost">
                  <X className="h-4 w-4" aria-hidden /> Tolak
                </button>
                <button type="button" disabled={busy} onClick={accept} className="btn btn-primary">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
                  {d.current ? 'Terima dan perbarui data' : 'Terima sebagai karyawan'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

export function AcceptedDialog({ result, onClose, showToast }: { result: AcceptResult; onClose: () => void; showToast: (msg: string) => void }) {
  const text = result.username ? `Username: ${result.username}\nPassword: ${result.generatedPassword}` : '';
  return (
    <Dialog title={result.created ? `Akun ${result.fullName}` : `Data ${result.fullName} diperbarui`} onClose={onClose}>
      <div className="space-y-4 text-sm">
        {result.created && (
          <>
            <p className="text-slate-700">
              Berikan akun ini ke {result.fullName} untuk masuk aplikasi kru. Password hanya tampil sekali; kru bisa menggantinya setelah masuk.
            </p>
            <dl className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3 font-mono">
              <div><dt className="inline text-slate-500">Username: </dt><dd className="inline text-slate-900">{result.username}</dd></div>
              <div><dt className="inline text-slate-500">Password: </dt><dd className="inline text-slate-900">{result.generatedPassword}</dd></div>
            </dl>
          </>
        )}
        {result.emailSkipped && <p className="alert-warning">Email di formulir sudah dipakai akun lain, jadi tidak disimpan.</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          {result.created && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => navigator.clipboard.writeText(text).then(() => showToast('Akun disalin'), () => showToast('Salin gagal'))}
            >
              <Copy className="h-4 w-4" aria-hidden /> Salin akun
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={onClose}>Selesai</button>
        </div>
      </div>
    </Dialog>
  );
}
