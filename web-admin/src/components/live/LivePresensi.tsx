'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { recentEvents, type LiveCrew, type LiveData, type LiveOutlet, type LiveStatus } from '@/lib/live';
import { photoSrc } from '@/components/ActivityPhotos';
import Dialog from '@/components/Dialog';
import ModulePage from '@/components/ModulePage';
import OutletCard, { CardFact, OutletCards, outletTint } from '@/components/OutletCard';
import Scene, { MiniScene, describe } from './Scene';

const REFRESH_MS = 10_000;
const clock = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' });
const hhmm = (iso: string | null) => (iso ? clock.format(new Date(iso)) : 'Belum');

const count = (crew: LiveCrew[], ...s: LiveStatus[]) => crew.filter((p) => s.includes(p.status)).length;
/** Wajib masuk hari ini: semua kecuali yang libur, cuti, atau sakit. */
const expected = (crew: LiveCrew[]) => crew.length - count(crew, 'LEAVE', 'OFF');

/** Penanda live; berdetak sendiri supaya gambar restoran tidak ikut digambar ulang tiap detik. */
function LiveMark({ since, failed }: { since: number; failed: boolean }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  return (
    <span className="ml-auto flex items-center gap-2 self-center text-sm">
      <span className={`h-2.5 w-2.5 rounded-full ${failed ? 'border-2 border-white' : 'animate-pulse bg-brand-400'}`} aria-hidden />
      <span>{failed ? 'Terputus' : 'LIVE'}, diperbarui <span className="tabular-nums">{Math.max(0, Math.round((now - since) / 1000))}</span> detik lalu</span>
    </span>
  );
}

function Detail({ p, o, now, onClose }: { p: LiveCrew; o: LiveOutlet; now: number; onClose: () => void }) {
  return (
    <Dialog title={p.fullName} onClose={onClose}>
      <div className="flex gap-4">
        {p.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoSrc(p.photoUrl)} alt={`Foto absen masuk ${p.fullName}`} className="h-36 w-28 shrink-0 rounded-md bg-slate-200 object-cover" />
        ) : (
          <div className="flex h-36 w-28 shrink-0 items-center justify-center rounded-md border border-slate-300 p-2 text-center text-xs text-slate-600">Belum ada foto absen hari ini</div>
        )}
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-900">{describe(p, o, now)}</p>
          <p className="mb-2 text-slate-600">{p.position}{p.homeOutletName && `, dari ${p.homeOutletName}`}</p>
          <div className="divide-y divide-slate-200">
            <CardFact label="Absen masuk">{hhmm(p.clockIn)}</CardFact>
            <CardFact label="Telat">{p.lateMinutes ? `${p.lateMinutes} mnt` : 'Tidak'}</CardFact>
            <CardFact label="Istirahat">
              {p.breaks.length ? p.breaks.map((b) => <span key={b.start} className="block">{hhmm(b.start)} sampai {b.end ? hhmm(b.end) : 'sekarang'}</span>) : 'Belum'}
            </CardFact>
            <CardFact label="Absen pulang">{hhmm(p.clockOut)}</CardFact>
          </div>
        </div>
      </div>
      <button type="button" onClick={onClose} className="btn btn-secondary w-full">Tutup</button>
    </Dialog>
  );
}

const AWAY: [LiveStatus, string][] = [['ABSENT', 'Tidak hadir'], ['LEAVE', 'Cuti, izin, sakit'], ['DONE', 'Sudah pulang'], ['OFF', 'Libur atau tidak dijadwalkan']];

function OneOutlet({ o, now, onOpen }: { o: LiveOutlet; now: number; onOpen: (p: LiveCrew) => void }) {
  const events = recentEvents(o);
  const away = AWAY.map(([s, title]) => ({ title, crew: o.crew.filter((p) => p.status === s) })).filter((g) => g.crew.length);
  return (
    <div className="flex flex-col gap-5 p-4 sm:px-8 sm:py-6">
      <p className="text-slate-600 lg:hidden">Geser gambar ke samping untuk melihat ruang makan dan tempat istirahat.</p>
      <Scene key={o.id} outlet={o} now={now} onOpen={onOpen} />
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl bg-white p-5">
          <h3 className="mb-2 font-judul text-lg font-bold text-slate-900">Baru saja</h3>
          {events.length === 0 ? <p className="text-slate-600">Belum ada yang absen hari ini.</p> : (
            <ul className="divide-y divide-slate-200">
              {events.map((e) => (
                <li key={e.key} className="flex gap-4 py-2"><time className="w-12 shrink-0 font-semibold tabular-nums">{hhmm(e.at)}</time><span><b className="font-semibold">{e.name}</b> {e.text}</span></li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded-2xl bg-white p-5">
          <h3 className="mb-2 font-judul text-lg font-bold text-slate-900">Tidak di restoran</h3>
          {away.length === 0 ? <p className="text-slate-600">Semua kru ada di restoran atau belum jam masuk.</p> : away.map((g) => (
            <div key={g.title} className="border-t border-slate-200 py-2.5 first-of-type:border-0">
              <h4 className="font-semibold text-slate-900">{g.title} ({g.crew.length})</h4>
              <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                {g.crew.map((p) => <button key={p.employeeId} type="button" onClick={() => onOpen(p)} className="min-h-8 text-left text-slate-700 underline-offset-4 hover:underline">{p.fullName}</button>)}
              </p>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

/** Live Presensi: siapa yang bekerja, istirahat, belum datang, dan tidak hadir saat ini, digambar sebagai suasana restoran. */
export default function LivePresensi() {
  const [data, setData] = useState<LiveData | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [outletId, setOutletId] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<LiveData>('/live-attendance'));
      setLoadedAt(Date.now());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
    const refresh = () => document.visibilityState === 'visible' && load();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [load]);

  const alert = error && <p role="alert" className="alert-error m-4 sm:mx-8">{error.replace(/\.?$/, '.')}{data && ' Gambar di bawah adalah keadaan terakhir yang diterima.'}</p>;
  if (!data) {
    return <ModulePage title="Live Presensi">{alert || <Loader2 className="m-8 h-6 w-6 animate-spin text-slate-500" aria-label="Memuat" />}</ModulePage>;
  }

  const { outlets } = data;
  const now = Date.parse(data.serverTime);
  const one = outlets.length === 1 ? outlets[0] : outlets.find((o) => o.id === outletId);
  const crew = one ? one.crew : outlets.flatMap((o) => o.crew);
  const opened = one?.crew.find((p) => p.employeeId === openId);
  return (
    <ModulePage
      title={one?.name ?? 'Semua outlet'}
      total={[`dari ${expected(crew)} kru terjadwal sedang bekerja`, count(crew, 'WORKING')]}
      figures={[
        ['Istirahat', count(crew, 'BREAK')],
        ['Belum datang', count(crew, 'NOT_YET')],
        ['Tidak hadir', count(crew, 'ABSENT')],
        ['Sudah pulang', count(crew, 'DONE')],
        ['Libur, cuti, sakit', count(crew, 'LEAVE', 'OFF')],
      ]}
      bar={
        <>
          {outlets.length > 1 && (
            <select aria-label="Outlet" value={one?.id ?? ''} onChange={(e) => setOutletId(e.target.value)} className="input font-medium sm:w-auto sm:min-w-[20rem]">
              <option value="">Semua outlet</option>
              {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          )}
          <LiveMark since={loadedAt} failed={!!error} />
        </>
      }
    >
      {alert}
      {one ? (
        <OneOutlet o={one} now={now} onOpen={(p) => setOpenId(p.employeeId)} />
      ) : outlets.length === 0 ? (
        <p className="p-8 text-slate-600">Belum ada outlet yang aktif.</p>
      ) : (
        <OutletCards>
          {outlets.map((o) => (
            <OutletCard key={o.id} tint={outletTint(o.name)} name={o.name} total={[count(o.crew, 'WORKING'), 'sedang bekerja']} onOpen={() => setOutletId(o.id)}>
              <span className="-mx-4 -mt-4 mb-2 block"><MiniScene crew={o.crew} /></span>
              <CardFact label="Istirahat">{count(o.crew, 'BREAK')}</CardFact>
              <CardFact label="Belum datang">{count(o.crew, 'NOT_YET')}</CardFact>
              <CardFact label="Tidak hadir" tone={count(o.crew, 'ABSENT') ? 'text-rose-700' : undefined}>{count(o.crew, 'ABSENT')}</CardFact>
            </OutletCard>
          ))}
        </OutletCards>
      )}
      {one && opened && <Detail p={opened} o={one} now={now} onClose={() => setOpenId(null)} />}
    </ModulePage>
  );
}
