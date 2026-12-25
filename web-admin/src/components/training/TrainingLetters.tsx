'use client';

import React, { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { bondSummary, openBond, type TrainingBond } from '@/lib/trainingBond';
import { BondTag } from './BondsTab';

/** Surat training eksternal seorang karyawan, di profilnya. Tidak tampil bila tidak ada. */
export default function TrainingLetters({ employeeId }: { employeeId: string }) {
  const [rows, setRows] = useState<TrainingBond[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    apiFetch<TrainingBond[]>(`/training/bonds?employeeId=${employeeId}`).then(setRows).catch((e) => setError((e as Error).message));
  }, [employeeId]);

  if (error) return <p role="alert" className="alert-error mt-3">Surat training gagal dimuat: {error}</p>;
  if (rows.length === 0) return null;
  return (
    <ul aria-label="Surat training" className="mt-4 divide-y divide-slate-200 border-t border-slate-200">
      {rows.map((b) => (
        <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
          <span>
            <span className="block font-medium text-slate-900">{bondSummary(b)}</span>
            <BondTag state={b.state} />
          </span>
          <button type="button" onClick={() => openBond(b, true)} aria-label={`Cetak surat ${b.title}`} className="btn btn-sm btn-secondary">Cetak surat</button>
        </li>
      ))}
    </ul>
  );
}
