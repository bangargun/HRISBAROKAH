'use client';

import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { LINK, OnOpen, Panel, dayMonth, parseYmd, weekdayDate, ymd } from './shared';

type Kind = 'TRAINING' | 'QUIZ' | 'COACHING' | 'HOLIDAY';
interface CalendarEvent { id: string; kind: Kind; title: string; start: string; end: string; detail: string; done: boolean }

const KINDS: Record<Kind, { label: string; dot: string; chip: string; menu?: [string, string?] }> = {
  TRAINING: { label: 'Pelatihan', dot: 'bg-[#3f74b5]', chip: 'bg-sky-100 text-sky-900', menu: ['development', 'training-schedules'] },
  QUIZ: { label: 'Kuis', dot: 'bg-brand-500', chip: 'bg-brand-100 text-brand-900', menu: ['development', 'weekly-quizzes'] },
  COACHING: { label: 'Pendampingan', dot: 'bg-violet-800', chip: 'bg-violet-100 text-violet-900', menu: ['coaching'] },
  HOLIDAY: { label: 'Hari libur', dot: 'bg-rose-600', chip: 'bg-rose-100 text-rose-900' },
};
const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const monthTitle = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' });
const fullDate = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });

/** Kalender bulan: pelatihan, masa kuis, pendampingan, dan hari libur; klik tanggal untuk rinciannya. */
export default function CalendarPanel({ outletId, onOpen, className }: { outletId: string; onOpen: OnOpen; className?: string }) {
  const today = ymd(new Date());
  const [first, setFirst] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [picked, setPicked] = useState<string | null>(null);
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const lead = (first.getDay() + 6) % 7; // pekan mulai Senin
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((lead + length) / 7) * 7 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i - lead + 1));
  const from = ymd(cells[0]);
  const to = ymd(cells[cells.length - 1]);
  const monthFrom = ymd(first);
  const monthTo = ymd(new Date(first.getFullYear(), first.getMonth(), length));

  useEffect(() => {
    let live = true;
    setEvents(null);
    setError(null);
    apiFetch<CalendarEvent[]>(`/dashboard/calendar?from=${from}&to=${to}${outletId ? `&outletId=${outletId}` : ''}`)
      .then((list) => live && setEvents(list))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [from, to, outletId, attempt]);

  const move = (n: number) => {
    setPicked(null);
    setFirst(new Date(first.getFullYear(), first.getMonth() + n, 1));
  };
  const on = (d: string) => (events ?? []).filter((e) => e.start <= d && e.end >= d);
  // Bulan berjalan: yang masih akan datang; bulan lain: seluruh isinya
  const listFrom = monthFrom <= today && today <= monthTo ? today : monthFrom;
  const listed = picked ? on(picked) : (events ?? []).filter((e) => e.end >= listFrom && e.start <= monthTo);
  const nav = 'inline-flex h-11 w-11 items-center justify-center rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100 sm:h-9 sm:w-9';

  return (
    <Panel
      id="dash-training"
      title={monthTitle.format(first)}
      note="Pelatihan, kuis, pendampingan, dan hari libur. Klik tanggal untuk rinciannya."
      className={className}
      action={
        <div className="flex items-center gap-2">
          {monthFrom !== `${today.slice(0, 7)}-01` && (
            <button type="button" onClick={() => { setPicked(null); setFirst(new Date(new Date().getFullYear(), new Date().getMonth(), 1)); }} className={LINK}>Bulan ini</button>
          )}
          <button type="button" onClick={() => move(-1)} aria-label="Bulan sebelumnya" className={nav}><ChevronLeft className="h-4 w-4" aria-hidden /></button>
          <button type="button" onClick={() => move(1)} aria-label="Bulan berikutnya" className={nav}><ChevronRight className="h-4 w-4" aria-hidden /></button>
        </div>
      }
    >
      {error ? (
        <p role="alert" className="px-4 pb-5 text-sm text-rose-800 sm:px-5">
          Kalender gagal dimuat: {error} <button type="button" onClick={() => setAttempt((n) => n + 1)} className="link">Coba lagi</button>
        </p>
      ) : (
        <div className="grid gap-5 px-4 pb-5 pt-1 sm:px-5 xl:grid-cols-[minmax(0,1fr)_17rem]">
          <div aria-busy={!events} className={events ? '' : 'animate-pulse'}>
            <div className="grid grid-cols-7 pb-1 text-center text-xs font-medium text-slate-600" aria-hidden>{DAYS.map((d) => <span key={d}>{d}</span>)}</div>
            <div className="grid grid-cols-7 gap-px overflow-hidden rounded-md border border-slate-200 bg-slate-200">
              {cells.map((c) => {
                const d = ymd(c);
                const list = on(d);
                const outside = d < monthFrom || d > monthTo;
                // Nama kuis cukup di hari pertama dan batasnya; hari di antaranya hanya garis
                const named = list.filter((e) => e.kind !== 'QUIZ' || e.end === d || e.start === d);
                const running = list.length > named.length;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setPicked(picked === d ? null : d)}
                    aria-pressed={picked === d}
                    aria-label={`${fullDate.format(c)}, ${list.length ? list.map((e) => `${KINDS[e.kind].label} ${e.title}`).join(', ') : 'tidak ada jadwal'}`}
                    className={`relative flex h-12 min-w-0 flex-col items-stretch p-1 text-left hover:bg-slate-100 sm:h-[4.75rem] ${outside ? 'bg-slate-50' : 'bg-white'} ${picked === d ? 'z-10 ring-2 ring-brand-500' : ''}`}
                  >
                    <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs tabular-nums ${d === today ? 'bg-brand-400 font-semibold text-ink' : outside ? 'text-slate-500' : list.some((e) => e.kind === 'HOLIDAY') || c.getDay() === 0 ? 'text-rose-700' : 'text-slate-900'}`}>{c.getDate()}</span>
                    <span className="mt-auto flex justify-center gap-0.5 sm:hidden" aria-hidden>
                      {list.slice(0, 4).map((e) => <span key={e.id} className={`h-1.5 w-1.5 rounded-full ${KINDS[e.kind].dot}`} />)}
                    </span>
                    <span className="mt-0.5 hidden space-y-0.5 sm:block" aria-hidden>
                      {named.slice(0, named.length > 2 ? 1 : 2).map((e) => (
                        <span key={e.id} className={`block truncate rounded px-1 text-[11px] leading-4 ${KINDS[e.kind].chip}`}>
                          {e.kind === 'QUIZ' && (e.end === d ? 'Batas: ' : 'Mulai: ')}{e.title}
                        </span>
                      ))}
                      {named.length > 2 && <span className="block px-1 text-[11px] leading-4 text-slate-700">+{named.length - 1} lagi</span>}
                    </span>
                    {running && <span aria-hidden className="absolute inset-x-0 bottom-0 hidden h-1 bg-brand-300 sm:block" />}
                  </button>
                );
              })}
            </div>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700" aria-label="Keterangan warna">
              {(Object.keys(KINDS) as Kind[]).map((k) => (
                <li key={k} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${KINDS[k].dot}`} aria-hidden />{KINDS[k].label}</li>
              ))}
            </ul>
          </div>
          <div aria-live="polite">
            <h3 className="text-sm font-semibold text-slate-900">{picked ? fullDate.format(parseYmd(picked)) : listFrom === today ? 'Mendatang bulan ini' : 'Jadwal bulan ini'}</h3>
            {!events ? (
              <p className="mt-2 text-sm text-slate-600">Memuat jadwal</p>
            ) : listed.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">
                Tidak ada jadwal.{' '}
                {onOpen && <button type="button" onClick={() => onOpen('development', 'training-schedules')} className="link">Buat jadwal pelatihan</button>}
              </p>
            ) : (
              <ul className="mt-2 max-h-[26rem] space-y-1 overflow-y-auto">
                {listed.map((e) => {
                  const k = KINDS[e.kind];
                  const body = (
                    <>
                      <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-sm ${k.dot}`} />
                      <span className="min-w-0">
                        <span className="block text-xs text-slate-600">
                          {k.label}, {e.start === e.end ? weekdayDate.format(parseYmd(e.start)) : `${dayMonth.format(parseYmd(e.start))} s.d. ${dayMonth.format(parseYmd(e.end))}`}{e.done && ' (selesai)'}
                        </span>
                        <span className="block font-medium text-slate-900">{e.title}</span>
                        {e.kind !== 'HOLIDAY' && <span className="block text-xs text-slate-600">{e.detail}</span>}
                      </span>
                    </>
                  );
                  const cls = 'flex w-full gap-2.5 rounded-md p-2 text-left text-sm';
                  return <li key={e.id}>{k.menu && onOpen ? <button type="button" onClick={() => onOpen(...k.menu!)} className={`${cls} hover:bg-slate-100`}>{body}</button> : <div className={cls}>{body}</div>}</li>;
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}
