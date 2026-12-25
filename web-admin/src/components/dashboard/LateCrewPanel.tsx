'use client';

import React from 'react';
import LateCrewList from '@/components/LateCrewList';
import PushSwitch from '@/components/PushSwitch';
import { useLateCrew } from '@/lib/lateCrew';

// Peran yang menerima pemberitahuan (late-alerts.service.ts)
const ALERTED = ['STORE_MANAGER', 'ASST_SPV_PRODUCTION', 'ASST_SPV_SERVICE', 'AREA_MANAGER'];

/** Paling atas di Dasbor: kru yang harus dihubungi sekarang. Tidak tampil bila tidak ada. */
export default function LateCrewPanel({ role }: { role?: string }) {
  const { crew } = useLateCrew();
  return (
    <>
      {crew.length > 0 && (
        <section className="card grid overflow-hidden lg:grid-cols-[17rem_minmax(0,1fr)]" aria-labelledby="dash-late">
          <div className="pita bg-ink-800 p-4 text-white sm:p-5">
            <h2 id="dash-late" className="text-lg font-bold">Perlu dihubungi</h2>
            <p className="mt-3 flex items-baseline gap-2">
              <span className="text-5xl font-semibold tabular-nums leading-none">{crew.length}</span>
              <span className="text-sm text-slate-300">kru saat ini</span>
            </p>
          </div>
          <LateCrewList />
        </section>
      )}
      {role && ALERTED.includes(role) && <PushSwitch prompt />}
    </>
  );
}
