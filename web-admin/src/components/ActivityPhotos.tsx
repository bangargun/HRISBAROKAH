'use client';

import React, { useState } from 'react';
import { BACKEND_API } from '@/lib/auth';
import Dialog from '@/components/Dialog';

const BACKEND_ORIGIN = BACKEND_API.replace(/\/api\/v1\/?$/, '');
export const photoSrc = (url: string) => `${BACKEND_ORIGIN}${url}`;

export interface ActivityEvent {
  type: 'CLOCK_IN' | 'CLOCK_OUT' | 'BREAK_START' | 'BREAK_END';
  effectiveTime: string;
  photoPath: string;
  status?: string;
}

/** Baris absen yang membawa foto: kejadian tablet/HP, atau foto selfie staf kantor. */
export interface WithActivityPhotos {
  events?: ActivityEvent[];
  clockInTime?: string | null;
  clockOutTime?: string | null;
  clockInPhotoUrl?: string | null;
  clockOutPhotoUrl?: string | null;
}

const LABEL: Record<ActivityEvent['type'], string> = {
  CLOCK_IN: 'Masuk',
  BREAK_START: 'Mulai istirahat',
  BREAK_END: 'Selesai istirahat',
  CLOCK_OUT: 'Pulang',
};
export const photoTime = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)).replace('.', ':');

/** Foto per aktivitas, urut waktu. Staf kantor (tanpa kejadian) memakai foto selfie masuk/pulang. */
export function activityPhotos(r: WithActivityPhotos) {
  const list = (r.events ?? []).map((e) => ({ label: LABEL[e.type], at: e.effectiveTime, url: e.photoPath, review: e.status === 'NEEDS_REVIEW' }));
  if (!list.some((p) => p.label === 'Masuk') && r.clockInPhotoUrl && r.clockInTime) list.unshift({ label: 'Masuk', at: r.clockInTime, url: r.clockInPhotoUrl, review: false });
  if (!list.some((p) => p.label === 'Pulang') && r.clockOutPhotoUrl && r.clockOutTime) list.push({ label: 'Pulang', at: r.clockOutTime, url: r.clockOutPhotoUrl, review: false });
  return list;
}

/** Deretan foto kecil; klik untuk melihat besar. Kosong bila tidak ada foto. */
export default function ActivityPhotos({ row, name, size = 'sm' }: { row: WithActivityPhotos; name: string; size?: 'sm' | 'lg' }) {
  const [open, setOpen] = useState<number | null>(null);
  const photos = activityPhotos(row);
  if (!photos.length) return <span className="text-xs text-slate-400">–</span>;
  const box = size === 'lg' ? 'h-24 w-24' : 'h-11 w-11';
  const shown = open === null ? null : photos[open];
  return (
    <>
      <ul className="flex flex-wrap gap-1.5">
        {photos.map((p, i) => (
          <li key={`${p.url}-${i}`}>
            <button
              type="button"
              onClick={() => setOpen(i)}
              className="group block text-left"
              aria-label={`Lihat foto ${p.label} ${name} jam ${photoTime(p.at)}`}
              title={`${p.label} · ${photoTime(p.at)}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photoSrc(p.url)}
                alt=""
                loading="lazy"
                className={`${box} rounded-md border object-cover ${p.review ? 'border-amber-500' : 'border-slate-200'} group-hover:ring-2 group-hover:ring-brand-400`}
              />
              <span className="mt-0.5 block text-[10px] leading-tight text-slate-500">
                {size === 'lg' ? `${p.label} ${photoTime(p.at)}` : photoTime(p.at)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {shown && (
        <Dialog wide title={`${name} · ${shown.label} ${photoTime(shown.at)}`} onClose={() => setOpen(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photoSrc(shown.url)} alt={`Foto ${shown.label} ${name}`} className="max-h-[65vh] w-full rounded-md object-contain" />
          {shown.review && <p className="alert-warning">Wajah belum cocok saat absen, menunggu dicek.</p>}
          <div className="flex justify-between gap-2">
            <button type="button" disabled={open === 0} onClick={() => setOpen((open ?? 0) - 1)} className="btn btn-ghost px-4">
              Sebelumnya
            </button>
            <button type="button" disabled={open === photos.length - 1} onClick={() => setOpen((open ?? 0) + 1)} className="btn btn-ghost px-4">
              Berikutnya
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
