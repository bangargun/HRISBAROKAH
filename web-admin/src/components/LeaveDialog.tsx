'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Dialog from '@/components/Dialog';
import type { EmployeeRecord } from '@/components/EmployeeDialog';
import { apiFetch } from '@/lib/api';
import { LEAVE_TYPES, REQUEST_TYPE_LABEL, type RequestType } from '@/lib/requests';

type Person = EmployeeRecord & { leaveBalance: number };

/** Admin mencatat libur yang sudah disepakati (sakit, izin, off, cuti); langsung berstatus disetujui. */
export default function LeaveDialog({ outletId: initialOutlet = '', onClose, onSaved }: { outletId?: string; onClose: () => void; onSaved: (message: string) => void }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [outletId, setOutletId] = useState(initialOutlet);
  const [form, setForm] = useState({ employeeId: '', type: '', sickType: '', startDate: '', endDate: '', reason: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<Person[]>('/employees')
      .then((d) => setPeople(d.filter((e) => e.user.isActive)))
      .catch((e) => setError((e as Error).message));
  }, []);

  const outlets = useMemo(() => Array.from(new Map((people ?? []).map((e) => [e.outlet.id, e.outlet.name]))).sort((a, b) => a[1].localeCompare(b[1])), [people]);
  const person = people?.find((e) => e.id === form.employeeId);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const { sickType, endDate, ...rest } = form;
      await apiFetch('/requests/admin/leave', {
        method: 'POST',
        body: JSON.stringify({ ...rest, ...(endDate && { endDate }), ...(form.type === 'SAKIT' && { sickType }) }),
      });
      onSaved(`${REQUEST_TYPE_LABEL[form.type as RequestType]} ${person?.fullName} ditambahkan dan disetujui.`);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  const label = 'mb-1 block font-medium text-slate-800';
  return (
    <Dialog title="Tambah libur yang disetujui" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className={label}>Outlet</span>
          <select value={outletId} onChange={(e) => { setOutletId(e.target.value); setForm({ ...form, employeeId: '' }); }} disabled={!people} className="input">
            <option value="">{people ? 'Semua outlet' : 'Memuat…'}</option>
            {outlets.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className={label}>Karyawan</span>
          <select required value={form.employeeId} onChange={set('employeeId')} disabled={!people} className="input">
            <option value="">Pilih karyawan</option>
            {(people ?? []).filter((e) => !outletId || e.outlet.id === outletId).map((e) => (
              <option key={e.id} value={e.id}>{e.fullName}{!outletId && ` (${e.outlet.name})`}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={label}>Jenis libur</span>
          <select required value={form.type} onChange={set('type')} className="input">
            <option value="">Pilih jenis</option>
            {LEAVE_TYPES.map((t) => <option key={t} value={t}>{REQUEST_TYPE_LABEL[t]}</option>)}
          </select>
          {form.type === 'CUTI_TAHUNAN' && person && <span className="mt-1 block text-slate-600">Sisa cuti {person.leaveBalance} hari, akan dipotong sesuai jumlah hari.</span>}
        </label>
        {form.type === 'SAKIT' && (
          <label className="block">
            <span className={label}>Jenis sakit</span>
            <select required value={form.sickType} onChange={set('sickType')} className="input">
              <option value="">Pilih jenis sakit</option>
              <option value="RAWAT_INAP">Rawat inap, surat RS (3 hari pertama dibayar)</option>
              <option value="RAWAT_JALAN">Rawat jalan, surat dokter (tidak dibayar)</option>
              <option value="TANPA_SURAT">Tanpa surat (tidak dibayar)</option>
            </select>
          </label>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={label}>Mulai</span>
            <input type="date" required value={form.startDate} onChange={set('startDate')} className="input" />
          </label>
          <label className="block">
            <span className={label}>Sampai</span>
            <input type="date" min={form.startDate || undefined} value={form.endDate} onChange={set('endDate')} className="input" aria-describedby="leave-end-hint" />
            <span id="leave-end-hint" className="mt-1 block text-slate-600">Kosongkan bila satu hari</span>
          </label>
        </div>
        <label className="block">
          <span className={label}>Keterangan</span>
          <textarea required rows={2} value={form.reason} onChange={set('reason')} className="input" />
        </label>
        {error && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button type="button" onClick={onClose} className="btn btn-ghost px-4">Batal</button>
          <button type="submit" disabled={saving || !people} className="btn btn-primary px-4">{saving ? 'Menyimpan…' : 'Simpan libur'}</button>
        </div>
      </form>
    </Dialog>
  );
}
