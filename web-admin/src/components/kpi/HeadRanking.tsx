'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Target } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import Dialog from '@/components/Dialog';
import ModulePage from '@/components/ModulePage';
import KpiSheetPanel from './KpiSheetPanel';
import type { HeadBrief, KpiSummaryData } from './KpiSummary';
import { CELL, GradeBadge, HEAD_ROW, INCOMPLETE, MIN_FILLED, MONTHS, MonthPicker, SCALE_NOTE, ScoreText, fmtScore, fmtValue, parseValue, useMonth } from './shared';

const FILLERS = ['SUPER_ADMIN', 'HR_ADMIN', 'FINANCE_ADMIN', 'AREA_MANAGER'];

/** Tab Kepala Cabang: peringkat dari hasil outlet, lalu scorecard per orang. Kepala Cabang langsung ke scorecard miliknya. */
export default function HeadRanking({ role, showToast }: { role?: string; showToast: (m: string) => void }) {
  const initial = useMonth();
  const [year, setYear] = useState(initial.year);
  const [month, setMonth] = useState(initial.month);
  const [data, setData] = useState<KpiSummaryData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [targets, setTargets] = useState(false);
  const own = role === 'STORE_MANAGER';

  const load = useCallback(async () => {
    setData(null);
    try {
      setData(await apiFetch<KpiSummaryData>(`/kpi-scorecards/summary?year=${year}&month=${month}`));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [year, month]);
  useEffect(() => { if (!own && !picked) load(); }, [own, picked, load]);

  const go = (y: number, m: number) => { setYear(y); setMonth(m); };
  if (own) return <KpiSheetPanel mode="outlet" showToast={showToast} />;
  if (picked) return <KpiSheetPanel key={picked} mode="outlet" outletId={picked} at={{ year, month }} onMonth={go} onBack={() => setPicked(null)} showToast={showToast} />;

  const rows = data?.outlets ?? [];
  const areas = rows[0]?.areas ?? [];
  const omzetNote = rows.length > 0 && rows.every((r) => r.omzet && r.omzet.actual === null) ? rows[0].omzet?.note : null;

  return (
    <ModulePage
      bar={
        <>
          <MonthPicker year={year} month={month} onChange={go} />
          {FILLERS.includes(role ?? '') && (
            <button type="button" disabled={!data || rows.length === 0} onClick={() => setTargets(true)} className="btn btn-dark sm:ml-auto"><Target className="h-4 w-4" aria-hidden /> Atur target omzet</button>
          )}
        </>
      }
      title="Penilaian Kepala Cabang"
      subtitle={`${MONTHS[month - 1]} ${year}, dinilai dari hasil outlet`}
      total={['Rata-rata nilai', data ? fmtScore(data.outletAverage) : '–']}
      figures={[
        ['Kepala cabang', data ? rows.filter((r) => r.manager).length : '–'],
        ['Sudah bisa diberi nilai', data ? `${rows.filter((r) => r.grade).length} dari ${rows.length}` : '–'],
        ['Target omzet diisi', data ? `${rows.filter((r) => r.omzet?.target != null).length} dari ${rows.length}` : '–'],
      ]}
    >
      {error ? (
        <p role="alert" className="alert-error m-4 sm:mx-8">Gagal memuat penilaian: {error}</p>
      ) : !data ? (
        <p className="flex items-center justify-center gap-2 p-10 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Menghitung nilai…</p>
      ) : rows.length === 0 ? (
        <p className="p-10 text-center text-slate-600">Belum ada cabang resto aktif.</p>
      ) : (
        <>
          {omzetNote && <p role="status" className="bg-yellow-300 px-4 py-3 font-medium text-ink sm:px-8">Omzet belum terbaca. {omzetNote}.</p>}
          <table className="w-full text-left tabular-nums">
            <thead>
              <tr className={HEAD_ROW}>
                <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">Kepala cabang</th>
                {areas.map((a) => <th key={a.area} scope="col" className={`${CELL} text-right font-medium`}>{a.area === 'Governance' ? 'Laporan' : a.area}<span className="block">{a.weight.toLocaleString('id-ID')}%</span></th>)}
                <th scope="col" className={`${CELL} text-right font-medium`}>Data terisi</th>
                <th scope="col" className="py-3 pl-2 pr-4 text-right font-medium sm:pr-8">Nilai</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((r, i) => (
                <tr key={r.scopeId} className="hover:bg-slate-50">
                  <td className="py-3 pl-4 pr-2 sm:pl-8">
                    <button type="button" onClick={() => setPicked(r.scopeId)} className="flex min-h-11 w-full items-start gap-3 text-left">
                      <span className="w-5 shrink-0 text-right font-semibold text-slate-600">{r.grade ? i + 1 : ''}</span>
                      <span>
                        <span className="block font-semibold text-slate-900 underline-offset-2 hover:underline">{r.manager ?? 'Belum ada kepala cabang'}</span>
                        <span className="block text-xs text-slate-600">{r.name}</span>
                        <span className="block text-xs text-slate-600 md:hidden">Data terisi {r.filledWeight.toLocaleString('id-ID')}%</span>
                      </span>
                    </button>
                  </td>
                  {areas.map(({ area }) => {
                    const v = r.areas.find((a) => a.area === area)?.score ?? null;
                    return <td key={area} className={`${CELL} text-right`}>{v === null ? <span className="text-xs text-slate-600">belum diisi</span> : <ScoreText v={v} />}</td>;
                  })}
                  <td className={`${CELL} text-right`}>{r.filledWeight.toLocaleString('id-ID')}%</td>
                  <td className="whitespace-nowrap py-3 pl-2 pr-4 text-right sm:pr-8">{r.grade ? <><ScoreText v={r.score} className="text-lg" /> <GradeBadge grade={r.grade} /></> : INCOMPLETE}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-slate-200 px-4 py-4 text-xs leading-relaxed text-slate-600 sm:px-8">
            Klik nama untuk melihat semua indikatornya. Nilai dan peringkat diberikan bila data terisi minimal {MIN_FILLED}% bobot. Omzet diambil otomatis dari MRIS; bulan
            berjalan dibandingkan dengan target sampai kemarin, bukan target sebulan penuh. {SCALE_NOTE}
          </p>
        </>
      )}
      {targets && data && <TargetDialog rows={rows} year={data.year} month={data.month} onClose={() => setTargets(false)} onSaved={() => { setTargets(false); showToast('Target omzet tersimpan'); load(); }} />}
    </ModulePage>
  );
}

function TargetDialog({ rows, year, month, onClose, onSaved }: { rows: HeadBrief[]; year: number; month: number; onClose: () => void; onSaved: () => void }) {
  const list = [...rows].sort((a, b) => a.name.localeCompare(b.name, 'id'));
  const [text, setText] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.scopeId, fmtValue(r.omzet?.target ?? null, 'RP')])));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const targets = [];
    for (const r of list) {
      if (r.status !== 'DRAFT') continue;
      const target = parseValue(text[r.scopeId] ?? '');
      if (target !== null && !(target >= 1)) return setError(`Target ${r.name} harus angka lebih dari 0`);
      targets.push({ outletId: r.scopeId, target });
    }
    setBusy(true);
    try {
      await apiFetch('/kpi-scorecards/omzet-targets', { method: 'PUT', body: JSON.stringify({ year, month, targets }) });
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Target omzet ${MONTHS[month - 1]} ${year}`} onClose={onClose} wide>
      <form onSubmit={save} className="space-y-4">
        <p className="text-slate-700">Isi target sebulan penuh untuk tiap outlet. Kosongkan bila belum ada target.</p>
        <ul className="divide-y divide-slate-200 border-y border-slate-200">
          {list.map((r) => (
            <li key={r.scopeId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
              <label htmlFor={`target-${r.scopeId}`} className="min-w-0 flex-1 basis-56">
                <span className="block font-semibold text-slate-900">{r.name}</span>
                <span className="block text-xs text-slate-600">
                  {r.status !== 'DRAFT' ? 'Scorecard sudah dikunci' : r.omzet?.actual != null ? `Omzet bulan ini ${fmtValue(r.omzet.actual, 'RP')}` : r.omzet?.note ?? r.manager}
                </span>
              </label>
              <input id={`target-${r.scopeId}`} inputMode="numeric" disabled={r.status !== 'DRAFT'} value={text[r.scopeId] ?? ''} placeholder="mis. 400.000.000"
                onChange={(e) => setText((t) => ({ ...t, [r.scopeId]: e.target.value }))}
                onBlur={() => setText((t) => { const v = parseValue(t[r.scopeId] ?? ''); return v === null || Number.isNaN(v) ? t : { ...t, [r.scopeId]: fmtValue(v, 'RP') }; })}
                className="input w-full text-right tabular-nums sm:w-52" />
            </li>
          ))}
        </ul>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">Batal</button>
          <button type="submit" disabled={busy} className="btn btn-dark">{busy ? 'Menyimpan…' : 'Simpan target'}</button>
        </div>
      </form>
    </Dialog>
  );
}
