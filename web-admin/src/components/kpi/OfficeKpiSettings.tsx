'use client';

import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import ModulePage from '@/components/ModulePage';
import { OFFICE_LABEL, type OfficeKpiKey } from './OfficeKpi';

interface Settings {
  minVisitMins: number; visitRadiusM: number; startDate: string; updatedByName: string | null;
  weights: Record<OfficeKpiKey, number>;
  staff: { id: string; fullName: string; position: string; outletIds: string[] }[];
  outlets: { id: string; name: string; located: boolean }[];
}
const KEYS = Object.keys(OFFICE_LABEL) as OfficeKpiKey[];
const HEAD = 'border-b-2 border-ink pb-2 text-base font-semibold text-slate-900';
const LINE = 'flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 py-2';

export default function OfficeKpiSettings() {
  const [form, setForm] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => { apiFetch<Settings>('/office-kpi/settings').then(setForm).catch((e) => setError((e as Error).message)); }, []);

  const patch = (p: Partial<Settings>) => { setNotice(false); setForm((f) => f && { ...f, ...p }); };
  const total = form ? KEYS.reduce((n, k) => n + (form.weights[k] || 0), 0) : 0;
  const toggle = (staffId: string, outletId: string) => patch({
    staff: form!.staff.map((s) => (s.id !== staffId ? s : { ...s, outletIds: s.outletIds.includes(outletId) ? s.outletIds.filter((o) => o !== outletId) : [...s.outletIds, outletId] })),
  });
  // Resto tanpa titik lokasi: absen kunjungannya pasti ditolak
  const unlocated = form?.outlets.filter((o) => !o.located && form.staff.some((s) => s.outletIds.includes(o.id))) ?? [];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setError(null);
    try {
      const { weights, minVisitMins, visitRadiusM, startDate, staff } = form;
      setForm(await apiFetch<Settings>('/office-kpi/settings', { method: 'PUT', body: JSON.stringify({ weights, minVisitMins, visitRadiusM, startDate, admins: staff.map((s) => ({ employeeId: s.id, outletIds: s.outletIds })) }) }));
      setNotice(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModulePage title="Atur KPI Kantor" subtitle="Untuk admin di Kantor. Asisten SPV Pelayanan tidak termasuk." figures={[['Total bobot', form ? `${total}%` : '–']]}>
      {error && <p role="alert" className="alert-error m-4 sm:mx-8">{error}</p>}
      {!form ? (
        !error && <p className="flex items-center justify-center gap-2 p-10 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat pengaturan</p>
      ) : (
        <form onSubmit={save} className="space-y-8 px-4 py-6 sm:px-8">
          <section>
            <h3 className={HEAD}>Siapa mengawasi resto mana</h3>
            {form.staff.length === 0 && <p className="py-3 text-slate-700">Belum ada staf di cabang Kantor. Tambahkan di Data Karyawan.</p>}
            <div className="divide-y divide-slate-200">
              {form.staff.map((s) => (
                <fieldset key={s.id} className="py-4">
                  <legend className="float-left mb-2 w-full lg:mb-0 lg:w-64">
                    <span className="block font-semibold text-slate-900">{s.fullName}</span>
                    <span className="block text-xs text-slate-600">{s.position}. {s.outletIds.length ? `${s.outletIds.length} resto${s.outletIds.length > 1 ? ', masing-masing' : ','} ${form.minVisitMins || 0} menit per hari kerja` : 'Tidak dinilai'}</span>
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {form.outlets.map((o) => {
                      const on = s.outletIds.includes(o.id);
                      return (
                        <label key={o.id} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 ${on ? 'border-ink bg-white font-semibold text-slate-900' : 'border-slate-300 text-slate-700'}`}>
                          <input type="checkbox" checked={on} onChange={() => toggle(s.id, o.id)} className="h-4 w-4 accent-ink" /> {o.name}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
            {unlocated.length > 0 && <p role="alert" className="alert-error mt-2">Titik lokasi {unlocated.map((o) => o.name).join(', ')} belum diatur, jadi absen kunjungan di sana akan ditolak. Isi di menu Cabang.</p>}
            <p className="mt-2 text-xs text-slate-600">Resto yang baru dipilih dinilai mulai hari ini. Resto yang dilepas tetap tampil di nilai sebelum hari ini.</p>
          </section>

          <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-2">
            <section>
              <h3 className={`${HEAD} flex justify-between`}>Bobot <span className={total === 100 ? '' : 'text-rose-700'}>{total}%</span></h3>
              {KEYS.map((k) => (
                <label key={k} className={LINE}>
                  <span className="font-medium text-slate-900">{OFFICE_LABEL[k]}</span>
                  <span className="flex items-center gap-2"><input type="number" required min={0} max={100} value={Number.isNaN(form.weights[k]) ? '' : form.weights[k]} onChange={(e) => patch({ weights: { ...form.weights, [k]: e.target.valueAsNumber } })} className="input w-20 text-right" /> %</span>
                </label>
              ))}
              {total !== 100 && <p className="mt-2 text-rose-700">Total harus 100%.</p>}
              <p className="mt-2 text-xs text-slate-600">Bobot baru juga dipakai untuk menghitung ulang bulan yang sudah lewat.</p>
            </section>
            <section>
              <h3 className={HEAD}>Aturan</h3>
              <label className={LINE}><span className="font-medium text-slate-900">Lama kunjungan minimal</span>
                <span className="flex items-center gap-2"><input type="number" required min={5} max={480} value={Number.isNaN(form.minVisitMins) ? '' : form.minVisitMins} onChange={(e) => patch({ minVisitMins: e.target.valueAsNumber })} className="input w-20 text-right" /> menit</span>
              </label>
              <label className={LINE}><span className="font-medium text-slate-900">Jarak HP dari resto paling jauh</span>
                <span className="flex items-center gap-2"><input type="number" required min={50} max={2000} value={Number.isNaN(form.visitRadiusM) ? '' : form.visitRadiusM} onChange={(e) => patch({ visitRadiusM: e.target.valueAsNumber })} className="input w-24 text-right" /> meter</span>
              </label>
              <label className={LINE}><span className="font-medium text-slate-900">Mulai dinilai tanggal</span>
                <input type="date" required value={form.startDate} onChange={(e) => patch({ startDate: e.target.value })} className="input w-auto" />
              </label>
              <p className="border-b border-slate-200 py-3"><span className="font-medium text-slate-900">Batas laporan harian dan opname:</span> hari kerja berikutnya pukul 23.59</p>
              <p className="border-b border-slate-200 py-3"><span className="font-medium text-slate-900">Target Al-Qur&apos;an:</span> diatur di Tugas, Al-Qur&apos;an &amp; Shalat</p>
              <p className="py-3 text-slate-700">Nilai ini belum memengaruhi gaji.</p>
            </section>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={saving || total !== 100} className="btn btn-primary">{saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Simpan</button>
            {notice ? <span role="status" className="text-emerald-800">Tersimpan</span> : form.updatedByName && <span className="text-xs text-slate-600">Terakhir diubah oleh {form.updatedByName}</span>}
          </div>
        </form>
      )}
    </ModulePage>
  );
}
