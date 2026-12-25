'use client';

import React, { useState } from 'react';
import { MessageCircle, Phone } from 'lucide-react';
import { getSessionUser } from '@/lib/auth';
import { clock, intlPhone, useLateCrew, waLink, type LateCrew } from '@/lib/lateCrew';
import { duration } from '@/lib/live';
import { ROLE_LABEL } from '@/lib/navigation';

/** Kru yang belum absen masuk atau belum kembali istirahat, dengan tombol untuk menghubunginya. */
export default function LateCrewList() {
  const { crew, contact } = useLateCrew();
  const [error, setError] = useState<string | null>(null);
  const user = getSessionUser();
  // Pemilik boleh menghubungi, tetapi akunnya tidak mencatat apa pun
  const mark = (key: string) => {
    if (user?.role !== 'OWNER') contact(key).then(() => setError(null), (e) => setError(`Belum tercatat: ${(e as Error).message}`));
  };
  const outlets = new Set(crew.map((p) => p.outletName)).size;

  function row(p: LateCrew) {
    const phone = intlPhone(p.phone);
    return (
      <li key={p.key} className="flex flex-col gap-3 px-4 py-3 text-sm sm:flex-row sm:items-center sm:px-5">
        <div className="min-w-0 flex-1">
          <p className="flex items-start justify-between gap-3 sm:justify-start">
            <span className="font-semibold text-slate-900">{p.fullName}</span>
            <span className="shrink-0 rounded-md bg-rose-50 px-2 font-semibold tabular-nums text-rose-800">lewat {duration(p.minutes)}</span>
          </p>
          <p className="text-slate-600">
            {[outlets > 1 && p.outletName, p.position, p.kind === 'BREAK' ? `istirahat sejak ${clock(p.since)}, batas ${p.breakLimitMins} menit` : `jam masuk ${clock(p.since)}`].filter(Boolean).join(', ')}
          </p>
          <p className={p.contacted ? 'font-medium text-emerald-800' : 'text-slate-600'}>
            {p.contacted ? `Dihubungi ${p.contacted.by} (${ROLE_LABEL[p.contacted.role] ?? p.contacted.role}), ${clock(p.contacted.at)}` : 'Belum ada yang menghubungi'}
          </p>
        </div>
        {phone ? (
          <div className="flex shrink-0 gap-2">
            <a href={waLink(phone, p, user?.fullName || user?.username || 'atasan Anda')} target="_blank" rel="noopener noreferrer" onClick={() => mark(p.key)} className="btn flex-1 bg-emerald-700 font-semibold text-white hover:bg-emerald-800" aria-label={`WhatsApp ${p.fullName}`}>
              <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp
            </a>
            <a href={`tel:+${phone}`} onClick={() => mark(p.key)} className="btn btn-secondary flex-1" aria-label={`Telepon ${p.fullName}`}>
              <Phone className="h-4 w-4" aria-hidden /> Telepon
            </a>
          </div>
        ) : (
          <p className="shrink-0 text-slate-600">Nomor HP di Data Karyawan belum benar</p>
        )}
      </li>
    );
  }

  return (
    <div className="min-w-0">
      {error && <p role="alert" className="alert-error m-3">{error}</p>}
      {(['CLOCK_IN', 'BREAK'] as const).map((kind) => {
        const list = crew.filter((p) => p.kind === kind);
        return list.length > 0 && (
          <section key={kind} aria-label={kind === 'BREAK' ? 'Belum kembali istirahat' : 'Belum absen masuk'}>
            <h3 className="flex justify-between bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-800 sm:px-5">
              {kind === 'BREAK' ? 'Belum kembali istirahat' : 'Belum absen masuk'} <span className="tabular-nums">{list.length}</span>
            </h3>
            <ul className="divide-y divide-slate-100">{list.map(row)}</ul>
          </section>
        );
      })}
      {crew.length === 0 && <p className="p-5 text-sm text-slate-600">Tidak ada kru yang perlu dihubungi saat ini.</p>}
    </div>
  );
}
