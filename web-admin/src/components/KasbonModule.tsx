'use client';

import React, { useState } from 'react';
import ModulePage from '@/components/ModulePage';
import { outletTint } from '@/components/OutletCard';
import { monthName } from '@/components/PeriodPicker';
import RequestsApprovalModule from '@/components/RequestsApprovalModule';
import { isPending, type AdminRequest, type AdminRequestsStore, type RequestType } from '@/lib/requests';
import type { PayFilterProps } from '@/lib/payFilter';
import { ymdInJakarta } from '@/lib/ymd';

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const KASBON: RequestType[] = ['KASBON'];
const monthOf = (r: AdminRequest) => ymdInJakarta(new Date(r.createdAt)).slice(0, 7);

/** Pengajuan kasbon beserta totalnya, per outlet dan bulan pengajuan. */
export default function KasbonModule({ store, filter, onFilter }: { store: AdminRequestsStore } & PayFilterProps) {
  const [month, setMonth] = useState('');
  const all = store.requests.filter((r) => r.type === 'KASBON' && r.kasbonLoan);
  const outlets = Array.from(new Map(store.requests.map((r) => [r.employee.outlet.id, r.employee.outlet.name]))).sort((a, b) => a[1].localeCompare(b[1]));
  // Outlet pilihan tab lain yang belum pernah mengajukan tetap disaring (hasilnya kosong), bukan diam-diam semua
  const outletName = outlets.find(([id]) => id === filter.outletId)?.[1];
  const months = Array.from(new Set(all.map(monthOf))).sort().reverse();
  const rows = all.filter((r) => (!filter.outletId || r.employee.outlet.id === filter.outletId) && (!month || monthOf(r) === month));

  const sum = (test: (r: AdminRequest) => boolean, key: 'amount' | 'remainingAmount' = 'amount') => {
    const hit = rows.filter(test);
    return { n: hit.length, rp: rupiah.format(hit.reduce((n, r) => n + Number(r.kasbonLoan![key]), 0)) };
  };
  const approved = sum((r) => r.status === 'APPROVED' || r.status === 'DISBURSED');
  const waiting = sum((r) => isPending(r.status));
  const ready = sum((r) => r.status === 'APPROVED');
  const paid = sum((r) => r.status === 'DISBURSED');
  const owed = sum((r) => r.status === 'DISBURSED' && Number(r.kasbonLoan!.remainingAmount) > 0, 'remainingAmount');
  const loaded = !store.loading || store.requests.length > 0;
  const figure = (label: string, s: { n: number; rp: string }): [string, string] =>
    loaded && !(store.error && !store.requests.length) ? [`${label}, ${s.n} pengajuan`, s.rp] : [label, '-'];

  return (
    <ModulePage
      bar={
        <>
          <select aria-label="Bulan pengajuan" value={month} onChange={(e) => setMonth(e.target.value)} className="input font-medium sm:w-56">
            <option value="">Semua bulan</option>
            {months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
          </select>
          <select aria-label="Outlet" value={filter.outletId} onChange={(e) => onFilter({ outletId: e.target.value })} className="input font-medium sm:w-auto sm:min-w-[20rem]">
            <option value="">Semua outlet</option>
            {filter.outletId && !outletName && <option value={filter.outletId}>Outlet terpilih (belum ada pengajuan)</option>}
            {outlets.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </>
      }
      tint={outletName ? outletTint(outletName) : undefined}
      title={outletName ? `Kasbon ${outletName}` : 'Kasbon'}
      subtitle={month ? `Diajukan ${monthName(month)}` : 'Semua bulan pengajuan'}
      total={figure('Total disetujui', approved)}
      figures={[
        figure('Menunggu persetujuan', waiting),
        figure('Disetujui, belum dicairkan', ready),
        figure('Sudah dicairkan', paid),
        figure('Sisa belum lunas', owed),
      ]}
    >
      <div className="p-4 sm:px-8 sm:py-6">
        <RequestsApprovalModule store={{ ...store, requests: rows }} title="Daftar pengajuan" description="Kepala Cabang menyetujui lebih dulu, lalu HR atau Keuangan. Kasbon dipotong dari gaji setelah ditandai dicairkan." types={KASBON} initialFilter="all" />
      </div>
    </ModulePage>
  );
}
