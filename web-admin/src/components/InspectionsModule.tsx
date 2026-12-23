'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, Check, ClipboardCheck, Eye, Loader2, Plus, Printer, RefreshCw, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import Dialog from '@/components/Dialog';
import ModulePage from '@/components/ModulePage';
import { CELL, GradeBadge, HEAD_ROW, type Grade } from '@/components/kpi/shared';

interface ChecklistItem {
  key: string;
  area: string;
  points: number;
  title: string;
  description: string;
}
interface Checklist {
  areas: Record<string, string>;
  items: ChecklistItem[];
}
type Who = { username: string; profile: { fullName: string } | null } | null;
interface Inspection {
  id: string;
  type: 'ROUTINE' | 'SURPRISE';
  scheduledDate: string;
  focusArea: string | null;
  status: 'SCHEDULED' | 'DONE' | 'CANCELLED';
  reportNumber: string | null;
  passedItems: string[];
  score: number | null;
  grade: string | null;
  findings: string | null;
  actionItems: string | null;
  branchManagerName: string | null;
  conductedAt: string | null;
  outlet: { id: string; name: string; code: string };
  createdBy: Who;
  conductedBy: Who;
}
interface OutletOption {
  id: string;
  name: string;
}

const TYPE_LABEL = { ROUTINE: 'Audit rutin', SURPRISE: 'Sidak mendadak' };
const ICON = 'inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-600 sm:h-9 sm:w-9';
const who = (u: Who) => u?.profile?.fullName ?? u?.username ?? '-';
const fmtDate = (ymd: string) => new Date(`${ymd.slice(0, 10)}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
function localYmd(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const field = 'input';
const escapeHtml = (v: string) =>
  v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Sidak / audit supervisor ke cabang: jadwal, checklist 14 titik (100 poin), berita acara. */
export default function InspectionsModule({ showToast }: { showToast: (msg: string) => void }) {
  const role = getSessionUser()?.role;
  const isAuditor = ['SUPER_ADMIN', 'HR_ADMIN', 'AREA_MANAGER', 'ASST_SPV_PRODUCTION', 'ASST_SPV_SERVICE'].includes(role ?? '');

  const [checklist, setChecklist] = useState<Checklist | null>(null);
  const [rows, setRows] = useState<Inspection[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<'' | Inspection['status']>('');
  const [outletId, setOutletId] = useState('');
  const [cancelling, setCancelling] = useState<Inspection | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const [conducting, setConducting] = useState<Inspection | null>(null);
  const [viewing, setViewing] = useState<Inspection | null>(null);

  const load = useCallback(() => {
    Promise.all([apiFetch<Checklist>('/inspections/checklist'), apiFetch<Inspection[]>('/inspections')])
      .then(([c, r]) => {
        setChecklist(c);
        setRows(r);
        setError(null);
      })
      .catch((e) => setError((e as Error).message));
  }, []);

  useEffect(load, [load]);

  const today = localYmd();
  const inOutlet = useMemo(() => (rows ?? []).filter((r) => !outletId || r.outlet.id === outletId), [rows, outletId]);
  // Terjadwal di atas, paling dekat dulu; sisanya terbaru dulu
  const visible = useMemo(
    () =>
      inOutlet
        .filter((r) => !status || r.status === status)
        .sort((a, b) => {
          const open = Number(b.status === 'SCHEDULED') - Number(a.status === 'SCHEDULED');
          return open || (a.status === 'SCHEDULED' ? a.scheduledDate.localeCompare(b.scheduledDate) : b.scheduledDate.localeCompare(a.scheduledDate));
        }),
    [inOutlet, status],
  );
  const outlets = useMemo(() => Array.from(new Map((rows ?? []).map((r) => [r.outlet.id, r.outlet.name]))).sort((a, b) => a[1].localeCompare(b[1])), [rows]);
  const done = inOutlet.filter((r) => r.status === 'DONE');
  const count = (s: Inspection['status']) => (rows ? inOutlet.filter((r) => r.status === s).length : '–');
  const overdue = (r: Inspection) => r.status === 'SCHEDULED' && r.scheduledDate.slice(0, 10) < today;
  const late = inOutlet.filter(overdue).length;

  async function cancel(r: Inspection) {
    try {
      await apiFetch(`/inspections/${r.id}/cancel`, { method: 'POST' });
      showToast(`Sidak ${r.outlet.name} dibatalkan.`);
      load();
    } catch (e) {
      showToast((e as Error).message);
    }
  }

  const result = (r: Inspection) =>
    r.status === 'DONE' ? (
      <>
        <span className="whitespace-nowrap font-semibold tabular-nums text-slate-900">{r.score} / 100 <GradeBadge grade={r.grade as Grade | null} /></span>
        <span className="mt-0.5 block text-xs text-slate-600">oleh {who(r.conductedBy)}</span>
      </>
    ) : (
      <>
        <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${overdue(r) ? 'bg-yellow-300 text-ink' : r.status === 'CANCELLED' ? 'bg-slate-200 text-slate-800' : 'bg-blue-100 text-blue-900'}`}>
          {overdue(r) ? 'Hasil belum diisi' : r.status === 'CANCELLED' ? 'Dibatalkan' : 'Terjadwal'}
        </span>
        <span className="mt-1 block text-xs text-slate-600">dijadwalkan {who(r.createdBy)}</span>
      </>
    );
  const actions = (r: Inspection) => (
    <>
      {r.status === 'SCHEDULED' && isAuditor && (
        <>
          <button type="button" title="Isi hasil sidak" aria-label={`Isi hasil sidak: ${r.outlet.name}, ${fmtDate(r.scheduledDate)}`} onClick={() => setConducting(r)} className={`${ICON} hover:bg-slate-200 hover:text-slate-900`}>
            <ClipboardCheck className="h-4 w-4" aria-hidden />
          </button>
          <button type="button" title="Batalkan sidak" aria-label={`Batalkan sidak: ${r.outlet.name}, ${fmtDate(r.scheduledDate)}`} onClick={() => setCancelling(r)} className={`${ICON} hover:bg-rose-100 hover:text-rose-700`}>
            <Ban className="h-4 w-4" aria-hidden />
          </button>
        </>
      )}
      {r.status === 'DONE' && (
        <button type="button" title="Berita acara" aria-label={`Berita acara: ${r.outlet.name}, ${fmtDate(r.scheduledDate)}`} onClick={() => setViewing(r)} className={`${ICON} hover:bg-slate-200 hover:text-slate-900`}>
          <Eye className="h-4 w-4" aria-hidden />
        </button>
      )}
    </>
  );
  const canOpen = (r: Inspection) => r.status === 'DONE' || (r.status === 'SCHEDULED' && isAuditor);

  return (
    <>
      <ModulePage
        bar={
          <>
            {outlets.length > 1 && (
              <select aria-label="Outlet" value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input font-medium sm:w-auto sm:min-w-[20rem]">
                <option value="">Semua outlet</option>
                {outlets.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            )}
            <select aria-label="Status sidak" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="input w-auto flex-1 sm:flex-none">
              <option value="">Semua status</option>
              <option value="SCHEDULED">Terjadwal</option>
              <option value="DONE">Selesai</option>
              <option value="CANCELLED">Dibatalkan</option>
            </select>
            <button type="button" onClick={load} aria-label="Muat ulang" title="Muat ulang" className="btn btn-secondary w-11 shrink-0 px-0 sm:ml-auto sm:w-10">
              <RefreshCw className="h-4 w-4" aria-hidden />
            </button>
          </>
        }
        title="Sidak SPV"
        subtitle={outlets.find(([id]) => id === outletId)?.[1] ?? (role === 'STORE_MANAGER' ? 'Cabang Anda' : 'Semua outlet')}
        total={['Rata-rata skor', done.length ? Math.round(done.reduce((n, r) => n + (r.score ?? 0), 0) / done.length) : '–']}
        figures={[['Terjadwal', count('SCHEDULED')], ['Selesai', count('DONE')], ['Dibatalkan', count('CANCELLED')]]}
        actions={isAuditor && (
          <button type="button" onClick={() => setScheduling(true)} className="btn bg-white text-ink hover:bg-slate-100">
            <Plus className="h-4 w-4" aria-hidden /> Jadwalkan sidak
          </button>
        )}
      >
        {late > 0 && <p className="bg-yellow-300 px-4 py-3 font-medium text-ink sm:px-8">{late} sidak sudah lewat tanggalnya tetapi hasilnya belum diisi.</p>}
        {error ? (
          <p role="alert" className="alert-error m-4 sm:mx-8">Gagal memuat sidak: {error}</p>
        ) : rows === null ? (
          <p className="flex items-center justify-center gap-2 p-10 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat…</p>
        ) : visible.length === 0 ? (
          <p className="p-10 text-center text-slate-600">{rows.length === 0 ? 'Belum ada sidak.' : 'Tidak ada sidak yang cocok.'}</p>
        ) : (
          <table className="w-full text-left">
            <thead>
              <tr className={HEAD_ROW}>
                <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">Outlet</th>
                <th scope="col" className={`${CELL} font-medium`}>Tanggal</th>
                <th scope="col" className={`${CELL} font-medium`}>Jenis dan fokus</th>
                <th scope="col" className={`${CELL} font-medium`}>Hasil</th>
                <th scope="col" className="py-3 pl-2 pr-4 text-right font-medium sm:pr-8">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visible.map((r) => (
                <tr key={r.id} className="align-top hover:bg-slate-50">
                  <td className="py-3 pl-4 pr-2 sm:pl-8">
                    {canOpen(r) ? (
                      <button type="button" onClick={() => (r.status === 'DONE' ? setViewing(r) : setConducting(r))} className="text-left font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900">{r.outlet.name}</button>
                    ) : <span className="font-semibold text-slate-900">{r.outlet.name}</span>}
                    <div className="mt-1.5 space-y-1.5 md:hidden">
                      <p className="text-slate-700">{fmtDate(r.scheduledDate)}, {TYPE_LABEL[r.type].toLowerCase()}</p>
                      <div>{result(r)}</div>
                    </div>
                  </td>
                  <td className={`${CELL} whitespace-nowrap`}>{fmtDate(r.scheduledDate)}</td>
                  <td className={CELL}>{TYPE_LABEL[r.type]}{r.focusArea && <span className="block text-xs text-slate-600">{r.focusArea}</span>}</td>
                  <td className={CELL}>{result(r)}</td>
                  <td data-actions className="whitespace-nowrap py-1.5 pl-2 pr-1 text-right sm:pr-6">{actions(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </ModulePage>

      {cancelling && (
        <Dialog title={`Batalkan sidak ${cancelling.outlet.name}?`} onClose={() => setCancelling(null)}>
          <p className="text-slate-700">Jadwal {fmtDate(cancelling.scheduledDate)} ditandai batal dan hasilnya tidak bisa diisi lagi.</p>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={() => setCancelling(null)} className="btn btn-ghost px-4">Kembali</button>
            <button type="button" onClick={() => { cancel(cancelling); setCancelling(null); }} className="btn btn-danger px-4">Batalkan sidak</button>
          </div>
        </Dialog>
      )}
      {scheduling && (
        <ScheduleDialog
          onClose={() => setScheduling(false)}
          onSaved={(name) => {
            setScheduling(false);
            setStatus('');
            showToast(`Sidak ${name} dijadwalkan.`);
            load();
          }}
        />
      )}
      {conducting && checklist && (
        <ConductDialog
          inspection={conducting}
          checklist={checklist}
          onClose={() => setConducting(null)}
          onSaved={(saved) => {
            setConducting(null);
            setStatus('');
            showToast(`Hasil sidak ${saved.outlet.name} tersimpan (${saved.score}/100).`);
            load();
            setViewing(saved);
          }}
        />
      )}
      {viewing && checklist && <ReportDialog inspection={viewing} checklist={checklist} onClose={() => setViewing(null)} />}
    </>
  );
}

function ScheduleDialog({ onClose, onSaved }: { onClose: () => void; onSaved: (outletName: string) => void }) {
  const [outlets, setOutlets] = useState<OutletOption[] | null>(null);
  const [form, setForm] = useState({ outletId: '', type: 'ROUTINE', scheduledDate: localYmd(), focusArea: '' });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch<OutletOption[]>('/outlets')
      .then((o) => {
        setOutlets(o);
        setForm((f) => ({ ...f, outletId: o[0]?.id ?? '' }));
      })
      .catch((e) => {
        setOutlets([]);
        setError((e as Error).message);
      });
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/inspections', { method: 'POST', body: JSON.stringify(form) });
      onSaved(outlets?.find((o) => o.id === form.outletId)?.name ?? '');
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <Dialog title="Jadwalkan sidak" onClose={onClose}>
      {outlets === null ? (
        <p className="flex items-center gap-2 py-6 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat cabang…</p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Cabang</span>
            <select required value={form.outletId} onChange={(e) => setForm({ ...form, outletId: e.target.value })} className={field}>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Jenis</span>
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className={field}>
                <option value="ROUTINE">Audit rutin</option>
                <option value="SURPRISE">Sidak mendadak</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Tanggal</span>
              <input required type="date" min={localYmd()} value={form.scheduledDate} onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })} className={field} />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Fokus pemeriksaan (opsional)</span>
            <input maxLength={200} value={form.focusArea} onChange={(e) => setForm({ ...form, focusArea: e.target.value })} className={field} />
          </label>
          {form.type === 'SURPRISE' && <p className="text-xs text-slate-500">Sidak mendadak tidak terlihat oleh kepala cabang sampai hasilnya diisi.</p>}
          {error && <p role="alert" className="alert-error">{error}</p>}
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={onClose} className="btn btn-ghost px-4">Batal</button>
            <button type="submit" disabled={saving} className="btn btn-primary px-4">
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              Jadwalkan
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function ConductDialog({
  inspection,
  checklist,
  onClose,
  onSaved,
}: {
  inspection: Inspection;
  checklist: Checklist;
  onClose: () => void;
  onSaved: (saved: Inspection) => void;
}) {
  const [passed, setPassed] = useState<Set<string>>(new Set());
  const [findings, setFindings] = useState('');
  const [actionItems, setActionItems] = useState('');
  const [manager, setManager] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const score = checklist.items.filter((i) => passed.has(i.key)).reduce((n, i) => n + i.points, 0);

  function toggle(key: string) {
    const next = new Set(passed);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setPassed(next);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await apiFetch<Inspection>(`/inspections/${inspection.id}/result`, {
          method: 'POST',
          body: JSON.stringify({ passedItems: Array.from(passed), findings, actionItems, branchManagerName: manager }),
        }),
      );
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <Dialog wide title={`Hasil sidak · ${inspection.outlet.name}`} onClose={() => !saving && onClose()}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-slate-600">Centang titik yang lolos pemeriksaan. Skor sementara: <strong className="text-slate-900">{score} / 100</strong></p>
        {Object.entries(checklist.areas).map(([area, label]) => {
          const items = checklist.items.filter((i) => i.area === area);
          const got = items.filter((i) => passed.has(i.key)).reduce((n, i) => n + i.points, 0);
          const max = items.reduce((n, i) => n + i.points, 0);
          return (
            <section key={area} className="space-y-1.5">
              <p className="flex justify-between text-sm font-semibold text-slate-900">
                <span>{label}</span>
                <span>{got} / {max}</span>
              </p>
              {items.map((i) => (
                <label key={i.key} className="flex cursor-pointer items-start gap-3 rounded-md border border-slate-200 p-2.5 hover:bg-slate-50">
                  <input type="checkbox" checked={passed.has(i.key)} onChange={() => toggle(i.key)} className="mt-0.5" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-slate-900">{i.title}</span>
                    <span className="block text-xs text-slate-500">{i.description}</span>
                  </span>
                  <span className="shrink-0 text-xs font-medium text-slate-600">{i.points} poin</span>
                </label>
              ))}
            </section>
          );
        })}
        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Temuan</span>
          <textarea maxLength={2000} rows={3} value={findings} onChange={(e) => setFindings(e.target.value)} className={field} />
        </label>
        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Tindak lanjut</span>
          <textarea maxLength={2000} rows={2} value={actionItems} onChange={(e) => setActionItems(e.target.value)} className={field} />
        </label>
        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Kepala cabang yang mendampingi</span>
          <input maxLength={100} value={manager} onChange={(e) => setManager(e.target.value)} className={field} />
        </label>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" disabled={saving} onClick={onClose} className="btn btn-ghost px-4">Batal</button>
          <button type="submit" disabled={saving} className="btn btn-primary px-4">
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            Simpan hasil ({score}/100)
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function ReportDialog({ inspection: r, checklist, onClose }: { inspection: Inspection; checklist: Checklist; onClose: () => void }) {
  const passed = new Set(r.passedItems);

  function print() {
    const w = window.open('', '_blank', 'width=800,height=900');
    if (!w) return;
    const rowsHtml = checklist.items
      .map((i) => `<tr><td>${escapeHtml(i.title)}</td><td style="text-align:center">${passed.has(i.key) ? 'Lolos' : 'Tidak'}</td><td style="text-align:right">${passed.has(i.key) ? i.points : 0} / ${i.points}</td></tr>`)
      .join('');
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(r.reportNumber ?? '')}</title>
<style>body{font-family:Georgia,serif;font-size:13px;margin:40px;color:#111}h1{font-size:17px;text-align:center;margin:0}.no{text-align:center;margin:4px 0 20px}
table{width:100%;border-collapse:collapse;margin:12px 0}td,th{border:1px solid #999;padding:4px 6px}.pre{white-space:pre-line}.sign{margin-top:40px;display:flex;justify-content:space-between}</style>
</head><body><h1>Berita Acara ${escapeHtml(TYPE_LABEL[r.type])}</h1><p class="no">Nomor: ${escapeHtml(r.reportNumber ?? '')}</p>
<p>Cabang: ${escapeHtml(r.outlet.name)}<br>Tanggal: ${fmtDate(r.conductedAt ?? r.scheduledDate)}<br>Pemeriksa: ${escapeHtml(who(r.conductedBy))}</p>
<table><thead><tr><th>Titik pemeriksaan</th><th>Hasil</th><th>Poin</th></tr></thead><tbody>${rowsHtml}</tbody></table>
<p><strong>Skor: ${r.score} / 100 (nilai ${escapeHtml(r.grade ?? '')})</strong></p>
${r.findings ? `<p>Temuan:</p><p class="pre">${escapeHtml(r.findings)}</p>` : ''}
${r.actionItems ? `<p>Tindak lanjut:</p><p class="pre">${escapeHtml(r.actionItems)}</p>` : ''}
<div class="sign"><div>Pemeriksa,<br><br><br><br>${escapeHtml(who(r.conductedBy))}</div><div>Kepala cabang,<br><br><br><br>${escapeHtml(r.branchManagerName ?? '')}</div></div>
<script>window.onload=function(){window.print()}</script></body></html>`);
    w.document.close();
  }

  return (
    <Dialog wide title={`Berita acara · ${r.outlet.name}`} onClose={onClose}>
      <p className="font-mono text-xs text-slate-500">{r.reportNumber} · {fmtDate(r.conductedAt ?? r.scheduledDate)} · oleh {who(r.conductedBy)}</p>
      <p className="text-lg font-semibold text-slate-900">
        {r.score} / 100 <GradeBadge grade={r.grade as Grade | null} />
      </p>
      <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
        {checklist.items.map((i) => (
          <li key={i.key} className="flex items-center gap-2 px-3 py-1.5">
            {passed.has(i.key) ? <Check className="h-4 w-4 text-emerald-600" aria-label="Lolos" /> : <X className="h-4 w-4 text-rose-600" aria-label="Tidak lolos" />}
            <span className="flex-1 text-slate-800">{i.title}</span>
            <span className="text-xs text-slate-500">{passed.has(i.key) ? i.points : 0}/{i.points}</span>
          </li>
        ))}
      </ul>
      {r.findings && <p className="whitespace-pre-line text-slate-700"><strong>Temuan:</strong> {r.findings}</p>}
      {r.actionItems && <p className="whitespace-pre-line text-slate-700"><strong>Tindak lanjut:</strong> {r.actionItems}</p>}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" onClick={onClose} className="btn btn-ghost px-4">Tutup</button>
        <button type="button" onClick={print} className="btn btn-primary px-4">
          <Printer className="h-4 w-4" aria-hidden /> Cetak
        </button>
      </div>
    </Dialog>
  );
}
