'use client';

import React, { Fragment, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { CELL, GradeBadge, HEAD_ROW, fmtScore, type Grade } from './shared';

export type CrewKpiKey = 'tasks' | 'survey' | 'disciplineIn' | 'disciplineBreak' | 'quiz' | 'quran' | 'prayer' | 'training';
export interface CrewKpi {
  parts: { key: CrewKpiKey; weight: number; value: number | null; detail: string }[];
  score: number;
  grade: Grade | null;
  filled: number;
  pays: boolean;
}

export const CREW_LABEL: Record<CrewKpiKey, [string, string]> = {
  tasks: ['Tugas', 'Tugas berfoto'], survey: ['Survei', 'Survei 360°'], disciplineIn: ['Masuk', 'Disiplin masuk'], disciplineBreak: ['Istirahat', 'Disiplin istirahat'],
  quiz: ['Kuis', 'Kuis mingguan'], quran: ["Qur'an", "Al-Qur'an"], prayer: ['Shalat', 'Shalat di jam kerja'], training: ['Pelatihan', 'Kehadiran pelatihan'],
};
const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const tone = (v: number) => (v < 60 ? 'font-semibold text-rose-700' : 'text-slate-900');

interface Row { employee: { id: string; fullName: string; position: string }; incentive: number; crew: CrewKpi }

/** Nilai kru per indikator; klik satu kru untuk melihat asal tiap angka. */
export default function CrewKpiTable({ rows }: { rows: Row[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const sorted = [...rows].sort((a, b) => Number(!!b.crew.grade) - Number(!!a.crew.grade) || b.crew.score - a.crew.score);
  return (
    <table className="w-full text-left tabular-nums">
      <thead>
        <tr className={HEAD_ROW}>
          <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">Kru</th>
          {rows[0].crew.parts.map((p) => (
            <th key={p.key} scope="col" className={`${CELL} text-right font-medium`}>{CREW_LABEL[p.key][0]}<span className="block font-normal">{p.weight}%</span></th>
          ))}
          <th scope="col" className="py-3 pl-2 pr-4 text-right font-medium sm:pr-8">Nilai</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200">
        {sorted.map((r) => {
          const shown = open === r.employee.id;
          return (
            <Fragment key={r.employee.id}>
              <tr className={shown ? 'bg-white' : 'hover:bg-slate-50'}>
                <td className="py-3 pl-4 pr-2 sm:pl-8">
                  <button type="button" aria-expanded={shown} onClick={() => setOpen(shown ? null : r.employee.id)} className="flex items-start gap-1.5 text-left">
                    <ChevronDown className={`mt-0.5 h-4 w-4 shrink-0 transition-transform ${shown ? 'rotate-180' : ''}`} aria-hidden />
                    <span>
                      <span className="block font-semibold text-slate-900">{r.employee.fullName}</span>
                      <span className="block text-xs text-slate-600">{r.employee.position}{r.incentive > 0 ? `, insentif ${rupiah.format(r.incentive)}` : ''}</span>
                    </span>
                  </button>
                </td>
                {r.crew.parts.map((p) => (
                  <td key={p.key} className={`${CELL} text-right`}>{p.value === null ? <span className="text-xs text-slate-600">tidak dihitung</span> : <span className={tone(p.value)}>{Math.round(p.value)}</span>}</td>
                ))}
                <td className="whitespace-nowrap py-3 pl-2 pr-4 text-right sm:pr-8">
                  <span className={`mr-2 text-base font-bold ${r.crew.grade ? 'text-slate-900' : 'text-slate-500'}`}>{fmtScore(r.crew.score)}</span>
                  {r.crew.grade ? <GradeBadge grade={r.crew.grade} /> : <span className="block text-xs text-slate-600">data {r.crew.filled}%</span>}
                </td>
              </tr>
              {shown && (
                <tr className="bg-white">
                  <td colSpan={rows[0].crew.parts.length + 2} className="px-4 pb-5 sm:px-8">
                    <dl className="max-w-4xl divide-y divide-slate-200 border-t border-slate-300">
                      {r.crew.parts.map((p) => (
                        <div key={p.key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-2 sm:grid-cols-[13rem_minmax(0,1fr)_auto]">
                          <dt className="font-medium text-slate-900">{CREW_LABEL[p.key][1]}</dt>
                          <dd className="col-start-1 text-slate-700 sm:col-start-2">{p.detail}</dd>
                          <dd className="col-start-2 row-start-1 text-right font-semibold sm:col-start-3">{p.value === null ? '–' : <span className={tone(p.value)}>{fmtScore(p.value)}</span>}</dd>
                        </div>
                      ))}
                    </dl>
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
