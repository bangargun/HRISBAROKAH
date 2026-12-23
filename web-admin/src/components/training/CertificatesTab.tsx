'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Printer, Search } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import ModulePage from '@/components/ModulePage';
import { outletTint } from '@/components/OutletCard';
import { CELL, HEAD_ROW } from '@/components/kpi/shared';
import { CATEGORY_LABEL, ListBody, OutletOption, longDate } from './shared';

interface Certificate {
  id: string;
  certificateNo: string;
  passedAt: string;
  bestScore: number;
  module: { id: string; code: string; title: string; category: string };
  employee: { id: string; fullName: string; nik: string; outlet: { name: string }; position: { title: string } };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function printCertificate(c: Certificate) {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${esc(c.certificateNo)}</title>
<style>
@page { size: A4 landscape; margin: 14mm; }
body { font-family: 'Times New Roman', serif; color: #15181e; margin: 0; }
.frame { border: 3px solid #cfa04a; padding: 18mm 20mm; min-height: 150mm; box-sizing: border-box; text-align: center; }
img { height: 70px; }
h1 { font-size: 30pt; letter-spacing: 3px; margin: 12px 0 4px; }
.no { font-size: 11pt; color: #555; }
.name { font-size: 26pt; font-weight: bold; margin: 18px 0 4px; }
.mod { font-size: 15pt; margin: 8px 0; }
.meta { font-size: 11pt; color: #444; margin-top: 18px; }
</style></head><body><div class="frame">
<img src="${window.location.origin}/logo-barokah-group.jpg" alt="Barokah Grup">
<h1>SERTIFIKAT</h1>
<div class="no">Nomor ${esc(c.certificateNo)}</div>
<p>diberikan kepada</p>
<div class="name">${esc(c.employee.fullName)}</div>
<div>${esc(c.employee.position.title)} · ${esc(c.employee.outlet.name)}</div>
<p>telah lulus modul pelatihan</p>
<div class="mod"><b>${esc(c.module.code)} · ${esc(c.module.title)}</b></div>
<div class="meta">Nilai ${c.bestScore} · Lulus ${esc(longDate(c.passedAt))}</div>
</div></body></html>`);
  w.document.close();
  w.addEventListener('load', () => w.print());
}

/** Sertifikat = modul yang kuisnya lulus (dihitung server, bukan input manual). */
export default function CertificatesTab({ outlets }: { outlets: OutletOption[] }) {
  const isStoreManager = getSessionUser()?.role === 'STORE_MANAGER';
  const [rows, setRows] = useState<Certificate[] | null>(null);
  const [outletId, setOutletId] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRows(null);
    apiFetch<Certificate[]>(`/training/certificates${outletId ? `?outletId=${outletId}` : ''}`)
      .then(setRows)
      .catch((e) => setError((e as Error).message));
  }, [outletId]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (rows ?? []).filter(
      (c) => !q || [c.employee.fullName, c.employee.nik, c.module.code, c.module.title, c.certificateNo].some((v) => v.toLowerCase().includes(q)),
    );
  }, [rows, query]);

  const outlet = outlets.find((o) => o.id === outletId);

  return (
    <ModulePage
      bar={
        <>
          {!isStoreManager && (
            <select aria-label="Outlet" value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input font-medium sm:w-auto sm:min-w-[20rem]">
              <option value="">Semua outlet</option>
              {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          )}
          <div className="relative min-w-0 flex-1 basis-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
            <input type="search" aria-label="Cari sertifikat" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama, NIK, modul, atau nomor" className="input pl-9" />
          </div>
        </>
      }
      tint={outlet && outletTint(outlet.name)}
      title="Sertifikasi"
      subtitle={outlet?.name ?? (isStoreManager ? 'Cabang Anda' : 'Semua outlet')}
      total={['Sertifikat', rows ? shown.length : '–']}
      figures={[['Kru bersertifikat', rows ? new Set(shown.map((c) => c.employee.id)).size : '–'], ['Modul', rows ? new Set(shown.map((c) => c.module.id)).size : '–']]}
    >
      <ListBody error={error} rows={rows} shown={shown.length} empty="Belum ada kru yang lulus modul.">
        <table className="w-full text-left">
          <thead>
            <tr className={HEAD_ROW}>
              <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">Kru</th>
              <th scope="col" className={`${CELL} font-medium`}>Modul</th>
              <th scope="col" className={`${CELL} font-medium`}>Nomor</th>
              <th scope="col" className={`${CELL} font-medium`}>Lulus</th>
              <th scope="col" className="px-2 py-3 text-right font-medium">Nilai</th>
              <th scope="col" className="py-3 pl-2 pr-4 text-right font-medium sm:pr-8">Cetak</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {shown.map((c) => (
              <tr key={c.id} className="align-top hover:bg-slate-50">
                <td className="py-3 pl-4 pr-2 sm:pl-8">
                  <span className="font-semibold text-slate-900">{c.employee.fullName}</span>
                  <span className="block text-xs text-slate-600">{c.employee.position.title}, {c.employee.outlet.name}</span>
                  <span className="mt-1 block text-slate-700 md:hidden">{c.module.title}, lulus {longDate(c.passedAt)}</span>
                </td>
                <td className={CELL}>{c.module.title}<span className="block text-xs text-slate-600">{c.module.code}, {CATEGORY_LABEL[c.module.category] ?? c.module.category}</span></td>
                <td className={`${CELL} whitespace-nowrap`}>{c.certificateNo}</td>
                <td className={`${CELL} whitespace-nowrap`}>{longDate(c.passedAt)}</td>
                <td className="px-2 py-3 text-right font-semibold tabular-nums">{c.bestScore}</td>
                <td className="py-1.5 pl-2 pr-2 text-right sm:pr-6">
                  <button type="button" title="Cetak sertifikat" aria-label={`Cetak sertifikat ${c.employee.fullName}, ${c.module.title}`} onClick={() => printCertificate(c)} className="inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-600 hover:bg-slate-200 hover:text-slate-900 sm:h-9 sm:w-9">
                    <Printer className="h-4 w-4" aria-hidden />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ListBody>
    </ModulePage>
  );
}
