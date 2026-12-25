'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, Printer } from 'lucide-react';
import Dialog from '@/components/Dialog';
import type { OutletSettings } from '@/components/PayrollSettingsModule';
import { apiFetch } from '@/lib/api';
import { companyRules, type RulesOutlet } from '@/lib/companyRules';
import { longDate } from '@/lib/contract';
import { todayYmd } from '@/lib/ymd';
import { Approval, printSop } from './SopParts';

const CELL = 'border border-slate-400 px-2.5 py-1.5 text-left align-top text-slate-900';

/** Naskah peraturan perusahaan satu outlet, selalu memakai data cabang dan aturan gaji terbaru. */
export default function CompanyRulesDialog({ outlet, onClose }: { outlet: RulesOutlet; onClose: () => void }) {
  const [pay, setPay] = useState<OutletSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState(todayYmd());
  useEffect(() => {
    apiFetch<OutletSettings>(`/payroll/settings/outlets/${outlet.id}`).then(setPay).catch((e) => setError((e as Error).message));
  }, [outlet.id]);

  let number = 0;
  return (
    <Dialog title={`Peraturan perusahaan ${outlet.name}`} wide="full" onClose={onClose}>
      {error && <p role="alert" className="alert-error">Aturan gaji gagal dimuat: {error}</p>}
      {!pay ? (
        !error && <p className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Menyusun naskah…</p>
      ) : (
        <div data-sop-paper data-title={`Peraturan Perusahaan ${outlet.name}`} className="space-y-6">
          <div data-sop-footer className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-3">
            <label className="block">
              <span className="block text-slate-700">Berlaku mulai</span>
              <input type="date" required value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className="input mt-1" />
            </label>
            <p className="min-w-[14rem] flex-1 text-slate-700">Angkanya diambil dari halaman outlet ini. Untuk mengubah isi, ubah aturannya di sana, lalu buka lagi naskah ini.</p>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="btn btn-secondary">Tutup</button>
              <button type="button" onClick={printSop} className="btn btn-dark"><Printer className="h-4 w-4" aria-hidden /> Cetak</button>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/kop-surat-barokah.jpg" alt="Kop surat Barokah Grup" className="mx-auto block h-auto w-full max-w-3xl" />
          <div className="mx-auto max-w-3xl space-y-6 text-[15px] leading-relaxed text-slate-900">
            <header className="text-center">
              <h1 className="text-xl font-bold">Peraturan Perusahaan</h1>
              <p className="text-lg font-semibold">{outlet.name}</p>
              <p>{[outlet.brand !== outlet.name && outlet.brand, `berlaku mulai ${longDate(from)}`].filter(Boolean).join(', ')}</p>
            </header>
            {companyRules(outlet, pay.settings).map((c, ci) => (
              <div key={c.title} className="space-y-4">
                {c.articles.map((a, ai) => (
                  <section key={a.title}>
                    {ai === 0 && <h2 className="mb-3 border-b-2 border-slate-900 pb-1 text-lg font-bold">Bab {ci + 1}. {c.title}</h2>}
                    <h3 className="font-bold">Pasal {++number}. {a.title}</h3>
                    {a.table && (
                      <table className="my-2 w-full border-collapse text-sm">
                        <thead>
                          <tr>{a.table.head.map((h) => <th key={h} scope="col" className={`${CELL} bg-slate-100 font-semibold`}>{h}</th>)}</tr>
                        </thead>
                        <tbody>
                          {a.table.rows.map((r) => (
                            <tr key={r.join('|')}>{r.map((x, i) => <td key={i} className={CELL}>{x}</td>)}</tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    <ol className="mt-1 list-decimal space-y-1 pl-6">{a.items.map((x) => <li key={x}>{x}</li>)}</ol>
                  </section>
                ))}
              </div>
            ))}
            <Approval date={longDate(from)} />
          </div>
        </div>
      )}
    </Dialog>
  );
}
