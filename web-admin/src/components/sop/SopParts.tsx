'use client';

import React, { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';

type Day = 'weekday' | 'weekend' | 'holiday';
type Outlet = { id: string; name: string; kind: 'RESTO' | 'KANTOR'; payrollCutoffDay: number; paydayDay: number; breakLimitMins: number } & Record<
  `${Day}${'WorkStart' | 'WorkEnd'}`,
  string
> &
  Record<`${Day}${'Open' | 'Close'}`, string | null>;

const DAYS: [Day, string][] = [['weekday', 'Senin–Jumat'], ['weekend', 'Sabtu–Minggu'], ['holiday', 'Libur nasional']];
const TH = 'border border-slate-300 bg-slate-100 p-2.5 text-left font-semibold text-slate-900';
const TD = 'border border-slate-300 p-2.5 text-slate-900';
const time = (from: string | null, to: string | null) => (from && to ? `${from}–${to}` : 'Belum diisi');
const dayText = (d: number) => (d === 31 ? 'akhir bulan' : `tanggal ${d}`);
const span = (min: number) => [Math.floor(min / 60) && `${Math.floor(min / 60)} jam`, min % 60 && `${min % 60} menit`].filter(Boolean).join(' ') || '-';

/**
 * Jam kerja atau tanggal gaji per outlet, diambil dari menu Cabang saat naskah dibuka,
 * supaya SOP tidak pernah berbeda dengan angka yang dipakai menghitung gaji.
 */
export function OutletTable({ show }: { show: 'work' | 'open' | 'pay' }) {
  const [rows, setRows] = useState<Outlet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    apiFetch<Outlet[]>('/outlets').then(setRows).catch((e) => setError((e as Error).message));
  }, []);

  if (error) return <p role="alert" className="alert-error">Data cabang gagal dimuat: {error}. Jangan cetak naskah ini dulu.</p>;
  if (!rows) return <p className="text-slate-600">Memuat data cabang…</p>;
  const shown = rows.filter((o) => show === 'pay' || o.kind !== 'KANTOR');
  const head = show === 'pay' ? ['Periode yang dihitung', 'Tutup buku', 'Gajian'] : [...DAYS.map(([, l]) => l), ...(show === 'work' ? ['Istirahat'] : [])];
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm" aria-label={{ work: 'Jam kerja per outlet', open: 'Jam buka per outlet', pay: 'Tutup buku dan gajian per outlet' }[show]}>
        <thead>
          <tr>
            <th scope="col" className={TH}>Outlet</th>
            {head.map((h) => <th key={h} scope="col" className={TH}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {shown.map((o) => (
            <tr key={o.id}>
              <th scope="row" className={`${TD} text-left font-semibold`}>{o.name}</th>
              {show === 'pay' ? (
                <>
                  <td className={TD}>{o.payrollCutoffDay === 31 ? 'Tanggal 1 sampai akhir bulan' : `Tanggal ${o.payrollCutoffDay + 1} sampai tanggal ${o.payrollCutoffDay} bulan berikutnya`}</td>
                  <td className={TD}>Setiap {dayText(o.payrollCutoffDay)}</td>
                  <td className={TD}>Setiap {dayText(o.paydayDay)}</td>
                </>
              ) : (
                <>
                  {DAYS.map(([d]) => (
                    <td key={d} className={`${TD} whitespace-nowrap tabular-nums`}>{show === 'work' ? time(o[`${d}WorkStart`], o[`${d}WorkEnd`]) : time(o[`${d}Open`], o[`${d}Close`])}</td>
                  ))}
                  {show === 'work' && <td className={TD}>{span(o.breakLimitMins)}</td>}
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Pengesahan semua SOP: ditandatangani Manager di atas kertas. */
export const Approval = ({ date, revised }: { date: string; revised?: string }) => (
  <section aria-label="Pengesahan" className="flex flex-wrap justify-between gap-6 border-t-2 border-slate-900 pt-4 text-sm text-slate-900">
    <div>
      <p>Ditetapkan di Kota Tebing Tinggi, {date}</p>
      {revised && <p>Direvisi {revised}</p>}
    </div>
    <div className="min-w-[15rem] text-center">
      <p>Disahkan oleh,</p>
      <div className="h-20" />
      <p className="font-bold underline">Arif Gunawan Panggabean</p>
      <p>Manager Barokah Grup</p>
    </div>
  </section>
);

/** Cetak naskah tempat tombol ini berada, tanpa tombol dan tautan lompatnya. */
export function printSop(e: React.MouseEvent<HTMLElement>) {
  const paper = e.currentTarget.closest<HTMLElement>('[data-sop-paper]');
  const w = paper && window.open('', '_blank');
  if (!paper || !w) return;
  const copy = paper.cloneNode(true) as HTMLElement;
  copy.className = 'space-y-6 bg-white font-sans text-slate-900';
  copy.querySelector('a[href^="#sop"]')?.parentElement?.remove();
  copy.querySelector('[data-sop-footer]')?.remove();
  copy.querySelectorAll('button').forEach((b) => b.remove());
  const css = Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).map((n) => (n instanceof HTMLLinkElement ? `<link rel="stylesheet" href="${n.href}">` : n.outerHTML)).join('');
  w.document.write(`<!doctype html><html lang="id" class="${document.documentElement.className}"><head><meta charset="utf-8"><title>${(paper.dataset.title ?? 'SOP Barokah Grup').replace(/[<&]/g, ' ')}</title>${css}<style>@page{size:A4;margin:14mm}body{background:#fff!important;padding:12px;-webkit-print-color-adjust:exact;print-color-adjust:exact}tr,section{break-inside:avoid}</style></head><body>${copy.outerHTML}</body></html>`);
  w.document.close();
  w.addEventListener('load', () => w.print());
}
