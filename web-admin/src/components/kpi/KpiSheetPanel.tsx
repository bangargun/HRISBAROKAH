'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Download, Loader2, Lock, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { downloadWorkbook, newWorkbook, styleHeader } from '@/lib/excel';
import ModulePage from '@/components/ModulePage';
import {
  CELL, CellLabel, FORM_CELL, FORM_ROW, HEAD_ROW, KpiRow, MIN_FILLED, KpiSheet, MONTHS, MonthPicker, ORG_SCORECARDS, SCALE_NOTE, ScoreText, SourceBadge, fmtScore, fmtValue, parseValue, useMonth,
} from './shared';

type Draft = Record<string, { target: string; actual: string }>;
const STEPS = { DRAFT: '1 dari 3, diisi PIC', LOCKED: '2 dari 3, menunggu HR', FINAL: 'Final' };

/** Isian bulanan satu scorecard: Kepala Cabang (mode "outlet", dibuka dari peringkat) atau Perusahaan/Departemen (mode "org"). */
export default function KpiSheetPanel({ mode, outletId, at, onMonth, onBack, showToast }: {
  mode: 'outlet' | 'org'; outletId?: string; at?: { year: number; month: number }; onMonth?: (y: number, m: number) => void; onBack?: () => void; showToast: (m: string) => void;
}) {
  const initial = useMonth();
  const [year, setYear] = useState(at?.year ?? initial.year);
  const [month, setMonth] = useState(at?.month ?? initial.month);
  const [outlets, setOutlets] = useState<{ id: string; name: string }[] | null>(null);
  const [scopeId, setScopeId] = useState(outletId ?? '');
  const [scorecard, setScorecard] = useState(mode === 'outlet' ? 'OUTLET_HEAD' : 'CORPORATE');
  const [sheet, setSheet] = useState<KpiSheet | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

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
    setDirty(false);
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
      ws.addRow([r.code ?? '', r.area, r.name, r.definition, r.pic, r.source === 'AUTO' ? 'Otomatis' : 'Manual', r.direction === 'HIGHER' ? 'Naik' : 'Turun',
        r.weight, r.target, r.actual, r.score, r.weighted]);
    }
    ws.addRow([]);
    ws.addRow(['', '', 'Nilai akhir', '', '', '', '', '', '', '', sheet.score, sheet.grade ?? '']);
    await downloadWorkbook(wb, `KPI ${sheet.scopeName} ${MONTHS[month - 1]} ${year}.xlsx`);
  }

  const editable = !!sheet?.can.fill;
  const white = 'btn bg-white text-ink hover:bg-slate-100';
  const outline = 'btn btn-head';
  const unsaved = dirty ? 'Simpan isian dulu' : undefined;

  return (
    <ModulePage
      bar={
        <>
          {onBack && <button type="button" onClick={onBack} className="btn btn-secondary"><ArrowLeft className="h-4 w-4" aria-hidden /> Peringkat</button>}
          <MonthPicker year={year} month={month} onChange={(y, m) => { setYear(y); setMonth(m); onMonth?.(y, m); }} />
          {mode === 'outlet' && outlets && outlets.length > 1 && (
            <select aria-label="Outlet" value={scopeId} onChange={(e) => setScopeId(e.target.value)} className="input font-medium sm:w-auto sm:min-w-[20rem]">
              {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          )}
          {mode === 'org' && (
            <select aria-label="Scorecard" value={scorecard} onChange={(e) => setScorecard(e.target.value)} className="input font-medium sm:w-auto sm:min-w-[14rem]">
              {ORG_SCORECARDS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          )}
          <button type="button" onClick={exportExcel} disabled={!sheet} className="btn btn-secondary sm:ml-auto"><Download className="h-4 w-4" aria-hidden /> Unduh Excel</button>
        </>
      }
      title={mode === 'outlet' ? (sheet ? sheet.manager ?? 'Belum ada kepala cabang' : 'Penilaian kepala cabang') : sheet?.scopeName ?? 'Perusahaan & departemen'}
      subtitle={`${mode === 'outlet' && sheet ? `${sheet.scopeName}, ` : ''}${MONTHS[month - 1]} ${year}`}
      total={[sheet?.status === 'FINAL' ? 'Nilai final' : 'Nilai sementara', sheet ? <>{mode === 'outlet' && !sheet.grade ? 'Belum lengkap' : fmtScore(sheet.score)}{sheet.grade && <span className="ml-2 rounded bg-white px-2 text-xl text-ink">{sheet.grade}</span>}</> : '–']}
      figures={[
        ['Tahap', sheet ? STEPS[sheet.status] : '–'],
        ['Indikator', sheet?.rows.length ?? '–'],
        ['Belum terisi', sheet?.missing ?? '–'],
        ...(mode === 'outlet' ? [['Data terisi', sheet ? `${sheet.filledWeight.toLocaleString('id-ID')}% bobot` : '–'] as [string, string]] : []),
        ...(sheet?.lockedByName ? [['Dikunci', sheet.lockedByName] as [string, string]] : []),
        ...(sheet?.validatedByName ? [['Divalidasi', sheet.validatedByName] as [string, string]] : []),
      ]}
      actions={sheet && (
        <>
          {sheet.can.unlock && <button type="button" disabled={busy} onClick={() => act('unlock')} className={outline}><RotateCcw className="h-4 w-4" aria-hidden /> Buka kunci</button>}
          {sheet.can.fill && <button type="button" disabled={busy || !dirty} onClick={save} className={dirty ? white : outline}><Save className="h-4 w-4" aria-hidden /> Simpan isian</button>}
          {sheet.can.lock && <button type="button" disabled={busy || dirty} title={unsaved} onClick={() => act('lock')} className={white}><Lock className="h-4 w-4" aria-hidden /> Kunci sebagai atasan</button>}
          {sheet.can.validate && <button type="button" disabled={busy || dirty} title={unsaved} onClick={() => act('validate')} className={white}><ShieldCheck className="h-4 w-4" aria-hidden /> Validasi HR, jadikan final</button>}
        </>
      )}
    >
      {error ? (
        <p role="alert" className="alert-error m-4 sm:mx-8">Gagal memuat KPI: {error}</p>
      ) : mode === 'outlet' && outlets && outlets.length === 0 ? (
        <p className="p-10 text-center text-slate-600">Belum ada cabang resto aktif.</p>
      ) : !sheet ? (
        <p className="flex items-center justify-center gap-2 p-10 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Menghitung KPI…</p>
      ) : (
        <>
          <table className="block w-full text-left md:table">
            <thead className="hidden md:table-header-group">
              <tr className={HEAD_ROW}>
                <th scope="col" className="py-3 pl-8 pr-2 font-medium">Indikator</th>
                <th scope="col" className={`${CELL} font-medium`}>Sumber</th>
                <th scope="col" className={`${CELL} text-right font-medium`}>Bobot</th>
                <th scope="col" className={`${CELL} w-40 text-right font-medium`}>Target</th>
                <th scope="col" className={`${CELL} w-40 text-right font-medium`}>Capaian</th>
                <th scope="col" className={`${CELL} text-right font-medium`}>Nilai</th>
                <th scope="col" className="py-3 pl-2 pr-8 text-right font-medium">Tertimbang</th>
              </tr>
            </thead>
            <tbody className="block divide-y divide-slate-200 md:table-row-group">
              {sheet.rows.map((r) => (
                <Row key={r.indicatorId} r={r} mode={mode} editable={editable} draft={draft[r.indicatorId]}
                  onChange={(field, v) => { setDirty(true); setDraft((d) => ({ ...d, [r.indicatorId]: { ...d[r.indicatorId], [field]: v } })); }} />
              ))}
            </tbody>
          </table>
          <p className="border-t border-slate-200 px-4 py-4 text-xs text-slate-600 sm:px-8">
            Indikator yang belum terisi tidak dihitung; bobotnya dibagi ulang sampai lengkap. Nilai per indikator maksimal 100. {SCALE_NOTE}
            {mode === 'outlet' && ` Nilai huruf diberikan bila data terisi minimal ${MIN_FILLED}% bobot. Nilai A yang sudah final mendapat insentif di gaji bulan berikutnya, mulai gaji Januari 2027.`}
          </p>
          {sheet.personal?.map((p) => <Personal key={p.employeeId} p={p} />)}
          {dirty && (
            <div role="status" className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 bg-yellow-300 px-4 py-3 font-medium text-ink sm:px-8">
              Ada isian yang belum disimpan.
              <button type="button" disabled={busy} onClick={save} className="btn btn-dark"><Save className="h-4 w-4" aria-hidden /> Simpan isian</button>
            </div>
          )}
        </>
      )}
    </ModulePage>
  );
}

function Row({ r, mode, editable, draft, onChange }: {
  r: KpiRow; mode: 'outlet' | 'org'; editable: boolean; draft?: { target: string; actual: string }; onChange: (f: 'target' | 'actual', v: string) => void;
}) {
  const field = (f: 'target' | 'actual') => {
    const auto = f === 'actual' && r.source === 'AUTO';
    if (!editable || auto) {
      const v = f === 'target' ? r.target : r.actual;
      return <span className="block text-right tabular-nums">{v === null ? <span className="text-xs text-slate-600">{auto ? r.note ?? 'belum ada data' : '–'}</span> : fmtValue(v, r.unit)}</span>;
    }
    const empty = !(draft?.[f] ?? '').trim();
    return (
      <input aria-label={`${f === 'target' ? 'Target' : 'Capaian'} ${r.name}`} inputMode="decimal" value={draft?.[f] ?? ''} placeholder="isi"
        onChange={(e) => onChange(f, e.target.value)}
        className={`input w-40 text-right md:w-full tabular-nums ${r.unit === 'RP' ? 'md:min-w-[9.5rem]' : ''} ${empty && f === 'actual' ? 'border-yellow-500 bg-yellow-50' : ''}`} />
    );
  };
  return (
    <tr className={`${FORM_ROW} hover:bg-slate-50`}>
      <td className="block px-4 pb-1 md:table-cell md:py-3 md:pl-8 md:pr-2">
        <p className="font-semibold text-slate-900">{mode === 'org' && r.code ? `${r.code} ` : ''}{r.name}</p>
        <p className="text-xs text-slate-600">{r.definition}{r.tolerance ? `, toleransi ${fmtValue(r.tolerance, r.unit)}` : ''}</p>
        <p className="mt-0.5 text-xs text-slate-600">{[r.area, mode === 'org' && r.pic && `PIC ${r.pic}`, r.direction === 'HIGHER' ? 'makin tinggi makin baik' : 'makin rendah makin baik'].filter(Boolean).join(', ')}</p>
      </td>
      <td className={FORM_CELL}><CellLabel>Sumber</CellLabel><SourceBadge row={r} /></td>
      <td className={`${FORM_CELL} text-right tabular-nums`}><CellLabel>Bobot</CellLabel>{r.weight}%</td>
      <td className={FORM_CELL}><CellLabel>Target</CellLabel><div>{field('target')}{r.targetNow != null && <span className="mt-1 block text-right text-xs tabular-nums text-slate-600">sampai kemarin {fmtValue(r.targetNow, r.unit)}</span>}</div></td>
      <td className={FORM_CELL}><CellLabel>Capaian</CellLabel>{field('actual')}</td>
      <td className={`${FORM_CELL} text-right`}><CellLabel>Nilai</CellLabel>{r.score === null ? <span className="whitespace-nowrap rounded bg-yellow-300 px-1.5 py-0.5 text-xs font-medium text-ink">Belum terisi</span> : <ScoreText v={r.score} />}</td>
      <td className={`${FORM_CELL} text-right tabular-nums text-slate-700 md:pr-8 xl:pr-8`}><CellLabel>Tertimbang</CellLabel>{r.weighted === null ? '–' : r.weighted.toLocaleString('id-ID', { maximumFractionDigits: 2 })}</td>
    </tr>
  );
}

const day = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function Personal({ p }: { p: NonNullable<KpiSheet['personal']>[number] }) {
  const items: [string, string][] = [
    ['Disiplin masuk', p.disciplineIn === null ? 'Belum ada data' : fmtScore(p.disciplineIn)],
    ['Disiplin istirahat', p.disciplineBreak === null ? 'Belum ada data' : fmtScore(p.disciplineBreak)],
    ['Sikap menurut kru (360°)', p.attitude === null ? 'Belum disurvei' : fmtScore(p.attitude)],
    ['Sisa kasbon', p.kasbonRemaining ? fmtValue(p.kasbonRemaining, 'RP') : 'Tidak ada'],
  ];
  return (
    <section aria-label={`Catatan pribadi ${p.fullName}`} className="border-t-2 border-ink px-4 py-5 sm:px-8">
      <h3 className="text-base font-bold text-slate-900">Catatan pribadi {p.fullName}</h3>
      <p className="text-slate-600">Bahan pembinaan, tidak masuk nilai akhir. Periode gaji {day.format(new Date(p.period.start))} sampai {day.format(new Date(p.period.end))}.</p>
      <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-4 md:grid-cols-4">
        {items.map(([k, v]) => <div key={k}><dt className="text-xs text-slate-600">{k}</dt><dd className="text-lg font-semibold tabular-nums text-slate-900">{v}</dd></div>)}
      </dl>
    </section>
  );
}
