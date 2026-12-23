'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import ModulePage from '@/components/ModulePage';
import { AUTO_LABEL, CELL, CellLabel, FORM_CELL, FORM_ROW, HEAD_ROW, parseValue } from './shared';

const ICON = 'inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-600 hover:bg-slate-200 hover:text-slate-900 disabled:opacity-40 sm:h-9 sm:w-9';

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

  const label = data?.scorecards.find((s) => s.id === scorecard)?.label;
  const ro = !canEdit;
  const small = 'input text-xs';

  return (
    <ModulePage
      bar={
        <select aria-label="Scorecard" value={scorecard} onChange={(e) => setScorecard(e.target.value)} disabled={!data} className="input font-medium sm:w-auto sm:min-w-[20rem]">
          {data?.scorecards.map((s) => <option key={s.id} value={s.id}>{s.label} ({s.totalWeight.toLocaleString('id-ID')}%)</option>)}
        </select>
      }
      title="Indikator & bobot"
      subtitle={label}
      total={['Total bobot', data ? `${total.toLocaleString('id-ID')}%` : '–']}
      figures={[
        ['Indikator', data ? rows.length : '–'],
        ['Otomatis HRIS', data ? rows.filter((r) => r.source === 'AUTO').length : '–'],
        ['Diisi manual', data ? rows.filter((r) => r.source !== 'AUTO').length : '–'],
      ]}
      actions={data && !ro && (
        <>
          <button type="button" className="btn border border-white/50 text-white hover:bg-white hover:text-ink" onClick={() => {
            setRows((rs) => [...rs, toEdit({ scorecard, code: null, area: rs[rs.length - 1]?.area ?? '', name: '', definition: '', pic: '', unit: 'PERCENT', direction: 'HIGHER', weight: 0, source: 'MANUAL', autoKey: null, defaultTarget: null, tolerance: null }, Date.now())]);
            setDirty(true);
          }}><Plus className="h-4 w-4" aria-hidden /> Tambah indikator</button>
          <button type="button" disabled={busy || !dirty || !complete} onClick={save} className="btn bg-white text-ink hover:bg-slate-100"><Save className="h-4 w-4" aria-hidden /> Simpan bobot</button>
        </>
      )}
    >
      {error ? (
        <p role="alert" className="alert-error m-4 sm:mx-8">Gagal memuat indikator: {error}</p>
      ) : !data ? (
        <p className="flex items-center justify-center gap-2 p-10 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat…</p>
      ) : (
        <>
          {!complete && (
            <p role="alert" className="bg-yellow-300 px-4 py-3 font-medium text-ink sm:px-8">
              Total bobot {total.toLocaleString('id-ID')}%. Baru bisa disimpan setelah tepat 100%.
            </p>
          )}
          <table className="block w-full text-left md:table">
            <thead className="hidden md:table-header-group">
              <tr className={HEAD_ROW}>
                <th scope="col" className="py-3 pl-8 pr-2 font-medium">Indikator</th>
                <th scope="col" className={`${CELL} font-medium`}>Arah dan satuan</th>
                <th scope="col" className={`${CELL} font-medium`}>Sumber data</th>
                <th scope="col" className={`${CELL} text-right font-medium`}>Target awal</th>
                <th scope="col" className={`${CELL} text-right font-medium`}>Bobot %</th>
                {!ro && <th scope="col" className="py-3 pl-2 pr-8 text-right font-medium">Aksi</th>}
              </tr>
            </thead>
            <tbody className="block divide-y divide-slate-200 md:table-row-group">
              {rows.map((r, i) => (
                <tr key={r.key} className={FORM_ROW}>
                  <td className="block space-y-1 px-4 pb-1 md:table-cell md:py-3 md:pl-8 md:pr-2">
                    <input aria-label="Nama indikator" disabled={ro} value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} className="input font-semibold" />
                    <div className="flex gap-1">
                      <input aria-label="Area" disabled={ro} value={r.area} onChange={(e) => update(r.key, { area: e.target.value })} className={small} placeholder="Area" />
                      <input aria-label="PIC" disabled={ro} value={r.pic} onChange={(e) => update(r.key, { pic: e.target.value })} className={small} placeholder="PIC" />
                    </div>
                    <input aria-label="Definisi" disabled={ro} value={r.definition} onChange={(e) => update(r.key, { definition: e.target.value })} className={small} placeholder="Definisi atau rumus" />
                  </td>
                  <td className={FORM_CELL}>
                    <CellLabel>Arah dan satuan</CellLabel>
                    <div className="w-48 space-y-1">
                      <select aria-label="Arah" disabled={ro} value={r.direction} onChange={(e) => update(r.key, { direction: e.target.value as Edit['direction'] })} className={small}>
                        <option value="HIGHER">Makin tinggi makin baik</option>
                        <option value="LOWER">Makin rendah makin baik</option>
                      </select>
                      <select aria-label="Satuan" disabled={ro} value={r.unit} onChange={(e) => update(r.key, { unit: e.target.value as Edit['unit'] })} className={small}>
                        <option value="PERCENT">Persen (%)</option>
                        <option value="RP">Rupiah</option>
                        <option value="NUMBER">Angka</option>
                      </select>
                    </div>
                  </td>
                  <td className={FORM_CELL}>
                    <CellLabel>Sumber data</CellLabel>
                    <select aria-label="Sumber data" disabled={ro} value={r.source === 'AUTO' ? `AUTO:${r.autoKey}` : r.source}
                      onChange={(e) => {
                        const v = e.target.value;
                        update(r.key, v.startsWith('AUTO:') ? { source: 'AUTO', autoKey: v.slice(5) } : { source: v as Edit['source'], autoKey: null });
                      }} className="input w-48 text-xs">
                      <option value="MANUAL">Manual</option>
                      <option value="MRIS">Manual, nanti dari MRIS</option>
                      {Object.entries(AUTO_LABEL).map(([k, l]) => <option key={k} value={`AUTO:${k}`}>Otomatis: {l}</option>)}
                    </select>
                  </td>
                  <td className={FORM_CELL}>
                    <CellLabel>Target awal</CellLabel>
                    <div className="w-28 space-y-1 md:ml-auto">
                      <input aria-label={`Target awal ${r.name}`} disabled={ro} inputMode="decimal" value={r.targetText} onChange={(e) => update(r.key, { targetText: e.target.value })} className="input text-right tabular-nums" placeholder="–" />
                      {r.direction === 'LOWER' && (
                        <input aria-label={`Toleransi ${r.name}`} disabled={ro} inputMode="decimal" value={r.toleranceText} onChange={(e) => update(r.key, { toleranceText: e.target.value })}
                          className="input text-right text-xs tabular-nums" placeholder="toleransi" title="Untuk target 0: capaian sebesar toleransi atau lebih bernilai 0" />
                      )}
                    </div>
                  </td>
                  <td className={FORM_CELL}>
                    <CellLabel>Bobot %</CellLabel>
                    <input aria-label={`Bobot ${r.name}`} disabled={ro} inputMode="decimal" value={r.weightText} onChange={(e) => update(r.key, { weightText: e.target.value })} className="input w-20 text-right font-semibold tabular-nums md:ml-auto" />
                  </td>
                  {!ro && (
                    <td data-actions className="block px-1 md:table-cell md:whitespace-nowrap md:py-3 md:pl-2 md:pr-6 md:text-right">
                      <button type="button" title="Naikkan" aria-label={`Naikkan ${r.name}`} disabled={i === 0} onClick={() => move(i, -1)} className={ICON}><ArrowUp className="h-4 w-4" aria-hidden /></button>
                      <button type="button" title="Turunkan" aria-label={`Turunkan ${r.name}`} disabled={i === rows.length - 1} onClick={() => move(i, 1)} className={ICON}><ArrowDown className="h-4 w-4" aria-hidden /></button>
                      <button type="button" title="Hapus" aria-label={`Hapus ${r.name}`} onClick={() => { setRows((rs) => rs.filter((x) => x.key !== r.key)); setDirty(true); }}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-600 hover:bg-rose-100 hover:text-rose-700 sm:h-9 sm:w-9"><Trash2 className="h-4 w-4" aria-hidden /></button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-slate-200 px-4 py-4 text-xs text-slate-600 sm:px-8">
            {ro ? 'Hanya Super Admin dan HR yang bisa mengubah indikator dan bobot.' : 'Perubahan berlaku untuk bulan yang belum final; bulan yang sudah final tidak berubah.'}
          </p>
          {dirty && (
            <div role="status" className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 bg-yellow-300 px-4 py-3 font-medium text-ink sm:px-8">
              Ada perubahan yang belum disimpan. Total bobot {total.toLocaleString('id-ID')}%.
              <button type="button" disabled={busy || !complete} onClick={save} className="btn btn-dark"><Save className="h-4 w-4" aria-hidden /> Simpan bobot</button>
            </div>
          )}
        </>
      )}
    </ModulePage>
  );
}
