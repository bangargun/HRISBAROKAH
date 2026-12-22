'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import Dialog from '@/components/Dialog';
import ModulePage from '@/components/ModulePage';
import { PAY_CARDS, Row, RuleCard } from '@/components/OutletMasterModule';
import PayrollSettingsModule, { DeductionGuide, OutletComparison, stampFmt, type OutletSettings, type Settings } from '@/components/PayrollSettingsModule';

/** Aturan gaji Standar: dipakai semua cabang yang belum punya aturan sendiri. Susunannya sama dengan halaman cabang. */
export default function StandardRules() {
  const [data, setData] = useState<{ standard: Settings; outlets: OutletSettings[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState<(typeof PAY_CARDS)[number] | null>(null);
  const load = useCallback(() => {
    apiFetch<{ standard: Settings; outlets: OutletSettings[] }>('/payroll/settings/outlets')
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError((e as Error).message));
  }, []);
  useEffect(load, [load]);
  const custom = data?.outlets.filter((o) => o.custom).length ?? 0;

  return (
    <>
      <ModulePage
        title="Aturan standar"
        subtitle="Aturan gaji untuk semua cabang yang belum punya aturan sendiri"
        total={['Cabang memakai Standar', data ? data.outlets.length - custom : '–']}
        figures={data ? [['Punya aturan sendiri', custom], ['Terakhir diubah', stampFmt.format(new Date(data.standard.updatedAt))]] : []}
        actions={
          <button type="button" onClick={load} className="btn border border-white/50 text-white hover:bg-white hover:text-ink">
            <RefreshCw className="h-4 w-4" aria-hidden /> Muat ulang
          </button>
        }
      >
        {error && <p role="alert" className="alert-error mx-4 mt-4 sm:mx-8">{error}</p>}
        {!data ? (
          !error && <p className="p-10 text-center text-slate-600">Memuat aturan gaji…</p>
        ) : (
          <>
            <p className="max-w-3xl px-4 pt-5 text-slate-700 sm:px-8">
              Aturan khusus satu cabang diubah di menu Cabang: buka outletnya, lalu bagian Aturan gaji. Gaji yang sudah final tidak
              berubah; hitung ulang draf yang masih berjalan agar memakai angka baru.
            </p>
            <div className="grid items-start gap-x-12 gap-y-8 px-4 py-6 sm:px-8 lg:grid-cols-2">
              {PAY_CARDS.map((c) => (
                <RuleCard key={c.title} title={c.title} onEdit={() => setEdit(c)}>
                  {c.rows.map(([label, fmt]) => (
                    <Row key={label} label={label}>{fmt(data.standard)}</Row>
                  ))}
                </RuleCard>
              ))}
            </div>
            <OutletComparison data={data} />
            <DeductionGuide v={data.standard} />
          </>
        )}
      </ModulePage>
      {edit && (
        <Dialog wide title={`${edit.title} · Aturan standar`} onClose={() => setEdit(null)}>
          <PayrollSettingsModule only={edit.sections} onChanged={load} />
        </Dialog>
      )}
    </>
  );
}
