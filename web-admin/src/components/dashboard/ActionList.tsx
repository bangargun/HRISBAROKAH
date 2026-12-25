'use client';

import React, { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { DashboardData, OnOpen, Panel, num } from './shared';
import { shortStaff } from './BandStats';

interface Overdue { outletId: string; outlet: string; audience: 'CREW' | 'HEAD'; count: number }
interface Item { count: number; title: string; sub: string; open?: () => void }

const RATERS = ['SUPER_ADMIN', 'HR_ADMIN', 'AREA_MANAGER', 'STORE_MANAGER'];
// Angka gaji bersifat rahasia: sama dengan @Roles PayrollController
const PAYERS = ['SUPER_ADMIN', 'HR_ADMIN', 'FINANCE_ADMIN'];

/** Yang menunggu ditindak, yang paling mendesak di atas. Baris bernilai nol tidak ditampilkan. */
export default function ActionList({ data, role, waiting, profiles, outletId, onOpen, onOpenRequests, onStaffing }: {
  /** null: ringkasan belum termuat */
  data: DashboardData | null;
  role?: string;
  /** Pengajuan yang menunggu keputusan akun ini */
  waiting: number;
  /** Formulir data dan perubahan rekening yang menunggu diperiksa */
  profiles: number;
  outletId: string;
  onOpen: OnOpen;
  onOpenRequests: () => void;
  onStaffing: () => void;
}) {
  const [rows, setRows] = useState<Overdue[]>([]);
  const canRate = !!role && RATERS.includes(role);
  useEffect(() => {
    // Pengingat tambahan: bila gagal dimuat, daftar tetap tampil tanpa baris ini
    if (canRate) apiFetch<Overdue[]>('/tasks/overdue').then((r) => setRows(r ?? [])).catch(() => setRows([]));
  }, [canRate]);

  const overdue = outletId ? rows.filter((r) => r.outletId === outletId) : rows;
  const go = (menu: string, tab: string) => onOpen && (() => onOpen(menu, tab));
  const todo = data?.todo;
  const items: Item[] = [
    { count: waiting, title: 'Pengajuan menunggu keputusan', sub: 'Cuti, izin, sakit, dan kasbon', open: onOpen && onOpenRequests },
    {
      count: overdue.reduce((n, r) => n + r.count, 0),
      title: 'Laporan tugas belum dinilai',
      sub: `Lebih dari 2 hari: ${overdue.map((r) => `${r.outlet}${r.audience === 'HEAD' ? ' (kepala cabang)' : ''}`).join(', ')}`,
      open: go('tasks', overdue.some((r) => r.audience === 'CREW') ? 'tasks-crew' : 'tasks-head'),
    },
    ...(todo && PAYERS.includes(role ?? '') ? [{ count: todo.payrollDraft, title: 'Gaji cabang belum difinalkan', sub: 'Periodenya sudah tutup buku', open: go('payroll', 'payroll-calc') }] : []),
    ...(todo
      ? [
          { count: todo.contractObjections, title: 'Keberatan kontrak belum dijawab', sub: 'Kru menunggu jawaban HR', open: role === 'SUPER_ADMIN' || role === 'HR_ADMIN' ? go('outlets', 'contracts') : undefined },
          { count: todo.trainingDeclined, title: 'Surat training tidak disetujui', sub: 'Bicarakan dengan krunya sebelum training', open: go('development', 'training-bonds') },
          { count: todo.contractsToSign, title: 'Kontrak siap dicetak', sub: 'Sudah disetujui kru di HP', open: role === 'SUPER_ADMIN' || role === 'HR_ADMIN' ? go('outlets', 'contracts') : undefined },
          { count: todo.contractsExpired, title: 'Kontrak kerja sudah habis', sub: 'Perpanjang atau angkat tetap', open: go('outlets', 'letters') },
          { count: todo.contractsEnding, title: 'Kontrak habis dalam 30 hari', sub: 'Siapkan perpanjangannya', open: go('outlets', 'letters') },
        ]
      : []),
    { count: profiles, title: 'Data karyawan perlu diperiksa', sub: 'Formulir masuk dan ganti rekening', open: go('employees', 'employee-list') },
    ...(todo ? [{ count: todo.warned, title: 'Karyawan kena SP bulan ini', sub: 'Teguran tertulis sampai SP 3', open: go('employees', 'discipline') }] : []),
    ...(data ? [{ count: shortStaff(data), title: 'Orang kurang dari jumlah ideal', sub: 'Dihitung per jabatan di tiap cabang', open: onStaffing }] : []),
  ].filter((i) => i.count > 0);

  return (
    <Panel id="dash-actions" title="Perlu tindakan">
      {items.length === 0 ? (
        <p className="px-4 pb-5 pt-1 text-sm text-slate-600 sm:px-5">{data ? 'Semua sudah beres.' : 'Memuat…'}</p>
      ) : (
        <ul className="divide-y divide-slate-100 px-4 pb-2 sm:px-5">
          {items.map((i) => {
            const body = (
              <>
                <span className="w-10 shrink-0 font-judul text-2xl font-bold tabular-nums leading-7 text-brand-600">{num.format(i.count)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-900">{i.title}</span>
                  <span className="block text-sm text-slate-600">{i.sub}</span>
                </span>
                {i.open && <span className="shrink-0 text-sm font-semibold text-brand-700 underline-offset-4 group-hover:underline">Lihat</span>}
              </>
            );
            return (
              <li key={i.title}>
                {i.open ? <button type="button" onClick={i.open} className="group flex w-full items-start gap-3 py-3 text-left">{body}</button> : <div className="flex items-start gap-3 py-3">{body}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
