'use client';

import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { todayYmd } from '@/lib/ymd';
import Dialog from '@/components/Dialog';
import { type Audience, type LoadRow, type OutletOption, type TaskType, DAYS, guideLines, photoSrc } from './shared';

const OWN = 'own';
const DUE: Record<TaskType['defaultDue'], string> = { TIME: 'Jam tertentu', OPEN: 'Jam buka outlet', CLOSE: '90 menit setelah tutup', REPORT: 'Sesuai batas Laporan Harian' };

export default function PlanForm({ audience, outlets, outletId: initial, onClose, onSaved }: {
  audience: Audience; outlets: OutletOption[]; outletId: string; onClose: () => void; onSaved: (text: string) => void;
}) {
  const head = audience === 'HEAD';
  const [outletId, setOutletId] = useState(initial || (outlets.length === 1 ? outlets[0].id : ''));
  const [types, setTypes] = useState<TaskType[] | null>(null);
  const [typeId, setTypeId] = useState('');
  const [title, setTitle] = useState('');
  const [guide, setGuide] = useState('');
  const [crew, setCrew] = useState<LoadRow[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [rotate, setRotate] = useState(false);
  const [repeat, setRepeat] = useState<'once' | 'daily' | 'days'>(head ? 'daily' : 'once');
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [due, setDue] = useState<TaskType['defaultDue']>('TIME');
  const [dueTime, setDueTime] = useState('');
  const [startDate, setStartDate] = useState(todayYmd());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<TaskType[]>(`/tasks/types?audience=${audience}`).then(setTypes).catch((e) => setError((e as Error).message));
  }, [audience]);
  useEffect(() => {
    setPicked([]);
    setCrew([]);
    if (head || !outletId) return;
    apiFetch<LoadRow[]>(`/tasks/load?audience=CREW&outletId=${outletId}`).then(setCrew).catch((e) => setError((e as Error).message));
  }, [head, outletId]);

  const type = types?.find((t) => t.id === typeId);
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!head && !picked.length) return setError('Pilih minimal satu kru');
    if (repeat === 'days' && !weekdays.length) return setError('Pilih minimal satu hari');
    setSaving(true);
    setError(null);
    try {
      const r = await apiFetch<{ createdToday: number }>('/tasks/plans', {
        method: 'POST',
        body: JSON.stringify({
          audience, outletId, startDate, once: repeat === 'once', due, ...(due === 'TIME' && { dueTime }),
          ...(typeId === OWN ? { title, photoGuide: guide } : { typeId }),
          ...(!head && { employeeIds: picked, rotate: rotate && picked.length > 1 }),
          ...(repeat === 'days' && { weekdays }),
        }),
      });
      onSaved(r.createdToday ? `Tugas diberikan, ${r.createdToday} tugas masuk ke aplikasi HP hari ini` : 'Tugas disimpan. Batas waktu hari ini sudah lewat atau belum tiba harinya, jadi mulai pada jadwal berikutnya.');
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <Dialog wide title={head ? 'Beri tugas kepala cabang' : 'Beri tugas kru'} onClose={() => !saving && onClose()}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {outlets.length > 1 && (
            <label className="block space-y-1">
              <span className="font-medium">Outlet</span>
              <select required value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input">
                <option value="">Pilih outlet</option>
                {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
          )}
          <label className="block space-y-1">
            <span className="font-medium">Jenis tugas</span>
            <select
              required value={typeId} className="input"
              onChange={(e) => {
                setTypeId(e.target.value);
                setDue(types?.find((t) => t.id === e.target.value)?.defaultDue ?? 'TIME');
              }}
            >
              <option value="">{types ? 'Pilih jenis tugas' : 'Memuat'}</option>
              {types?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              <option value={OWN}>Tulis sendiri</option>
            </select>
          </label>
        </div>

        {typeId === OWN && (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1"><span className="font-medium">Nama tugas</span><input required maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} className="input" /></label>
            <label className="block space-y-1">
              <span className="font-medium">Foto apa yang diminta? (satu baris per syarat)</span>
              <textarea required rows={3} maxLength={1000} value={guide} onChange={(e) => setGuide(e.target.value)} className="input" />
            </label>
          </div>
        )}
        {type && (
          <div className="flex flex-wrap gap-4 rounded-md bg-slate-100 p-3">
            <div className="min-w-0 flex-1 basis-60">
              <p className="font-semibold">Yang harus terlihat di foto</p>
              <ul className="list-disc pl-5">{guideLines(type.photoGuide).map((g) => <li key={g}>{g}</li>)}</ul>
              {type.needsBefore && <p className="mt-1">Butuh foto sebelum dan sesudah.</p>}
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {type.exampleUrl && <img src={photoSrc(type.exampleUrl)} alt="Contoh foto yang benar" className="h-28 rounded object-cover" />}
          </div>
        )}

        {!head && outletId && (
          <fieldset>
            <legend className="font-medium">Untuk siapa</legend>
            <div className="mt-1 grid max-h-48 gap-x-4 overflow-y-auto rounded-md border border-slate-300 p-2 sm:grid-cols-2">
              {crew.map((c) => (
                <label key={c.id} className="flex min-h-9 items-center gap-2">
                  <input type="checkbox" checked={picked.includes(c.id)} onChange={() => setPicked((p) => toggle(p, c.id))} className="h-4 w-4" />
                  <span className="min-w-0 flex-1 truncate">{c.fullName}</span>
                  <span className="text-xs text-slate-600">{c.given} tugas</span>
                </label>
              ))}
              {crew.length === 0 && <p className="p-2 text-slate-600">Belum ada kru di outlet ini.</p>}
            </div>
            {picked.length > 1 && (
              <label className="mt-2 flex items-center gap-2">
                <input type="checkbox" checked={rotate} onChange={(e) => setRotate(e.target.checked)} className="h-4 w-4" /> Bergantian, satu orang per hari
              </label>
            )}
          </fieldset>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="font-medium">Ulangi</span>
            <select value={repeat} onChange={(e) => setRepeat(e.target.value as typeof repeat)} className="input">
              <option value="once">Sekali</option><option value="daily">Setiap hari</option><option value="days">Hari tertentu</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium">{repeat === 'once' ? 'Tanggal' : 'Mulai tanggal'}</span>
            <input required type="date" min={todayYmd()} value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input" />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Batas waktu</span>
            <select value={due} onChange={(e) => setDue(e.target.value as typeof due)} className="input">
              {(Object.keys(DUE) as (keyof typeof DUE)[]).filter((d) => (d === 'REPORT') === (type?.proof === 'DAILY_REPORT')).map((d) => <option key={d} value={d}>{DUE[d]}</option>)}
            </select>
          </label>
          {due === 'TIME' && <label className="block space-y-1"><span className="font-medium">Paling lambat jam</span><input required type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} className="input" /></label>}
        </div>
        {repeat === 'days' && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Hari">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <button key={d} type="button" aria-pressed={weekdays.includes(d)} onClick={() => setWeekdays((w) => toggle(w, d))} className={`btn ${weekdays.includes(d) ? 'btn-dark' : 'btn-secondary'}`}>{DAYS[d]}</button>
            ))}
          </div>
        )}
        <p className="text-xs text-slate-600">Yang libur, cuti, sakit, atau tidak dijadwalkan hari itu dilewati otomatis.</p>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={saving} onClick={onClose} className="btn btn-ghost">Batal</button>
          <button type="submit" disabled={saving} className="btn btn-primary">{saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Beri tugas</button>
        </div>
      </form>
    </Dialog>
  );
}
