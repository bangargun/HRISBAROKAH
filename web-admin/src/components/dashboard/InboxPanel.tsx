'use client';

import React from 'react';
import { ArrowRight, ChevronRight, Loader2 } from 'lucide-react';
import type { Inbox } from '@/lib/inbox';
import { AdminRequest, AdminRequestsStore, REQUEST_STATUS_LABEL, REQUEST_TYPE_LABEL, actionFor } from '@/lib/requests';
import { dayMonth, initials, num, rupiah } from './shared';

const SHOWN = 5;
const relative = new Intl.RelativeTimeFormat('id-ID', { numeric: 'auto' });

function age(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return 'baru saja';
  if (mins < 60) return relative.format(-mins, 'minute');
  if (mins < 1440) return relative.format(-Math.floor(mins / 60), 'hour');
  return relative.format(-Math.floor(mins / 1440), 'day');
}

function detail(r: AdminRequest) {
  if (r.kasbonLoan) return rupiah.format(Number(r.kasbonLoan.amount));
  if (!r.startDate) return '';
  const start = dayMonth.format(new Date(r.startDate));
  return r.totalDays && r.totalDays > 1 ? `${start}, ${r.totalDays} hari` : start;
}

/** Kotak masuk: pengajuan yang menunggu keputusan akun ini. Tiap baris membuka pengajuannya di Persetujuan. */
export default function InboxPanel({ store, inbox, role, onOpen }: { store: AdminRequestsStore; inbox: Inbox; role?: string; onOpen: (id: string | null) => void }) {
  const { awaiting, unread } = inbox;
  const first = store.loading && store.requests.length === 0;
  const types = Array.from(new Set(awaiting.map((r) => r.type))).map((t) => ({ t, n: awaiting.filter((r) => r.type === t).length }));
  return (
    <section className="card grid overflow-hidden lg:grid-cols-[17rem_minmax(0,1fr)]" aria-labelledby="dash-inbox">
      <div className="flex flex-col bg-ink-800 p-4 text-white sm:p-5">
        <h2 id="dash-inbox" className="flex items-center justify-between gap-2 text-base font-semibold">
          Kotak masuk
          {unread.size > 0 && <span className="rounded-full bg-brand-400 px-2.5 py-0.5 text-xs font-semibold text-ink">{num.format(unread.size)} baru</span>}
        </h2>
        <p className="mt-3 flex items-baseline gap-2">
          <span className="text-5xl font-semibold leading-none">{first ? '–' : num.format(awaiting.length)}</span>
          <span className="text-sm text-slate-300">belum diselesaikan</span>
        </p>
        {types.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300 lg:block lg:space-y-1">
            {types.map(({ t, n }) => (
              <li key={t} className="flex justify-between gap-2"><span>{REQUEST_TYPE_LABEL[t]}</span><span className="font-semibold tabular-nums text-white">{num.format(n)}</span></li>
            ))}
          </ul>
        )}
        <div className="mt-auto pt-4">
          <button type="button" onClick={() => onOpen(null)} className="btn btn-primary min-h-11 w-full sm:min-h-9">
            Buka Persetujuan <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
      {first ? (
        <p className="flex items-center gap-2 p-5 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat pengajuan</p>
      ) : store.error && store.requests.length === 0 ? (
        <p role="alert" className="p-5 text-sm text-rose-800">{store.error}</p>
      ) : awaiting.length === 0 ? (
        <p className="self-center p-5 text-sm text-slate-600">Semua pengajuan sudah diselesaikan. Yang baru masuk akan muncul di sini.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {awaiting.slice(0, SHOWN).map((r) => {
            const fresh = unread.has(r.id);
            return (
              <li key={r.id}>
                <button type="button" onClick={() => onOpen(r.id)} className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors hover:bg-slate-100 sm:px-5 ${fresh ? 'bg-brand-50' : ''}`}>
                  <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${fresh ? 'bg-brand-500' : ''}`} />
                  <span aria-hidden className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink-700 text-xs font-semibold text-white sm:flex">{initials(r.employee.fullName)}</span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-slate-900 ${fresh ? 'font-semibold' : 'font-medium'}`}>
                      {r.employee.fullName}{fresh && <span className="sr-only"> (baru)</span>}
                    </span>
                    <span className="block truncate text-xs text-slate-600">{r.employee.outlet.name}</span>
                  </span>
                  <span className="min-w-0 shrink-0 text-right">
                    <span className="block text-slate-900">{REQUEST_TYPE_LABEL[r.type]}<span className="hidden sm:inline">, {detail(r)}</span></span>
                    <span className="block text-xs text-slate-600">
                      <span className="hidden sm:inline">{actionFor(r, role) === 'disburse' ? 'Siap dicairkan' : REQUEST_STATUS_LABEL[r.status]} · </span>{age(r.createdAt)}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                </button>
              </li>
            );
          })}
          {awaiting.length > SHOWN && (
            <li>
              <button type="button" onClick={() => onOpen(null)} className="min-h-11 w-full px-4 text-left text-sm font-medium text-brand-700 hover:underline sm:px-5">
                {num.format(awaiting.length - SHOWN)} pengajuan lainnya
              </button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
