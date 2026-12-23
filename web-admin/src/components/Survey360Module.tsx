'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { runningMonth } from '@/lib/payFilter';
import { todayYmd } from '@/lib/ymd';
import ModulePage from '@/components/ModulePage';
import { outletTint } from '@/components/OutletCard';
import PeriodPicker from '@/components/PeriodPicker';

interface OutletOption {
  id: string;
  name: string;
  payrollCutoffDay: number;
}

interface Result {
  period: { start: string; end: string };
  window: { from: string; to: string };
  questions: { dimension: string; question: string }[];
  rows: {
    employee: { id: string; fullName: string; position: { title: string } };
    responses: number;
    managerResponses: number;
    average: number | null;
    perQuestion: (number | null)[];
    comments: string[];
  }[];
}

const fmtDate = (ymd: string) => new Date(`${ymd}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

/** Hasil survei 360° per cabang dan periode: rata-rata, jumlah penilai, rincian per pertanyaan, masukan anonim. */
export default function Survey360Module() {
  const [outlets, setOutlets] = useState<OutletOption[] | null>(null);
  const [outletId, setOutletId] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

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

  const load = useCallback(() => {
    if (!outletId) return;
    setData(null);
    const [y, m] = month.split('-').map(Number);
    apiFetch<Result>(`/survey360/results?outletId=${outletId}&year=${y}&month=${m}`)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError((e as Error).message));
  }, [outletId, month]);

  useEffect(load, [load]);

  const rated = (data?.rows ?? []).filter((r) => r.average !== null);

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
        </>
      }
      tint={outlet && outletTint(outlet.name)}
      title="Evaluasi 360°"
      subtitle={outlet && `${outlet.name}${data ? `, survei dibuka ${fmtDate(data.window.from)} sampai ${fmtDate(data.window.to)}` : ''}`}
      total={['Rata-rata (skala 5)', rated.length ? (rated.reduce((n, r) => n + r.average!, 0) / rated.length).toLocaleString('id-ID', { maximumFractionDigits: 2 }) : '–']}
      figures={[['Sudah dinilai', data ? rated.length : '–'], ['Belum dinilai', data ? data.rows.length - rated.length : '–']]}
    >
      <p className="max-w-3xl px-4 pt-5 text-slate-700 sm:px-8">
        Kru dan kepala cabang menilai rekan satu cabang dari aplikasi HP, 15 pertanyaan, sekali per periode gaji. Nama penilai
        tidak ditampilkan. Rata-rata dikali 20 menjadi nilai sikap di KPI.
      </p>
      <div className="mt-4 border-t-2 border-ink">
        {error ? (
          <p role="alert" className="alert-error m-4 sm:mx-8">Gagal memuat survei: {error}</p>
        ) : outlets && outlets.length === 0 ? (
          <p className="p-10 text-center text-slate-600">Belum ada cabang aktif.</p>
        ) : !data ? (
          <p className="flex items-center justify-center gap-2 p-10 text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat…
          </p>
        ) : data.rows.length === 0 ? (
          <p className="p-10 text-center text-slate-600">Belum ada karyawan aktif di cabang ini.</p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {data.rows.map((r) => {
              const expanded = open === r.employee.id;
              return (
                <li key={r.employee.id}>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    disabled={r.responses === 0}
                    onClick={() => setOpen(expanded ? null : r.employee.id)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left enabled:hover:bg-slate-50 sm:px-8"
                  >
                    {r.responses ? (
                      expanded ? <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden /> : <ChevronRight className="h-4 w-4 text-slate-500" aria-hidden />
                    ) : (
                      <span className="w-4" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-slate-900">{r.employee.fullName}</span>
                      <span className="block text-xs text-slate-500">{r.employee.position.title}</span>
                    </span>
                    <span className="text-right text-xs text-slate-500">
                      {r.responses ? `${r.responses} penilai${r.managerResponses ? ', termasuk kepala cabang' : ''}` : 'Belum dinilai'}
                    </span>
                    <span className="w-16 text-right text-base font-semibold tabular-nums text-slate-900">
                      {r.average?.toLocaleString('id-ID') ?? '–'}
                    </span>
                  </button>
                  {expanded && (
                    <div className="space-y-3 border-t border-slate-200 bg-slate-50 px-4 py-4 sm:px-8 sm:pl-[3.75rem]">
                      <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                        {data.questions.map((q, i) => (
                          <p key={q.dimension} className="flex justify-between gap-2">
                            <span className="text-slate-700">{q.dimension}</span>
                            <span className={`tabular-nums ${(r.perQuestion[i] ?? 5) < 3 ? 'font-medium text-rose-700' : 'text-slate-900'}`}>
                              {r.perQuestion[i] ?? '–'}
                            </span>
                          </p>
                        ))}
                      </div>
                      {r.comments.length > 0 && (
                        <div>
                          <p className="font-semibold text-slate-900">Masukan anonim</p>
                          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-700">
                            {r.comments.map((c, i) => (
                              <li key={i}>{c}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </ModulePage>
  );
}
