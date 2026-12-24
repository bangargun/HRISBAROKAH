'use client';

import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { shiftMonth } from '@/lib/payFilter';
import { todayYmd } from '@/lib/ymd';
import ModulePage from '@/components/ModulePage';
import { monthName } from '@/components/PeriodPicker';
import { CREW_LABEL, type CrewKpiKey } from './CrewKpiTable';

type Limits = 'minTasks' | 'prayerMinutes' | 'fridayMinutes' | 'excuseMaxDays';
type Settings = { trialFrom: number | null; payFrom: number | null; weights: Record<CrewKpiKey, number>; updatedByName: string | null } & Record<Limits, number>;

const KEYS = Object.keys(CREW_LABEL) as CrewKpiKey[];
const LIMITS: [Limits, string, string][] = [
  ['minTasks', 'Tugas minimal supaya dihitung', 'tugas'],
  ['prayerMinutes', 'Batas izin shalat', 'menit'],
  ['fridayMinutes', 'Batas izin shalat Jumat', 'menit'],
  ['excuseMaxDays', 'Hari berhalangan paling banyak', 'hari per periode'],
];
const toMonth = (n: number | null) => (n ? `${Math.floor(n / 100)}-${String(n % 100).padStart(2, '0')}` : '');
const toNumber = (m: string) => (m ? Number(m.replace('-', '')) : null);

export default function CrewKpiSettings() {
  const [saved, setSaved] = useState<Settings | null>(null);
  const [form, setForm] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch<Settings>('/crew-kpi-settings').then((s) => { setSaved(s); setForm(s); }).catch((e) => setError((e as Error).message));
  }, []);

  const patch = (p: Partial<Settings>) => {
    setNotice(false);
    setForm((f) => f && { ...f, ...p });
  };
  const total = form ? KEYS.reduce((n, k) => n + (form.weights[k] || 0), 0) : 0;
  const thisMonth = todayYmd().slice(0, 7);
  const months = Array.from({ length: 13 }, (_, i) => shiftMonth(thisMonth, i));
  const options = (current: string) => (current && !months.includes(current) ? [current, ...months] : months);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setError(null);
    try {
      const { trialFrom, payFrom, weights, minTasks, prayerMinutes, fridayMinutes, excuseMaxDays } = form;
      const s = await apiFetch<Settings>('/crew-kpi-settings', { method: 'PUT', body: JSON.stringify({ trialFrom, payFrom, weights, minTasks, prayerMinutes, fridayMinutes, excuseMaxDays }) });
      setSaved(s);
      setForm(s);
      setNotice(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const status = !saved ? '–' : !saved.trialFrom ? 'Belum dimulai' : `Mulai gaji ${monthName(toMonth(saved.trialFrom))}`;
  return (
    <ModulePage title="Bobot KPI kru" subtitle="Berlaku untuk kru semua outlet. Kepala Cabang diatur di Indikator & Bobot." total={['Rumus baru', status]}>
      {error && <p role="alert" className="alert-error m-4 sm:mx-8">{error}</p>}
      {!form ? (
        !error && <p className="flex items-center justify-center gap-2 p-10 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat pengaturan</p>
      ) : (
        <form onSubmit={save} className="grid items-start gap-x-12 gap-y-8 px-4 py-6 sm:px-8 lg:grid-cols-2">
          <section>
            <h3 className="flex justify-between border-b-2 border-ink pb-2 text-base font-semibold text-slate-900">
              Bobot indikator <span className={total === 100 ? '' : 'text-rose-700'}>{total}%</span>
            </h3>
            <ul className="divide-y divide-slate-200">
              {KEYS.map((k) => (
                <li key={k}>
                  <label className="flex items-center justify-between gap-4 py-2">
                    <span className="font-medium text-slate-900">{CREW_LABEL[k][1]}</span>
                    <span className="flex items-center gap-2"><input type="number" required min={0} max={100} value={form.weights[k]} onChange={(e) => patch({ weights: { ...form.weights, [k]: e.target.valueAsNumber } })} className="input w-20 text-right" /> %</span>
                  </label>
                </li>
              ))}
            </ul>
            {total !== 100 && <p className="mt-2 text-rose-700">Total harus 100%.</p>}
          </section>

          <div className="space-y-8">
            <section>
              <h3 className="border-b-2 border-ink pb-2 text-base font-semibold text-slate-900">Kapan mulai</h3>
              <label className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span><span className="block font-medium text-slate-900">Percobaan mulai gaji bulan</span><span className="text-xs text-slate-600">Nilai baru tampil, insentif tetap rumus lama</span></span>
                <select
                  value={toMonth(form.trialFrom)} className="input w-auto"
                  // Bawaan: satu periode percobaan, lalu dipakai untuk insentif
                  onChange={(e) => patch({ trialFrom: toNumber(e.target.value), payFrom: e.target.value ? toNumber(shiftMonth(e.target.value, 1)) : null })}
                >
                  <option value="">Belum dimulai</option>
                  {options(toMonth(form.trialFrom)).map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
                </select>
              </label>
              <label className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 py-3">
                <span><span className="block font-medium text-slate-900">Dipakai untuk insentif mulai gaji bulan</span><span className="text-xs text-slate-600">Al-Qur&apos;an dan shalat ikut dihitung sejak bulan ini</span></span>
                <select value={toMonth(form.payFrom)} disabled={!form.trialFrom} onChange={(e) => patch({ payFrom: toNumber(e.target.value) })} className="input w-auto">
                  <option value="">Belum ditentukan</option>
                  {options(toMonth(form.payFrom)).filter((m) => m >= toMonth(form.trialFrom)).map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
                </select>
              </label>
            </section>
            <section>
              <h3 className="border-b-2 border-ink pb-2 text-base font-semibold text-slate-900">Batas</h3>
              {LIMITS.map(([k, label, unit]) => (
                <label key={k} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 py-2">
                  <span className="font-medium text-slate-900">{label}</span>
                  <span className="flex items-center gap-2"><input type="number" required min={0} max={120} value={form[k]} onChange={(e) => patch({ [k]: e.target.valueAsNumber })} className="input w-20 text-right" /> {unit}</span>
                </label>
              ))}
            </section>
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={saving || total !== 100} className="btn btn-primary">{saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Simpan</button>
              {notice && <span role="status" className="text-emerald-800">Tersimpan</span>}
              {saved?.updatedByName && !notice && <span className="text-xs text-slate-600">Terakhir diubah oleh {saved.updatedByName}</span>}
            </div>
          </div>
        </form>
      )}
    </ModulePage>
  );
}
