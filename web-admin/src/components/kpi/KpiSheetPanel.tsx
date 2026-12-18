'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Lock, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { downloadWorkbook, newWorkbook, styleHeader } from '@/lib/excel';
import {
  GradeBadge, KpiRow, KpiSheet, MONTHS, MonthPicker, ORG_SCORECARDS, SCALE_NOTE, ScoreText, SourceBadge, fmtValue, parseValue, useMonth,
} from './shared';

type Draft = Record<string, { target: string; actual: string }>;
const STEPS: { key: string; label: string }[] = [
  { key: 'DRAFT', label: 'Diisi PIC' }, { key: 'LOCKED', label: 'Dikunci atasan' }, { key: 'FINAL', label: 'Validasi HR · Final' },
];

/** Isian bulanan satu scorecard: Kepala Outlet per cabang (mode "outlet") atau Perusahaan/Departemen (mode "org"). */
export default function KpiSheetPanel({ mode, showToast }: { mode: 'outlet' | 'org'; showToast: (m: string) => void }) {
  const initial = useMonth();
  const [year, setYear] = useState(initial.year);
  const [month, setMonth] = useState(initial.month);
  const [outlets, setOutlets] = useState<{ id: string; name: string }[] | null>(null);
  const [scopeId, setScopeId] = useState('');
  const [scorecard, setScorecard] = useState(mode === 'outlet' ? 'OUTLET_HEAD' : 'CORPORATE');
  const [sheet, setSheet] = useState<KpiSheet | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode !== 'outlet') return;
    apiFetch<{ id: string; name: string; kind?: string; isActive?: boolean }[]>('/outlets')
      .then((list) => {
        const resto = list.filter((o) => o.kind !== 'KANTOR' && o.isActive !== false);
        setOutlets(resto);
        setScopeId((s) => s || resto[0]?.id || '');
      })
      .catch((e) => setError((e as Error).message));
  }, [mode]);

  const query = useMemo(() => {
    if (mode === 'outlet' && !scopeId) return null;
    return `scorecard=${scorecard}&year=${year}&month=${month}${mode === 'outlet' ? `&scopeId=${scopeId}` : ''}`;
  }, [mode, scorecard, scopeId, year, month]);

  const apply = (s: KpiSheet) => {
    setSheet(s);
    setDraft(Object.fromEntries(s.rows.map((r) => [r.indicatorId, { target: fmtValue(r.target, r.unit), actual: r.source === 'AUTO' ? '' : fmtValue(r.actual, r.unit) }])));
  };

  const load = useCallback(async () => {
    if (!query) return;
    setBusy(true);
    try {
      apply(await apiFetch<KpiSheet>(`/kpi-scorecards/sheet?${query}`));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      setSheet(null);
    } finally {
      setBusy(false);
    }
  }, [query]);

  useEffect(() => { load(); }, [load]);

  const body = { scorecard, year, month, ...(mode === 'outlet' && { scopeId }) };

  async function save() {
    if (!sheet) return;
    const entries = [];
    for (const r of sheet.rows) {
      const d = draft[r.indicatorId];
      const target = parseValue(d?.target ?? '');
      const actual = r.source === 'AUTO' ? null : parseValue(d?.actual ?? '');
      if (Number.isNaN(target) || Number.isNaN(actual)) return showToast(`Angka "${r.name}" tidak terbaca`);
      entries.push({ indicatorId: r.indicatorId, target, actual });
    }
    setBusy(true);
    try {
      apply(await apiFetch<KpiSheet>('/kpi-scorecards/sheet', { method: 'PUT', body: JSON.stringify({ ...body, entries }) }));
      showToast('Isian KPI tersimpan');
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function act(action: 'lock' | 'validate' | 'unlock') {
    setBusy(true);
    try {
      apply(await apiFetch<KpiSheet>('/kpi-scorecards/sheet/action', { method: 'POST', body: JSON.stringify({ ...body, action }) }));
      showToast(action === 'lock' ? 'Scorecard dikunci, menunggu validasi HR' : action === 'validate' ? 'Scorecard final' : 'Kunci dibuka, scorecard bisa diisi lagi');
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function exportExcel() {
    if (!sheet) return;
    const wb = await newWorkbook();
    const ws = wb.addWorksheet('KPI');
    ws.addRow(['Kode', 'Area', 'Indikator', 'Definisi', 'PIC', 'Sumber', 'Arah', 'Bobot %', 'Target', 'Capaian', 'Nilai', 'Tertimbang']);
    styleHeader(ws, [8, 14, 30, 40, 16, 14, 10, 9, 16, 16, 9, 11]);
    for (const r of sheet.rows) {
      ws.addRow([r.code ?? '', r.area, r.name, r.definition, r.pic, r.source === 'AUTO' ? 'Otomatis HRIS' : 'Manual', r.direction === 'HIGHER' ? 'Naik' : 'Turun',
        r.weight, r.target, r.actual, r.score, r.weighted]);
    }
    ws.addRow([]);
    ws.addRow(['', '', 'Nilai akhir', '', '', '', '', '', '', '', sheet.score, sheet.grade ?? '']);
    await downloadWorkbook(wb, `KPI ${sheet.scopeName} ${MONTHS[month - 1]} ${year}.xlsx`);
  }

  const stepIndex = sheet ? STEPS.findIndex((s) => s.key === sheet.status) : 0;
  const editable = !!sheet?.can.fill;

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <MonthPicker year={year} month={month} onChange={(y, m) => { setYear(y); setMonth(m); }} />
        {mode === 'outlet' && outlets && outlets.length > 1 && (
          <select aria-label="Cabang" value={scopeId} onChange={(e) => setScopeId(e.target.value)} className="input w-auto">
            {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        )}
        {mode === 'org' && (
          <div role="tablist" aria-label="Scorecard" className="flex flex-wrap rounded-md border border-slate-300 bg-white p-0.5">
            {ORG_SCORECARDS.map((s) => (
              <button key={s.id} type="button" role="tab" aria-selected={scorecard === s.id} onClick={() => setScorecard(s.id)}
                className={`rounded px-3 py-1.5 ${scorecard === s.id ? 'bg-ink text-white' : 'text-slate-600 hover:bg-slate-50'}`}>{s.label}</button>
            ))}
          </div>
        )}
        <span className="ml-auto text-xs text-slate-500">{SCALE_NOTE}</span>
      </div>

      {error ? (
        <p role="alert" className="card p-10 text-center text-rose-700">Gagal memuat KPI: {error}</p>
      ) : mode === 'outlet' && outlets && outlets.length === 0 ? (
        <p className="card p-10 text-center text-slate-600">Belum ada cabang resto aktif.</p>
      ) : !sheet ? (
        <p className="card flex items-center justify-center gap-2 p-10 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Menghitung KPI…</p>
      ) : (
        <>
          <div className="card flex flex-wrap items-center gap-x-8 gap-y-3 p-4">
            {mode === 'outlet' && (
              <div>
                <p className="text-xs text-slate-500">Kepala Outlet</p>
                <p className="font-semibold text-slate-900">{sheet.manager ?? 'Belum ditetapkan di data cabang'}</p>
              </div>
            )}
            <div>
              <p className="text-xs text-slate-500">{sheet.status === 'FINAL' ? 'Nilai final' : 'Nilai sementara'}</p>
              <p className="flex items-baseline gap-2 text-2xl font-semibold text-slate-900"><ScoreText v={sheet.score} /> <GradeBadge grade={sheet.grade} /></p>
              {sheet.missing > 0 && <p className="text-xs text-rose-600">{sheet.missing} indikator belum terisi (tidak dihitung)</p>}
            </div>
            <ol className="ml-auto flex flex-wrap items-center gap-2 text-xs" aria-label="Alur penilaian">
              {STEPS.map((s, i) => (
                <li key={s.key} className={`rounded-full px-2.5 py-1 ${i < stepIndex || sheet.status === 'FINAL' ? 'bg-emerald-50 font-medium text-emerald-800' : i === stepIndex ? 'bg-brand-100 font-semibold text-brand-700' : 'bg-slate-100 text-slate-500'}`}>
                  {i + 1} {s.label}{(i < stepIndex || sheet.status === 'FINAL') && ' ✓'}
                </li>
              ))}
            </ol>
            {(sheet.lockedByName || sheet.validatedByName) && (
              <p className="w-full text-xs text-slate-500">
                {sheet.lockedByName && `Dikunci ${sheet.lockedByName}`}
                {sheet.validatedByName && ` · divalidasi ${sheet.validatedByName}`}
              </p>
            )}
          </div>

          <div className="card overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="table-head">
                  <th scope="col" className="px-3 py-2.5">{mode === 'org' ? 'Kode' : 'Area'}</th>
                  <th scope="col" className="px-3 py-2.5">Indikator</th>
                  {mode === 'org' && <th scope="col" className="px-3 py-2.5">PIC</th>}
                  <th scope="col" className="px-3 py-2.5">Sumber</th>
                  <th scope="col" className="px-3 py-2.5 text-center">Arah</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Bobot</th>
                  <th scope="col" className="w-40 px-3 py-2.5 text-right">Target</th>
                  <th scope="col" className="w-40 px-3 py-2.5 text-right">Capaian</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Nilai</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Tertimbang</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sheet.rows.map((r) => (
                  <Row key={r.indicatorId} r={r} mode={mode} editable={editable} draft={draft[r.indicatorId]}
                    onChange={(field, v) => setDraft((d) => ({ ...d, [r.indicatorId]: { ...d[r.indicatorId], [field]: v } }))} />
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50">
                  <td colSpan={mode === 'org' ? 5 : 4} className="px-3 py-2.5 text-xs text-slate-500">
                    Indikator belum terisi tidak dihitung; bobotnya dibagi ulang sampai lengkap. Nilai per indikator maksimal 100.
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{Math.round(sheet.rows.reduce((n, r) => n + r.weight, 0) * 10) / 10}%</td>
                  <td colSpan={3} />
                  <td className="px-3 py-2.5 text-right text-base"><ScoreText v={sheet.score} /></td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={exportExcel} className="btn btn-secondary"><Download className="h-4 w-4" aria-hidden /> Unduh Excel</button>
            {sheet.can.unlock && <button type="button" disabled={busy} onClick={() => act('unlock')} className="btn btn-secondary"><RotateCcw className="h-4 w-4" aria-hidden /> Buka kunci</button>}
            {sheet.can.fill && <button type="button" disabled={busy} onClick={save} className="btn btn-secondary"><Save className="h-4 w-4" aria-hidden /> Simpan isian</button>}
            {sheet.can.lock && <button type="button" disabled={busy} onClick={() => act('lock')} className="btn btn-primary"><Lock className="h-4 w-4" aria-hidden /> Kunci sebagai atasan</button>}
            {sheet.can.validate && <button type="button" disabled={busy} onClick={() => act('validate')} className="btn btn-primary"><ShieldCheck className="h-4 w-4" aria-hidden /> Validasi HR · jadikan final</button>}
          </div>
          {sheet.can.lock && <p className="text-right text-xs text-slate-500">Simpan isian dulu sebelum mengunci; isian yang belum disimpan tidak ikut.</p>}
        </>
      )}
    </div>
  );
}

function Row({ r, mode, editable, draft, onChange }: {
  r: KpiRow; mode: 'outlet' | 'org'; editable: boolean; draft?: { target: string; actual: string }; onChange: (f: 'target' | 'actual', v: string) => void;
}) {
  const field = (f: 'target' | 'actual') => {
    const auto = f === 'actual' && r.source === 'AUTO';
    if (!editable || auto) {
      const v = f === 'target' ? r.target : r.actual;
      return <span className="block text-right tabular-nums">{v === null ? <span className="text-xs text-slate-400">{auto ? 'belum ada data' : '–'}</span> : fmtValue(v, r.unit)}</span>;
    }
    const empty = !(draft?.[f] ?? '').trim();
    return (
      <input aria-label={`${f === 'target' ? 'Target' : 'Capaian'} ${r.name}`} inputMode="decimal" value={draft?.[f] ?? ''} placeholder="isi"
        onChange={(e) => onChange(f, e.target.value)}
        className={`input w-full text-right tabular-nums ${empty && f === 'actual' ? 'border-rose-300 bg-rose-50' : ''}`} />
    );
  };
  return (
    <tr>
      <td className="px-3 py-2 text-xs text-slate-500">{mode === 'org' ? r.code ?? r.area : r.area}</td>
      <td className="px-3 py-2">
        <p className="font-medium text-slate-900">{r.name}</p>
        <p className="text-[11px] text-slate-500">{r.definition}{r.tolerance ? ` · toleransi ${fmtValue(r.tolerance, r.unit)}` : ''}</p>
      </td>
      {mode === 'org' && <td className="px-3 py-2 text-xs text-slate-600">{r.pic}</td>}
      <td className="px-3 py-2"><SourceBadge row={r} /></td>
      <td className="px-3 py-2 text-center text-xs text-slate-600" title={r.direction === 'HIGHER' ? 'Makin tinggi makin baik' : 'Makin rendah makin baik'}>{r.direction === 'HIGHER' ? '↑' : '↓'}</td>
      <td className="px-3 py-2 text-right tabular-nums">{r.weight}%</td>
      <td className="px-3 py-2">{field('target')}</td>
      <td className="px-3 py-2">{field('actual')}</td>
      <td className="px-3 py-2 text-right">{r.score === null ? <span className="text-xs text-rose-600">belum terisi</span> : <ScoreText v={r.score} />}</td>
      <td className="px-3 py-2 text-right tabular-nums text-slate-600">{r.weighted === null ? '–' : r.weighted.toLocaleString('id-ID', { maximumFractionDigits: 2 })}</td>
    </tr>
  );
}
