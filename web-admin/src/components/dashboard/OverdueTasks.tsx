'use client';

import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface Row { outletId: string; outlet: string; audience: 'CREW' | 'HEAD'; count: number }

/** Laporan tugas yang lebih dari 2 hari belum dinilai; tanpa nilai, kru tidak mendapat skor tugas. */
export default function OverdueTasks({ role, onOpen }: { role?: string; onOpen: (menu: string, subTab?: string) => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const allowed = !!role && ['SUPER_ADMIN', 'HR_ADMIN', 'AREA_MANAGER', 'STORE_MANAGER'].includes(role);
  useEffect(() => {
    // Pengingat tambahan: bila gagal dimuat, dasbor tetap jalan tanpa kotak ini
    if (allowed) apiFetch<Row[]>('/tasks/overdue').then((r) => setRows(r ?? [])).catch(() => setRows([]));
  }, [allowed]);
  if (!rows.length) return null;
  const total = rows.reduce((n, r) => n + r.count, 0);
  return (
    <section aria-label="Tugas belum dinilai" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-yellow-300 px-4 py-3 text-sm text-ink sm:px-5">
      <div className="min-w-0">
        <p className="font-semibold">{total} laporan tugas lebih dari 2 hari belum dinilai</p>
        <p>{rows.map((r) => `${r.outlet} ${r.count}${r.audience === 'HEAD' ? ' (kepala cabang)' : ''}`).join(', ')}</p>
      </div>
      <button type="button" onClick={() => onOpen('tasks', rows.some((r) => r.audience === 'CREW') ? 'tasks-crew' : 'tasks-head')} className="btn btn-dark shrink-0">
        Buka Tugas <ArrowRight className="h-4 w-4" aria-hidden />
      </button>
    </section>
  );
}
