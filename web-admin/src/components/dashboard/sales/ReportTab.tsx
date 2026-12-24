'use client';

import React, { useEffect } from 'react';
import { fmtScore } from '@/components/kpi/shared';
import { GRADE_COLOR, num, oneDecimal, parseYmd, useMounted } from '../shared';
import type { TabProps } from './SalesCard';
import { Delta, Dot, FOOT, Shop, Status, dates, pct, short, useSales } from './shared';

interface Report {
  until: string;
  months: string[];
  dayOfMonth: number;
  daysInMonth: number;
  previous: { from: string; to: string };
  outlets: (Shop & {
    months: (number | null)[];
    current: number;
    previous: number | null;
    projection: number;
    attendanceRate: number | null;
    late: number | null;
    kpi: { score: number | null; grade: string | null } | null;
  })[];
}
const monthName = new Intl.DateTimeFormat('id-ID', { month: 'long' });
const COLORS = ['#adbac6', '#6d93b5', '#2a4358'];
const HATCH = 'repeating-linear-gradient(135deg, #2a4358 0 2px, #fafcfd 2px 6px)';

export default function ReportTab({ outlet, onLoaded }: TabProps) {
  const grown = useMounted();
  const { data, error, load } = useSales<Report>('/report');
  useEffect(() => {
    if (data) onLoaded(data.outlets);
  }, [data, onLoaded]);
  if (!data) return <Status error={error} hasData={false} load={load} />;
  const names = data.months.map((m) => monthName.format(parseYmd(`${m}-01`)));
  const rows = (outlet ? data.outlets.filter((o) => o.mris === outlet) : data.outlets).slice().sort((a, b) => b.current - a.current);
  const max = Math.max(1, ...rows.flatMap((o) => [...o.months.map((v) => v ?? 0), o.projection]));
  const both = rows.filter((o) => o.previous !== null);
  const sum = (list: number[]) => list.reduce((n, v) => n + v, 0);
  const to = parseYmd(data.until).getDate();
  const cell = 'whitespace-nowrap px-3 py-2.5 text-right';
  const h = (v: number) => `${grown ? (v / max) * 100 : 0}%`;
  const bar = 'transition-[height] duration-700 ease-out motion-reduce:transition-none';

  return (
    <>
      {error && <Status error={error} hasData load={load} />}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-4 pt-4 sm:px-5">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Omzet bulanan per outlet</h3>
          <p className="text-sm text-slate-600">{names[2]} dihitung sampai {dates(data.until, data.until)}, {data.dayOfMonth} dari {data.daysInMonth} hari.</p>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700" aria-label="Keterangan warna">
          {names.map((n, i) => <li key={n} className="flex items-center gap-1.5"><span aria-hidden className="h-3 w-3 rounded-sm" style={{ background: COLORS[i] }} />{n}</li>)}
          <li className="flex items-center gap-1.5"><span aria-hidden className="h-3 w-3 rounded-sm border border-ink-800" style={{ background: HATCH }} />Perkiraan sampai akhir bulan</li>
        </ul>
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 px-4 py-5 sm:grid-cols-3 sm:px-5 lg:grid-cols-6">
        {rows.map((o) => (
          <li key={o.mris}>
            <div className="flex h-40 items-end gap-1 border-b border-slate-400" role="img" aria-label={`${o.name}: ${names.map((n, i) => `${n} ${o.months[i] === null ? 'belum ada data' : short(o.months[i]!)}`).join(', ')}, perkiraan ${names[2]} ${short(o.projection)}`}>
              {[0, 1].map((i) => <span key={i} title={`${names[i]}: ${o.months[i] === null ? 'belum ada data' : short(o.months[i]!)}`} className={`flex-1 rounded-t ${bar}`} style={{ height: h(o.months[i] ?? 0), background: COLORS[i] }} />)}
              <span title={`${names[2]}: ${short(o.current)}, perkiraan ${short(o.projection)}`} className={`relative flex-1 overflow-hidden rounded-t border border-b-0 border-ink-800 ${bar}`} style={{ height: h(o.projection), background: HATCH }}>
                <span className="absolute inset-x-0 bottom-0" style={{ height: `${o.projection ? (o.current / o.projection) * 100 : 0}%`, background: COLORS[2] }} />
              </span>
            </div>
            <p className="mt-2 text-sm font-medium leading-snug text-slate-900">{o.name}</p>
            <p className="text-sm tabular-nums text-slate-600">{short(o.current)}</p>
          </li>
        ))}
      </ul>
      <div className="overflow-x-auto border-t border-slate-200">
        <table className="w-full min-w-[54rem] text-sm tabular-nums">
          <thead className="table-head">
            <tr>
              <th scope="col" className="px-4 py-2 text-left font-medium sm:px-5">Rapor {names[2]}</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Omzet 1–{to} {names[2].slice(0, 3)}</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Dari {dates(data.previous.from, data.previous.to)}</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Perkiraan akhir bulan</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Kehadiran</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Telat</th>
              <th scope="col" className="px-4 py-2 text-right font-medium sm:px-5">KPI outlet</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-900">
            {rows.map((o) => (
              <tr key={o.mris}>
                <th scope="row" className="px-4 py-2.5 text-left font-medium sm:px-5"><Dot name={o.name} />{o.name}</th>
                <td className={`${cell} font-semibold`}>{short(o.current)}</td>
                <td className={cell}><Delta value={pct(o.current, o.previous)} /></td>
                <td className={cell}>{short(o.projection)}</td>
                <td className={cell}>{o.attendanceRate === null ? 'belum ada' : `${oneDecimal.format(o.attendanceRate)}%`}</td>
                <td className={cell}>{o.late === null || o.attendanceRate === null ? 'belum ada' : `${num.format(o.late)} kali`}</td>
                <td className={`${cell} px-4 sm:px-5`}>
                  {o.kpi?.score == null ? 'belum ada' : !o.kpi.grade ? 'belum lengkap' : <>{fmtScore(o.kpi.score)}{o.kpi.grade && <span className="ml-2 inline-block min-w-6 rounded px-1.5 text-center font-semibold text-white" style={{ background: GRADE_COLOR[o.kpi.grade] }}>{o.kpi.grade}</span>}</>}
                </td>
              </tr>
            ))}
          </tbody>
          {rows.length > 1 && (
            <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
              <tr>
                <th scope="row" className="px-4 py-2.5 text-left sm:px-5">Semua outlet</th>
                <td className={cell}>{short(sum(rows.map((o) => o.current)))}</td>
                <td className={cell}><Delta value={pct(sum(both.map((o) => o.current)), sum(both.map((o) => o.previous!)))} /></td>
                <td className={cell}>{short(sum(rows.map((o) => o.projection)))}</td>
                <td className={cell} />
                <td className={cell}>{num.format(sum(rows.map((o) => o.late ?? 0)))} kali</td>
                <td className={cell} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className={FOOT}>Omzet dari MRIS, hanya hari yang sudah tutup. Kehadiran, telat, dan KPI dari HRIS.{rows.some((o) => !o.outletId) && ` Belum cocok dengan nama cabang di HRIS: ${rows.filter((o) => !o.outletId).map((o) => o.name).join(', ')}.`}</p>
    </>
  );
}
