'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { runningMonth } from '@/lib/payFilter';
import { todayYmd } from '@/lib/ymd';
import ModulePage from '@/components/ModulePage';
import { outletTint } from '@/components/OutletCard';
import PeriodPicker, { monthName } from '@/components/PeriodPicker';
import { CELL, GradeBadge, HEAD_ROW, type Grade } from '@/components/kpi/shared';
import CrewKpiTable, { type CrewKpi } from '@/components/kpi/CrewKpiTable';

interface OutletOption {
  id: string;
  name: string;
  payrollCutoffDay: number;
}

interface KpiRow {
  employee: { id: string; fullName: string; position: string };
  daysPresent: number;
  absentDays: number;
  incentive: number;
  kpi: {
    disciplineIn: number | null;
    disciplineBreak: number | null;
    attitude: number | null;
    kasbon: number;
    score: number;
    grade: Grade | null;
    complete: boolean;
    /** Rumus baru; null bila periode ini masih memakai rumus lama */
    crew: CrewKpi | null;
  };
}

interface KpiList {
  outlet: { id: string; name: string };
  period: { start: string; end: string };
  incentiveGradeA: number;
  /** Kepala Cabang: dinilai lewat scorecard, tidak ada di daftar kru */
  heads: string[];
  rows: KpiRow[];
}

const GRADE: Record<Grade, string> = { A: 'Sangat baik', B: 'Baik', C: 'Perlu pembinaan', D: 'Kurang' };
const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const PARTS: [string, 'disciplineIn' | 'disciplineBreak' | 'attitude' | 'kasbon'][] = [
  ['Disiplin masuk', 'disciplineIn'], ['Istirahat', 'disciplineBreak'], ['Sikap (360°)', 'attitude'], ['Kasbon', 'kasbon'],
];

function Value({ v }: { v: number | null }) {
  if (v === null) return <span className="text-slate-500">–</span>;
  return <span className={v >= 90 ? 'text-slate-900' : v >= 70 ? 'text-amber-800' : 'text-rose-700'}>{v.toLocaleString('id-ID')}</span>;
}

/** KPI kru dihitung dari data asli dengan rumus dan periode yang sama dengan penggajian. */
export default function KpiModule() {
  const [outlets, setOutlets] = useState<OutletOption[] | null>(null);
  const [outletId, setOutletId] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [data, setData] = useState<KpiList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch<OutletOption[]>('/outlets')
      .then((o) => {
        setOutlets(o);
        setOutletId(o[0]?.id ?? '');
      })
      .catch((e) => setError((e as Error).message));
  }, []);

  const outlet = outlets?.find((o) => o.id === outletId);
  const cutoff = outlet?.payrollCutoffDay ?? 31;
  const running = runningMonth(todayYmd(), cutoff);
  const month = picked ?? running;

  const load = useCallback(async () => {
    if (!outletId) return;
    setLoading(true);
    try {
      const [y, m] = month.split('-').map(Number);
      setData(await apiFetch<KpiList>(`/kpi?outletId=${outletId}&year=${y}&month=${m}`));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [outletId, month]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = data?.rows ?? [];
  const crewRows = rows.flatMap((r) => (r.kpi.crew ? [{ ...r, crew: r.kpi.crew }] : []));
  const trial = crewRows.length > 0 && !crewRows[0].crew.pays;
  const count = (g: Grade | null) => (data ? rows.filter((r) => (r.kpi.crew ?? r.kpi).grade === g).length : '–');
  const missing = (r: KpiRow) =>
    `Belum lengkap: ${[r.kpi.disciplineIn === null && 'belum ada hari masuk', r.kpi.attitude === null && 'belum dinilai di survei'].filter(Boolean).join(', ')}`;
  const verdict = (r: KpiRow) =>
    r.kpi.grade ? <span className="inline-flex items-center gap-2"><GradeBadge grade={r.kpi.grade} /> {GRADE[r.kpi.grade]}</span> : <span className="text-xs text-slate-600">{missing(r)}</span>;

  return (
    <ModulePage
      bar={
        <>
          <PeriodPicker value={month} running={outlet ? running : null} cutoff={cutoff} onChange={setPicked} />
          {outlets && outlets.length > 1 && (
            <select aria-label="Outlet" value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input font-medium sm:w-auto sm:min-w-[20rem]">
              {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          )}
          <button type="button" onClick={load} disabled={loading} aria-label="Muat ulang" title="Muat ulang" className="btn btn-secondary hidden shrink-0 px-0 sm:ml-auto sm:inline-flex sm:w-10">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden />
          </button>
        </>
      }
      tint={outlet && outletTint(outlet.name)}
      title="KPI kru"
      subtitle={outlet && `${outlet.name}, gaji ${monthName(month)}`}
      total={['Insentif prestasi', data ? rupiah.format(rows.reduce((n, r) => n + r.incentive, 0)) : '–']}
      figures={[['Kru dinilai', data ? rows.length : '–'], ['Nilai A', count('A')], ['Nilai B', count('B')], ['Nilai C', count('C')], ['Nilai D', count('D')], ['Belum lengkap', count(null)]]}
    >
      {error ? (
        <p role="alert" className="alert-error m-4 sm:mx-8">Gagal memuat KPI: {error}</p>
      ) : outlets && outlets.length === 0 ? (
        <p className="p-10 text-center text-slate-600">Belum ada cabang aktif.</p>
      ) : !data ? (
        <p className="flex items-center justify-center gap-2 p-10 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Menghitung KPI…</p>
      ) : rows.length === 0 ? (
        <p className="p-10 text-center text-slate-600">Belum ada karyawan di cabang ini untuk periode tersebut.</p>
      ) : (
        <>
        {data.heads.length > 0 && <p className="bg-sky-100 px-4 py-3 text-ink sm:px-8">{data.heads.join(', ')} tidak ada di daftar ini. Kepala cabang dinilai dari hasil outlet di tab Kepala Cabang.</p>}
        {trial && <p className="bg-yellow-300 px-4 py-3 font-medium text-ink sm:px-8">Masa percobaan: nilai di bawah memakai rumus baru, tetapi insentif periode ini masih dihitung dengan rumus lama.</p>}
        {crewRows.length > 0 ? <CrewKpiTable rows={crewRows} /> : (
        <table className="w-full text-left tabular-nums">
          <thead>
            <tr className={HEAD_ROW}>
              <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">Karyawan</th>
              {PARTS.map(([label]) => <th key={label} scope="col" className={`${CELL} text-right font-medium`}>{label}</th>)}
              <th scope="col" className={`${CELL} font-medium`}>Nilai</th>
              <th scope="col" className={`${CELL} text-right font-medium`}>Insentif</th>
              <th scope="col" className="py-3 pl-2 pr-4 text-right font-medium sm:pr-8">Skor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((r) => (
              <tr key={r.employee.id} className="align-top hover:bg-slate-50">
                <td className="py-3 pl-4 pr-2 sm:pl-8">
                  <p className="font-semibold text-slate-900">{r.employee.fullName}</p>
                  <p className="text-xs text-slate-600">{r.daysPresent} hari masuk{r.absentDays ? `, ${r.absentDays} mangkir` : ''}</p>
                  <div className="mt-2 space-y-1 md:hidden">
                    <dl className="grid grid-cols-2 gap-x-4 text-xs">
                      {PARTS.map(([label, key]) => <div key={key} className="flex justify-between gap-2"><dt className="text-slate-600">{label}</dt><dd><Value v={r.kpi[key]} /></dd></div>)}
                    </dl>
                    <p>{verdict(r)}</p>
                    {r.incentive > 0 && <p className="font-medium text-emerald-800">Insentif {rupiah.format(r.incentive)}</p>}
                  </div>
                </td>
                {PARTS.map(([label, key]) => <td key={label} className={`${CELL} text-right`}><Value v={r.kpi[key]} /></td>)}
                <td className={CELL}>{verdict(r)}</td>
                <td className={`${CELL} text-right ${r.incentive ? 'font-medium text-emerald-800' : 'text-slate-500'}`}>{r.incentive ? rupiah.format(r.incentive) : '-'}</td>
                <td className={`py-3 pl-2 pr-4 text-right text-base font-bold sm:pr-8 ${r.kpi.grade ? 'text-slate-900' : 'text-slate-500'}`}>{r.kpi.score.toLocaleString('id-ID')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        )}
        </>
      )}
      {crewRows.length > 0 ? (
        <p className="border-t border-slate-200 px-4 py-4 text-xs leading-relaxed text-slate-600 sm:px-8">
          Indikator yang tidak dihitung bobotnya dibagi ke indikator lain. Nilai huruf muncul bila minimal 70% bobot terisi.
          Nilai A (90 ke atas) mendapat insentif {data ? rupiah.format(data.incentiveGradeA) : ''}. Klik nama kru untuk melihat asal nilainya.
        </p>
      ) : (
      <p className="border-t border-slate-200 px-4 py-4 text-xs leading-relaxed text-slate-600 sm:px-8">
        Skor = disiplin masuk 30% (hari tepat waktu ÷ hari masuk + mangkir) + disiplin istirahat 25% (hari istirahat sesuai batas) + sikap 35%
        (survei 360°) + bebas kasbon 10%. Komponen tanpa data tidak dihitung dan bobotnya dibagi ulang. Nilai A (≥ 90) dengan data disiplin dan
        survei lengkap mendapat insentif {data ? rupiah.format(data.incentiveGradeA) : ''} di gaji periode yang sama.
      </p>
      )}
    </ModulePage>
  );
}
