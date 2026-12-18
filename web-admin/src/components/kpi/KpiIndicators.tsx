'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { AUTO_LABEL, parseValue } from './shared';

interface Indicator {
  id?: string; scorecard: string; code: string | null; area: string; name: string; definition: string; pic: string;
  unit: 'RP' | 'PERCENT' | 'NUMBER'; direction: 'HIGHER' | 'LOWER'; weight: number; source: 'MANUAL' | 'MRIS' | 'AUTO';
  autoKey: string | null; defaultTarget: number | null; tolerance: number | null;
}
interface IndicatorList { scorecards: { id: string; label: string; totalWeight: number }[]; indicators: Indicator[] }
type Edit = Indicator & { key: string; weightText: string; targetText: string; toleranceText: string };

const toEdit = (i: Indicator, n: number): Edit => ({
  ...i, key: i.id ?? `new-${n}`, weightText: String(i.weight).replace('.', ','),
  targetText: i.defaultTarget === null ? '' : String(i.defaultTarget).replace('.', ','), toleranceText: i.tolerance === null ? '' : String(i.tolerance),
});

/** Tab Indikator & Bobot: daftar indikator tiap scorecard; total bobot harus 100%. Hanya Super Admin & HR yang bisa menyimpan. */
export default function KpiIndicators({ canEdit, showToast }: { canEdit: boolean; showToast: (m: string) => void }) {
  const [data, setData] = useState<IndicatorList | null>(null);
  const [scorecard, setScorecard] = useState('OUTLET_HEAD');
  const [rows, setRows] = useState<Edit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<IndicatorList>('/kpi-scorecards/indicators'));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (data) {
      setRows(data.indicators.filter((i) => i.scorecard === scorecard).map(toEdit));
      setDirty(false);
    }
  }, [data, scorecard]);

  const total = Math.round(rows.reduce((n, r) => n + (parseValue(r.weightText) || 0), 0) * 10) / 10;
  const complete = Math.abs(total - 100) < 0.05;
  const update = (key: string, patch: Partial<Edit>) => { setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r))); setDirty(true); };
  const move = (i: number, d: -1 | 1) => {
    setRows((rs) => { const next = [...rs]; [next[i], next[i + d]] = [next[i + d], next[i]]; return next; });
    setDirty(true);
  };

  async function save() {
    const indicators = [];
    for (const r of rows) {
      const weight = parseValue(r.weightText);
      const defaultTarget = parseValue(r.targetText);
      const tolerance = parseValue(r.toleranceText);
      if (!r.name.trim() || !r.area.trim()) return showToast('Nama dan area indikator wajib diisi');
      if (weight === null || Number.isNaN(weight) || Number.isNaN(defaultTarget) || Number.isNaN(tolerance)) return showToast(`Angka "${r.name}" tidak terbaca`);
      indicators.push({
        id: r.id, code: r.code, area: r.area, name: r.name, definition: r.definition, pic: r.pic, unit: r.unit, direction: r.direction, weight,
        source: r.source, autoKey: r.source === 'AUTO' ? r.autoKey : null, defaultTarget, tolerance,
      });
    }
    setBusy(true);
    try {
      setData(await apiFetch<IndicatorList>('/kpi-scorecards/indicators', { method: 'PUT', body: JSON.stringify({ scorecard, indicators }) }));
      showToast('Indikator dan bobot tersimpan');
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p role="alert" className="card p-10 text-center text-rose-700">Gagal memuat indikator: {error}</p>;
  if (!data) return <p className="card flex items-center justify-center gap-2 p-10 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat…</p>;
  const label = data.scorecards.find((s) => s.id === scorecard)?.label;
  const ro = !canEdit;

  return (
    <div className="grid gap-4 text-sm lg:grid-cols-[220px_1fr]">
      <nav aria-label="Scorecard" className="card self-start py-1">
        <p className="border-b border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-500">Scorecard</p>
        {data.scorecards.map((s) => (
          <button key={s.id} type="button" onClick={() => setScorecard(s.id)} aria-current={s.id === scorecard}
            className={`flex w-full items-center justify-between px-4 py-2.5 text-left ${s.id === scorecard ? 'bg-brand-50 font-semibold text-slate-900' : 'text-slate-700 hover:bg-slate-50'}`}>
            {s.label}
            <span className={`text-xs tabular-nums ${Math.abs(s.totalWeight - 100) < 0.05 ? 'text-slate-400' : 'font-semibold text-rose-600'}`}>{s.totalWeight}%</span>
          </button>
        ))}
      </nav>

      <div className="space-y-3">
        <section className="card overflow-x-auto">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3">
            <h2 className="font-semibold text-slate-900">{label}</h2>
            <div className="ml-auto flex items-center gap-2 text-xs">
              <span className="text-slate-500">Total bobot</span>
              <div className="h-2 w-40 rounded-full bg-slate-100">
                <div className={`h-2 rounded-full ${complete ? 'bg-emerald-500' : 'bg-rose-500'}`} style={{ width: `${Math.min(100, total)}%` }} />
              </div>
              <b className={`tabular-nums ${complete ? 'text-emerald-700' : 'text-rose-700'}`}>{total.toLocaleString('id-ID')}%</b>
            </div>
          </div>
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="table-head">
                <th scope="col" className="w-16 px-2 py-2.5"><span className="sr-only">Urutan</span></th>
                <th scope="col" className="px-2 py-2.5">Indikator</th>
                <th scope="col" className="px-2 py-2.5">Arah &amp; satuan</th>
                <th scope="col" className="px-2 py-2.5">Sumber data</th>
                <th scope="col" className="px-2 py-2.5 text-right">Target awal</th>
                <th scope="col" className="w-24 px-2 py-2.5 text-right">Bobot %</th>
                <th scope="col" className="w-10 px-2 py-2.5"><span className="sr-only">Hapus</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 align-top">
              {rows.map((r, i) => (
                <tr key={r.key}>
                  <td className="px-2 py-2">
                    {!ro && (
                      <div className="flex">
                        <button type="button" aria-label={`Naikkan ${r.name}`} disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                        <button type="button" aria-label={`Turunkan ${r.name}`} disabled={i === rows.length - 1} onClick={() => move(i, 1)} className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                      </div>
                    )}
                  </td>
                  <td className="min-w-64 px-2 py-2">
                    <input aria-label="Nama indikator" disabled={ro} value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} className="input w-full font-medium" />
                    <div className="mt-1 flex gap-1">
                      <input aria-label="Area" disabled={ro} value={r.area} onChange={(e) => update(r.key, { area: e.target.value })} className="input w-28 text-xs" placeholder="Area" />
                      <input aria-label="PIC" disabled={ro} value={r.pic} onChange={(e) => update(r.key, { pic: e.target.value })} className="input w-28 text-xs" placeholder="PIC" />
                    </div>
                    <input aria-label="Definisi" disabled={ro} value={r.definition} onChange={(e) => update(r.key, { definition: e.target.value })} className="input mt-1 w-full text-xs" placeholder="Definisi / rumus" />
                  </td>
                  <td className="min-w-48 px-2 py-2">
                    <select aria-label="Arah" disabled={ro} value={r.direction} onChange={(e) => update(r.key, { direction: e.target.value as Edit['direction'] })} className="input w-full text-xs">
                      <option value="HIGHER">Makin tinggi makin baik</option>
                      <option value="LOWER">Makin rendah makin baik</option>
                    </select>
                    <select aria-label="Satuan" disabled={ro} value={r.unit} onChange={(e) => update(r.key, { unit: e.target.value as Edit['unit'] })} className="input mt-1 w-full text-xs">
                      <option value="PERCENT">Persen (%)</option>
                      <option value="RP">Rupiah</option>
                      <option value="NUMBER">Angka</option>
                    </select>
                  </td>
                  <td className="min-w-56 px-2 py-2">
                    <select aria-label="Sumber data" disabled={ro} value={r.source === 'AUTO' ? `AUTO:${r.autoKey}` : r.source}
                      onChange={(e) => {
                        const v = e.target.value;
                        update(r.key, v.startsWith('AUTO:') ? { source: 'AUTO', autoKey: v.slice(5) } : { source: v as Edit['source'], autoKey: null });
                      }} className="input w-full text-xs">
                      <option value="MANUAL">Manual</option>
                      <option value="MRIS">Manual · nanti dari MRIS</option>
                      {Object.entries(AUTO_LABEL).map(([k, l]) => <option key={k} value={`AUTO:${k}`}>Otomatis: {l}</option>)}
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <input aria-label="Target awal" disabled={ro} inputMode="decimal" value={r.targetText} onChange={(e) => update(r.key, { targetText: e.target.value })} className="input w-28 text-right tabular-nums" placeholder="–" />
                    {r.direction === 'LOWER' && (
                      <input aria-label="Toleransi" disabled={ro} inputMode="decimal" value={r.toleranceText} onChange={(e) => update(r.key, { toleranceText: e.target.value })}
                        className="input mt-1 w-28 text-right text-xs tabular-nums" placeholder="toleransi" title="Untuk target 0: capaian sebesar toleransi atau lebih bernilai 0" />
                    )}
                  </td>
                  <td className="px-2 py-2">
                    <input aria-label={`Bobot ${r.name}`} disabled={ro} inputMode="decimal" value={r.weightText} onChange={(e) => update(r.key, { weightText: e.target.value })} className="input w-20 text-right tabular-nums" />
                  </td>
                  <td className="px-2 py-2">
                    {!ro && (
                      <button type="button" aria-label={`Hapus ${r.name}`} onClick={() => { setRows((rs) => rs.filter((x) => x.key !== r.key)); setDirty(true); }}
                        className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!ro && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-4 py-3">
              <button type="button" className="btn btn-secondary" onClick={() => {
                setRows((rs) => [...rs, toEdit({ scorecard, code: null, area: rs[rs.length - 1]?.area ?? '', name: '', definition: '', pic: '', unit: 'PERCENT', direction: 'HIGHER', weight: 0, source: 'MANUAL', autoKey: null, defaultTarget: null, tolerance: null }, Date.now())]);
                setDirty(true);
              }}><Plus className="h-4 w-4" aria-hidden /> Tambah indikator</button>
              <span className="ml-auto text-xs text-slate-500">Perubahan berlaku untuk bulan yang belum final; bulan yang sudah final tidak berubah.</span>
              <button type="button" disabled={busy || !dirty || !complete} onClick={save} className="btn btn-primary"><Save className="h-4 w-4" aria-hidden /> Simpan bobot</button>
            </div>
          )}
        </section>
        {!complete && (
          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-rose-800">
            Total bobot <b>{label}</b> {total.toLocaleString('id-ID')}%. Simpan ditolak sampai tepat 100%.
          </p>
        )}
        {ro && <p className="text-xs text-slate-500">Hanya Super Admin dan HR yang bisa mengubah indikator dan bobot.</p>}
      </div>
    </div>
  );
}
