'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Plus, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import { longDate } from '@/lib/contract';
import { BOND_STATE, openBond, rp, timeLeft, type TrainingBond } from '@/lib/trainingBond';
import Dialog from '@/components/Dialog';
import type { EmployeeRecord } from '@/components/EmployeeDialog';

type ExitType = 'RESIGN' | 'TERMINATION';
type Status = 'OPEN' | 'COMPLETED' | 'CANCELLED';
type Who = { username: string; profile: { fullName: string } | null } | null;

export interface ExitRow {
  id: string;
  type: ExitType;
  submittedDate: string;
  lastWorkingDate: string;
  notice: 'STANDARD' | 'SHORT' | 'WALKOUT' | null;
  reason: string;
  reasonNotes: string;
  rehire: 'RECOMMENDED' | 'CONDITIONAL' | 'NOT_RECOMMENDED';
  uniformReturned: boolean;
  lockerCleared: boolean;
  handoverNotes: string | null;
  interviewedAt: string | null;
  interviewNotes: string | null;
  ratingLeadership: number | null;
  ratingSchedule: number | null;
  ratingTeam: number | null;
  ratingTraining: number | null;
  improvementSuggestion: string | null;
  wouldRecommend: boolean | null;
  status: Status;
  kasbonRemaining: number;
  /** Ganti rugi training yang jatuh tempo karena mundur */
  trainingBond: TrainingBond | null;
  closedAt: string | null;
  employee: {
    id: string;
    fullName: string;
    nik: string;
    outlet: { name: string };
    position: { title: string };
  };
  createdBy: Who;
  closedBy: Who;
}

export const TYPE_LABEL: Record<ExitType, string> = { RESIGN: 'Mengundurkan diri', TERMINATION: 'PHK' };
const payRule = (type: ExitType, reason: string) =>
  type === 'RESIGN'
    ? 'Gaji periode terakhir tidak dibayar (sesuai kesepakatan kerja).'
    : reason === 'CRIME'
      ? 'Gaji periode terakhir tidak dibayar dan kerugian diganti lebih dahulu (sesuai kesepakatan kerja). Pilih hanya bila sudah terbukti, dan tulis buktinya di keterangan.'
      : 'Gaji periode terakhir dibayar prorata sampai hari terakhir kerja.';
const REASONS: Record<ExitType, [string, string][]> = {
  RESIGN: [
    ['CAREER_OPPORTUNITY', 'Pekerjaan / peluang karier baru'],
    ['FAMILY_DOMICILE', 'Keluarga / pindah domisili'],
    ['WORKLOAD_PHYSICAL', 'Beban kerja / jam kerja'],
    ['WORK_ENVIRONMENT', 'Masalah dengan rekan / atasan'],
    ['HEALTH', 'Kesehatan'],
    ['WALKOUT', 'Keluar mendadak / mangkir'],
    ['OTHER', 'Lainnya'],
  ],
  TERMINATION: [
    ['MISCONDUCT', 'Pelanggaran berat'],
    ['CRIME', 'Pencurian / tindak pidana (terbukti)'],
    ['PERFORMANCE', 'Kinerja tidak memenuhi'],
    ['CONTRACT_END', 'Kontrak tidak diperpanjang'],
    ['RESTRUCTURING', 'Efisiensi / restrukturisasi'],
    ['HEALTH', 'Kesehatan'],
    ['OTHER', 'Lainnya'],
  ],
};
export const REASON_LABEL = Object.fromEntries([...REASONS.RESIGN, ...REASONS.TERMINATION]);
const NOTICES: [string, string][] = [
  ['STANDARD', 'Pemberitahuan 30 hari (sesuai SOP)'],
  ['SHORT', 'Kurang dari 30 hari'],
  ['WALKOUT', 'Mendadak / tanpa pemberitahuan'],
];
const REHIRE: [string, string][] = [
  ['RECOMMENDED', 'Boleh direkrut kembali'],
  ['CONDITIONAL', 'Bersyarat'],
  ['NOT_RECOMMENDED', 'Tidak direkomendasikan'],
];
export const EXIT_STATUS: Record<Status, string> = { OPEN: 'Proses serah terima', COMPLETED: 'Selesai', CANCELLED: 'Dibatalkan' };

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const who = (u: Who) => u?.profile?.fullName ?? u?.username ?? '-';
function localYmd(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const field = 'input';

/** Kru masih terikat training eksternal: sampai kapan, sisa waktunya, dan ganti ruginya. */
function BondWarning({ bond, lastDay, children }: { bond: TrainingBond; lastDay: string; children?: React.ReactNode }) {
  return (
    <section aria-label="Masih terikat training" className="space-y-3 rounded-md border-2 border-rose-600 bg-rose-50 p-4">
      <div>
        <p className="text-base font-bold text-rose-800">Masih terikat training</p>
        <p className="text-slate-900">{bond.title}, surat nomor {bond.docNumber}</p>
      </div>
      <dl className="grid gap-3 sm:grid-cols-3">
        {[['Terikat sampai', longDate(bond.endDate)], ['Sisa waktu', timeLeft(lastDay, bond.endDate)], ['Ganti rugi', rp(bond.penalty)]].map(([k, v]) => (
          <div key={k}>
            <dt className="text-sm text-slate-700">{k}</dt>
            <dd className="font-bold tabular-nums text-slate-900">{v}</dd>
          </div>
        ))}
      </dl>
      {children}
      <button type="button" onClick={() => openBond(bond)} className="btn btn-secondary">Lihat surat</button>
    </section>
  );
}

/** Catat pengunduran diri atau PHK seorang karyawan. */
export function CreateExitDialog({ employee, isHr, onClose, onSaved }: { employee: EmployeeRecord; isHr: boolean; onClose: () => void; onSaved: (name: string) => void }) {
  const today = localYmd();
  const [form, setForm] = useState({
    employeeId: employee.id,
    type: 'RESIGN' as ExitType,
    submittedDate: today,
    lastWorkingDate: today,
    notice: 'STANDARD',
    reason: 'CAREER_OPPORTUNITY',
    reasonNotes: '',
    rehire: 'RECOMMENDED',
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [key]: e.target.value });
  // undefined: belum selesai diperiksa. Server tetap menolak bila pernyataannya belum dicentang.
  const [bond, setBond] = useState<TrainingBond | null | undefined>();
  const [told, setTold] = useState(false);
  useEffect(() => {
    if (form.type !== 'RESIGN' || !form.lastWorkingDate) return setBond(null);
    let stale = false;
    setBond(undefined);
    apiFetch<{ bond: TrainingBond | null }>(`/training/bonds/due?employeeId=${employee.id}&lastWorkingDate=${form.lastWorkingDate}`)
      .then((r) => !stale && setBond(r.bond))
      .catch((e) => {
        if (stale) return;
        setBond(null);
        setError(`Ikatan training gagal diperiksa: ${(e as Error).message}`);
      });
    return () => {
      stale = true;
    };
  }, [employee.id, form.type, form.lastWorkingDate]);
  useEffect(() => setTold(false), [bond?.id]);

  const setType = (type: ExitType) => setForm({ ...form, type, reason: REASONS[type][0][0] });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const { notice, ...rest } = form;
    try {
      await apiFetch('/employee-exits', {
        method: 'POST',
        body: JSON.stringify(form.type === 'RESIGN' ? { ...form, bondAcknowledged: told } : rest),
      });
      onSaved(employee.fullName);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <Dialog wide title={`Catat ${employee.fullName} keluar`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-1.5">
            <legend className="font-medium text-slate-700">Jenis</legend>
            <div className="flex flex-wrap gap-4">
              {(['RESIGN', 'TERMINATION'] as const).map((t) => (
                <label key={t} className={`flex items-center gap-2 ${t === 'TERMINATION' && !isHr ? 'text-slate-500' : ''}`}>
                  <input type="radio" name="type" checked={form.type === t} disabled={t === 'TERMINATION' && !isHr} onChange={() => setType(t)} />
                  {TYPE_LABEL[t]}
                </label>
              ))}
            </div>
            <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">{payRule(form.type, form.reason)}</p>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">{form.type === 'RESIGN' ? 'Tanggal pengajuan' : 'Tanggal keputusan'}</span>
              <input required type="date" max={today} value={form.submittedDate} onChange={set('submittedDate')} className={field} />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Hari terakhir kerja</span>
              <input required type="date" min={form.submittedDate} value={form.lastWorkingDate} onChange={set('lastWorkingDate')} className={field} />
            </label>
            {form.type === 'RESIGN' && (
              <label className="block space-y-1 sm:col-span-2">
                <span className="font-medium text-slate-700">Pemberitahuan</span>
                <select value={form.notice} onChange={set('notice')} className={field}>
                  {NOTICES.map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Alasan</span>
              <select value={form.reason} onChange={set('reason')} className={field}>
                {REASONS[form.type].map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Rekrut kembali</span>
              <select value={form.rehire} onChange={set('rehire')} className={field}>
                {REHIRE.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </label>
          </div>
          {bond && (
            <BondWarning bond={bond} lastDay={form.lastWorkingDate}>
              <label className="flex items-start gap-3 text-slate-900">
                <input required type="checkbox" checked={told} onChange={(e) => setTold(e.target.checked)} className="mt-0.5 h-5 w-5" />
                <span className="font-semibold">{employee.fullName} sudah diberi tahu soal ganti rugi ini</span>
              </label>
            </BondWarning>
          )}
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Keterangan</span>
            <textarea required maxLength={2000} rows={3} value={form.reasonNotes} onChange={set('reasonNotes')} className={field} />
          </label>
          {error && <p role="alert" className="alert-error">{error}</p>}
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={onClose} className="btn btn-ghost px-4">
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || bond === undefined}
              className="btn btn-primary px-4"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              Simpan
            </button>
          </div>
        </form>
    </Dialog>
  );
}

const RATINGS: [keyof ExitRow, string][] = [
  ['ratingLeadership', 'Kepemimpinan kepala cabang'],
  ['ratingSchedule', 'Keadilan jadwal kerja'],
  ['ratingTeam', 'Suasana tim'],
  ['ratingTraining', 'Pelatihan & bimbingan'],
];

/** Serah terima, exit interview, dan penutupan akun. */
export function ManageExitDialog({
  exit,
  isHr,
  onClose,
  onDone,
}: {
  exit: ExitRow;
  isHr: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const editable = exit.status === 'OPEN';
  const [form, setForm] = useState({
    lastWorkingDate: exit.lastWorkingDate.slice(0, 10),
    uniformReturned: exit.uniformReturned,
    lockerCleared: exit.lockerCleared,
    handoverNotes: exit.handoverNotes ?? '',
    interviewNotes: exit.interviewNotes ?? '',
    ratingLeadership: exit.ratingLeadership ?? 0,
    ratingSchedule: exit.ratingSchedule ?? 0,
    ratingTeam: exit.ratingTeam ?? 0,
    ratingTraining: exit.ratingTraining ?? 0,
    improvementSuggestion: exit.improvementSuggestion ?? '',
    wouldRecommend: exit.wouldRecommend === null ? '' : String(exit.wouldRecommend),
  });
  const [busy, setBusy] = useState<'save' | 'complete' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = localYmd();

  function payload() {
    const body: Record<string, unknown> = {
      lastWorkingDate: form.lastWorkingDate,
      uniformReturned: form.uniformReturned,
      lockerCleared: form.lockerCleared,
      handoverNotes: form.handoverNotes,
    };
    // Exit interview hanya dikirim bila ada yang diisi
    const ratings = RATINGS.filter(([k]) => (form as Record<string, unknown>)[k as string] as number > 0);
    if (form.interviewNotes || form.improvementSuggestion || form.wouldRecommend || ratings.length) {
      body.interviewNotes = form.interviewNotes;
      body.improvementSuggestion = form.improvementSuggestion;
      for (const [k] of ratings) body[k as string] = (form as Record<string, unknown>)[k as string];
      if (form.wouldRecommend) body.wouldRecommend = form.wouldRecommend === 'true';
    }
    return body;
  }

  async function run(kind: 'save' | 'complete' | 'cancel') {
    setBusy(kind);
    setError(null);
    try {
      if (kind !== 'cancel') {
        await apiFetch(`/employee-exits/${exit.id}`, { method: 'PATCH', body: JSON.stringify(payload()) });
      }
      if (kind === 'complete') await apiFetch(`/employee-exits/${exit.id}/complete`, { method: 'POST' });
      if (kind === 'cancel') await apiFetch(`/employee-exits/${exit.id}/cancel`, { method: 'POST' });
      onDone(
        kind === 'save'
          ? `Data keluar ${exit.employee.fullName} tersimpan.`
          : kind === 'complete'
            ? `Proses keluar ${exit.employee.fullName} selesai; akunnya dinonaktifkan.`
            : `Proses keluar ${exit.employee.fullName} dibatalkan.`,
      );
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  }

  const canComplete = form.uniformReturned && form.lockerCleared && form.lastWorkingDate <= today;
  const heading = 'text-sm font-semibold text-slate-900';

  return (
    <Dialog wide title={`${TYPE_LABEL[exit.type]}: ${exit.employee.fullName}`} onClose={() => !busy && onClose()}>
      <div className="space-y-4">
        <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-slate-700">
          <p>
            {REASON_LABEL[exit.reason] ?? exit.reason} · diajukan {exit.submittedDate.slice(0, 10)} oleh {who(exit.createdBy)}
          </p>
          <p className="mt-1 whitespace-pre-line text-slate-800">{exit.reasonNotes}</p>
          <p className="mt-1 text-xs">
            {payRule(exit.type, exit.reason)} Rekrut kembali: {REHIRE.find(([v]) => v === exit.rehire)?.[1]}.
          </p>
        </div>

        <section className="space-y-2">
          <p className={heading}>Serah terima</p>
          <label className="block max-w-xs space-y-1">
            <span className="font-medium text-slate-700">Hari terakhir kerja</span>
            <input
              type="date"
              disabled={!editable}
              min={exit.submittedDate.slice(0, 10)}
              value={form.lastWorkingDate}
              onChange={(e) => setForm({ ...form, lastWorkingDate: e.target.value })}
              className={field}
            />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" disabled={!editable} checked={form.uniformReturned} onChange={(e) => setForm({ ...form, uniformReturned: e.target.checked })} />
            Seragam sudah dikembalikan
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" disabled={!editable} checked={form.lockerCleared} onChange={(e) => setForm({ ...form, lockerCleared: e.target.checked })} />
            Loker dikosongkan & ID card dikembalikan
          </label>
          <p className={exit.kasbonRemaining > 0 ? 'font-medium text-rose-700' : 'text-slate-600'}>
            {exit.kasbonRemaining > 0
              ? `Sisa kasbon belum lunas: ${rupiah.format(exit.kasbonRemaining)}. Selesaikan sebelum karyawan keluar.`
              : 'Tidak ada sisa kasbon.'}
          </p>
          {exit.trainingBond && (
            <BondWarning bond={exit.trainingBond} lastDay={exit.lastWorkingDate}>
              <p className="text-slate-900">{BOND_STATE[exit.trainingBond.state].text}. Catat pembayarannya di Pelatihan, Ikatan Training.</p>
            </BondWarning>
          )}
          <textarea
            disabled={!editable}
            maxLength={1000}
            rows={2}
            placeholder="Catatan serah terima (opsional)"
            value={form.handoverNotes}
            onChange={(e) => setForm({ ...form, handoverNotes: e.target.value })}
            className={field}
          />
        </section>

        <section className="space-y-2 border-t border-slate-100 pt-3">
          <p className={heading}>Exit interview {exit.interviewedAt && `· ${exit.interviewedAt.slice(0, 10)}`}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {RATINGS.map(([key, label]) => (
              <label key={key as string} className="flex items-center justify-between gap-2">
                <span className="text-slate-700">{label}</span>
                <select
                  disabled={!editable}
                  value={(form as Record<string, unknown>)[key as string] as number}
                  onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })}
                  className="rounded-md border border-slate-300 px-2 py-1 text-slate-800"
                >
                  <option value={0}>–</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <textarea
            disabled={!editable}
            maxLength={2000}
            rows={2}
            placeholder="Alasan keluar menurut karyawan"
            value={form.interviewNotes}
            onChange={(e) => setForm({ ...form, interviewNotes: e.target.value })}
            className={field}
          />
          <textarea
            disabled={!editable}
            maxLength={1000}
            rows={2}
            placeholder="Apa yang perlu diperbaiki perusahaan?"
            value={form.improvementSuggestion}
            onChange={(e) => setForm({ ...form, improvementSuggestion: e.target.value })}
            className={field}
          />
          <label className="flex items-center gap-2">
            <span className="text-slate-700">Mau merekomendasikan Barokah Grup sebagai tempat kerja?</span>
            <select
              disabled={!editable}
              value={form.wouldRecommend}
              onChange={(e) => setForm({ ...form, wouldRecommend: e.target.value })}
              className="rounded-md border border-slate-300 px-2 py-1 text-slate-800"
            >
              <option value="">–</option>
              <option value="true">Ya</option>
              <option value="false">Tidak</option>
            </select>
          </label>
        </section>

        {error && <p role="alert" className="alert-error">{error}</p>}
        {editable && isHr && !canComplete && (
          <p className="text-xs text-slate-500">
            Proses bisa ditutup setelah seragam dan loker selesai, mulai hari terakhir kerja ({form.lastWorkingDate}).
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
          {editable && isHr && (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => run('cancel')}
              className="mr-auto rounded-md px-3 py-2 font-medium text-rose-700 hover:bg-rose-50"
            >
              {busy === 'cancel' ? 'Membatalkan…' : 'Batalkan proses keluar'}
            </button>
          )}
          <button type="button" disabled={!!busy} onClick={onClose} className="btn btn-ghost px-4">
            Tutup
          </button>
          {editable && (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => run('save')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {busy === 'save' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              Simpan
            </button>
          )}
          {editable && isHr && (
            <button
              type="button"
              disabled={!!busy || !canComplete}
              onClick={() => run('complete')}
              className="btn btn-primary px-4"
            >
              {busy === 'complete' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              Selesaikan & nonaktifkan akun
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
