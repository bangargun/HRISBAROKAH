'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { duration, minutesSince, recentEvents, type LiveCrew, type LiveData, type LiveOutlet, type LiveStatus } from '@/lib/live';
import { H, W, rupiah, type LiveFloor } from '@/lib/live-floor';
import { photoSrc } from '@/components/ActivityPhotos';
import Dialog from '@/components/Dialog';
import { HeadFigures } from '@/components/ModulePage';
import { CardFact } from '@/components/OutletCard';
import { Resto, describe } from './resto';

const REFRESH_MS = 10_000;
const clock = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' });
const hhmm = (iso: string | null) => (iso ? clock.format(new Date(iso)) : 'Belum');

const count = (crew: LiveCrew[], ...s: LiveStatus[]) => crew.filter((p) => s.includes(p.status)).length;
/** Wajib masuk hari ini: semua kecuali yang libur, cuti, atau sakit. */
const expected = (crew: LiveCrew[]) => crew.length - count(crew, 'LEAVE', 'OFF');
const occupied = (f: LiveFloor) => new Set(f.orders.flatMap((o) => o.table ?? [])).size;
const isOffice = (o: LiveOutlet) => o.kind === 'KANTOR';
/** Restoran digelapkan di luar jam buka, kecuali masih ada kru yang absen masuk atau pesanan yang berjalan. */
const isClosed = (o: LiveOutlet, f: LiveFloor | undefined, now: number) => {
  if (count(o.crew, 'WORKING', 'BREAK') || f?.orders.length) return false;
  // Kantor buka selama ada staf yang seharusnya bekerja; jam yang belum diisi dianggap sepanjang hari
  if (isOffice(o)) return !o.crew.some((p) => p.status !== 'LEAVE' && p.status !== 'OFF' && (!p.workStart || now >= Date.parse(p.startAt)) && now < Date.parse(p.endAt));
  return now < Date.parse(o.openAt) || now >= Date.parse(o.closeAt);
};

/** Penanda live; berdetak sendiri supaya halaman tidak ikut digambar ulang tiap detik. */
function LiveMark({ since, failed }: { since: number; failed: boolean }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  return (
    <span className="flex items-center gap-2 text-sm">
      <span className={`h-2.5 w-2.5 rounded-full ${failed ? 'border-2 border-white' : 'animate-pulse bg-brand-400 motion-reduce:animate-none'}`} aria-hidden />
      <span>{failed ? 'Terputus' : 'LIVE'}, diperbarui <span className="tabular-nums">{Math.max(0, Math.round((now - since) / 1000))}</span> detik lalu</span>
    </span>
  );
}

/** Gambar satu restoran yang terus bergerak; berhenti saat `paused`. */
function Camera({ resto, full = false, paused = false, still, onHit, className }: {
  resto: Resto; full?: boolean; paused?: boolean; still: boolean; onHit?: (hit: ReturnType<Resto['hit']>) => void; className: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx || paused) return;
    let frame = 0;
    let drawn = 0;
    const style = getComputedStyle(el);
    const fonts = { sans: style.fontFamily, judul: style.getPropertyValue('--font-judul') || style.fontFamily };
    const fit = () => {
      const width = Math.round(el.clientWidth * Math.min(2, window.devicePixelRatio || 1));
      if (width && el.width !== width) {
        el.width = width;
        el.height = Math.round((width * H) / W);
        drawn = 0;
      }
    };
    const seen = new ResizeObserver(fit);
    const loop = (at: number) => {
      frame = requestAnimationFrame(loop);
      // Pengguna yang meminta gerak dikurangi: gambar diam, disegarkan dua kali sedetik
      if (still && drawn && at - drawn < 500) return;
      drawn = at;
      resto.step(at);
      resto.draw(ctx, fonts, full, el.clientWidth / W);
    };
    let live = true;
    // Tulisan di latar digambar sekali, jadi hurufnya harus sudah termuat
    document.fonts.ready.then(() => {
      if (!live) return;
      fit();
      seen.observe(el);
      frame = requestAnimationFrame(loop);
    });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      seen.disconnect();
    };
  }, [resto, full, paused, still]);
  return (
    <canvas
      ref={ref}
      aria-hidden
      className={className}
      onClick={onHit && ((e) => {
        const r = e.currentTarget.getBoundingClientRect();
        onHit(resto.hit(((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H));
      })}
    />
  );
}

function CrewDetail({ p, o, now, onClose }: { p: LiveCrew; o: LiveOutlet; now: number; onClose: () => void }) {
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
            {(!isOffice(o) || p.breaks.length > 0) && <CardFact label="Istirahat">
              {p.breaks.length ? p.breaks.map((b) => <span key={b.start} className="block">{hhmm(b.start)} sampai {b.end ? hhmm(b.end) : 'sekarang'}</span>) : 'Belum'}
            </CardFact>}
            <CardFact label="Absen pulang">{hhmm(p.clockOut)}</CardFact>
          </div>
        </div>
      </div>
      <button type="button" onClick={onClose} className="btn btn-secondary w-full">Tutup</button>
    </Dialog>
  );
}

function TableDetail({ id, floor, now, onClose }: { id: string; floor: LiveFloor; now: number; onClose: () => void }) {
  const table = floor.tables.find((t) => t.id === id);
  if (!table) return null;
  const orders = floor.orders.filter((o) => o.table === id);
  return (
    <Dialog title={`Meja ${table.label}, ${table.seats} kursi`} onClose={onClose}>
      {orders.length === 0 ? <p className="text-slate-700">Kosong. Belum ada pesanan yang tercatat di meja ini.</p> : orders.map((o) => (
        <div key={o.id} className="divide-y divide-slate-200">
          <CardFact label="Terisi">{duration(minutesSince(o.since, now))}, sejak {hhmm(o.since)}</CardFact>
          <CardFact label="Pesanan">{o.portions} porsi</CardFact>
          {o.amount !== null && <CardFact label="Nilai pesanan">{rupiah(o.amount)}</CardFact>}
        </div>
      ))}
      {orders.length > 0 && <p className="text-slate-600">Jumlah orang di gambar adalah perkiraan dari banyaknya porsi.</p>}
      <button type="button" onClick={onClose} className="btn btn-secondary w-full">Tutup</button>
    </Dialog>
  );
}

const GROUPS: [LiveStatus, string][] = [
  ['WORKING', 'Sedang bekerja'], ['BREAK', 'Istirahat'], ['NOT_YET', 'Belum datang'], ['ABSENT', 'Tidak hadir'],
  ['LEAVE', 'Cuti, izin, sakit'], ['DONE', 'Sudah pulang'], ['OFF', 'Libur atau tidak dijadwalkan'],
];

/** Isi gambar dalam bentuk tulisan: kejadian terakhir dan semua kru menurut keadaannya. */
function CrewList({ o, onPick, onClose }: { o: LiveOutlet; onPick: (id: string) => void; onClose: () => void }) {
  const events = recentEvents(o);
  return (
    <Dialog title={`Daftar ${isOffice(o) ? 'staf' : 'kru'} ${o.name}`} onClose={onClose} wide>
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        <section>
          <h3 className="mb-1 font-semibold text-slate-900">Baru saja</h3>
          {events.length === 0 ? <p className="text-slate-600">Belum ada yang absen hari ini.</p> : (
            <ul className="divide-y divide-slate-200">
              {events.map((e) => (
                <li key={e.key} className="flex gap-4 py-2"><time className="w-12 shrink-0 font-semibold tabular-nums">{hhmm(e.at)}</time><span><b className="font-semibold">{e.name}</b> {e.text}</span></li>
              ))}
            </ul>
          )}
        </section>
        <section>
          {GROUPS.map(([s, title]) => {
            const crew = o.crew.filter((p) => p.status === s);
            return crew.length > 0 && (
              <div key={s} className="border-t border-slate-200 py-2 first:border-0 first:pt-0">
                <h3 className="font-semibold text-slate-900">{title} ({crew.length})</h3>
                <p className="flex flex-wrap gap-x-4">
                  {crew.map((p) => <button key={p.employeeId} type="button" onClick={() => onPick(p.employeeId)} className="min-h-9 text-left text-slate-700 underline-offset-4 hover:underline">{p.fullName}</button>)}
                </p>
              </div>
            );
          })}
        </section>
      </div>
      <button type="button" onClick={onClose} className="btn btn-secondary w-full">Tutup</button>
    </Dialog>
  );
}

type Open = { crew: string } | { table: string } | 'list' | null;

/** Satu kamera memenuhi layar. */
function FullScreen({ o, floor, resto, now, still, mark, notice, place, onStep, onBack }: {
  o: LiveOutlet; floor?: LiveFloor; resto: Resto; now: number; still: boolean; mark: React.ReactNode; notice: React.ReactNode;
  /** Urutan resto ini di dinding kamera, mis. "2 dari 6"; kosong bila hanya ada satu resto. */
  place: string | null; onStep: (by: 1 | -1) => void; onBack: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<Open>(null);
  useEffect(() => ref.current?.showModal(), []);
  const crew = open && typeof open === 'object' && 'crew' in open ? o.crew.find((p) => p.employeeId === open.crew) : undefined;
  const close = () => setOpen(null);
  // Lewat close() supaya fokus kembali ke kamera yang tadi dibuka
  const back = () => ref.current?.close();
  return (
    <dialog
      ref={ref}
      aria-label={`Live Presensi ${o.name}`}
      onClose={onBack}
      onKeyDown={(e) => {
        if (!open && place && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
          e.preventDefault();
          onStep(e.key === 'ArrowLeft' ? -1 : 1);
        }
        if (e.key !== 'Escape') return;
        // Rincian yang terbuka ditutup dulu oleh Dialog; kameranya tetap
        e.preventDefault();
        if (!open) back();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none flex-col bg-[#1d1310] p-0 text-sm text-white open:flex"
    >
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-ink px-4 py-3 sm:px-6">
        <button type="button" onClick={back} className="btn btn-secondary">Semua kamera</button>
        {place && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => onStep(-1)} aria-label="Kamera sebelumnya" title="Kamera sebelumnya (panah kiri)" className="btn btn-secondary px-2.5"><ChevronLeft className="h-5 w-5" aria-hidden /></button>
            <span className="min-w-14 text-center tabular-nums">{place}</span>
            <button type="button" onClick={() => onStep(1)} aria-label="Kamera berikutnya" title="Kamera berikutnya (panah kanan)" className="btn btn-secondary px-2.5"><ChevronRight className="h-5 w-5" aria-hidden /></button>
          </div>
        )}
        <div className="min-w-0">
          <h2 aria-live="polite" className="font-judul text-xl font-bold leading-tight">{o.name}</h2>
          {mark}
        </div>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 lg:ml-auto">
          <HeadFigures figures={[
            ['Bekerja', `${count(o.crew, 'WORKING')} dari ${expected(o.crew)}`],
            ...(isOffice(o) ? [] : [['Istirahat', count(o.crew, 'BREAK')] as [string, React.ReactNode]]),
            ['Tidak hadir', count(o.crew, 'ABSENT')],
            ...(floor ? [['Meja terisi', `${occupied(floor)} dari ${floor.tables.length}`] as [string, React.ReactNode]] : []),
            ...(floor && floor.sales !== null ? [['Omzet hari ini', rupiah(floor.sales)] as [string, React.ReactNode]] : []),
          ]} />
          <button type="button" onClick={() => setOpen('list')} className="btn btn-secondary">Daftar {isOffice(o) ? 'staf' : 'kru'}</button>
        </div>
      </div>
      {notice}
      <p className="px-4 pt-3 lg:hidden">Geser gambar ke samping untuk melihat seluruh ruangan.</p>
      <div className="flex min-h-0 flex-1 overflow-auto">
        <Camera
          resto={resto}
          still={still}
          full
          onHit={(hit) => hit && setOpen(hit)}
          className="m-auto block aspect-video w-full min-w-[960px] max-w-[calc((100dvh-5.5rem)*16/9)] cursor-pointer font-sans"
        />
      </div>
      <div className="text-slate-900">
        {open === 'list' && <CrewList o={o} onPick={(id) => setOpen({ crew: id })} onClose={close} />}
        {crew && <CrewDetail p={crew} o={o} now={now} onClose={close} />}
        {floor && open && typeof open === 'object' && 'table' in open && <TableDetail id={open.table} floor={floor} now={now} onClose={close} />}
      </div>
    </dialog>
  );
}

/** Live Presensi: semua restoran dan Kantor sekaligus seperti dinding CCTV. Kru mengikuti absen, tamu mengikuti pesanan di MRIS. */
export default function LivePresensi() {
  const [data, setData] = useState<LiveData | null>(null);
  const [floors, setFloors] = useState<LiveFloor[]>([]);
  const [loadedAt, setLoadedAt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [floorError, setFloorError] = useState<string | null>(null);
  const [outletId, setOutletId] = useState<string | null>(null);
  const still = useMemo(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const restos = useRef(new Map<string, Resto>());

  const restoOf = (id: string) => {
    if (!restos.current.has(id)) restos.current.set(id, new Resto(still));
    return restos.current.get(id)!;
  };

  // Dimuat sendiri-sendiri: MRIS yang lambat atau mati tidak menahan data kru
  const load = useCallback(() => {
    apiFetch<LiveData>('/live-attendance').then((d) => {
      setData(d);
      setLoadedAt(Date.now());
      setError(null);
    }, (e: Error) => setError(e.message));
    apiFetch<{ outlets: LiveFloor[] }>('/live-attendance/floor').then((d) => {
      setFloors(d.outlets);
      setFloorError(null);
    }, (e: Error) => setFloorError(e.message));
  }, []);
  useEffect(() => {
    if (!data) return;
    const now = Date.parse(data.serverTime);
    for (const o of data.outlets) {
      const f = floors.find((x) => x.id === o.id);
      const resto = restoOf(o.id);
      resto.syncCrew(o, now);
      if (f) resto.syncFloor(f);
      resto.closed = isClosed(o, f, now);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, floors]);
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

  const outlets = data?.outlets ?? [];
  const now = data ? Date.parse(data.serverTime) : 0;
  const crew = outlets.flatMap((o) => o.crew);
  const at = outlets.findIndex((o) => o.id === outletId);
  const one = outlets[at];
  const notice = (error || floorError) && (
    <p role="alert" className="mx-4 mt-3 rounded-lg bg-white px-4 py-2.5 font-medium text-rose-800">
      {error ? `${error.replace(/\.?$/, '.')}${data ? ' Gambar di bawah adalah keadaan terakhir yang diterima.' : ''}`
        : `Meja dan tamu dari MRIS ${floors.length ? 'tidak diperbarui' : 'belum tampil'}: ${floorError!.replace(/\.?$/, '.')} Data kru tetap berjalan.`}
    </p>
  );
  const mark = <LiveMark since={loadedAt} failed={!!error} />;
  return (
    <div className="-m-4 min-h-[calc(100%+2rem)] bg-[#1d1310] text-sm text-white sm:-m-6 sm:min-h-[calc(100%+3rem)]">
      <header className="pita flex flex-wrap items-end justify-between gap-x-10 gap-y-4 bg-ink px-4 pb-5 pt-3 sm:px-8">
        <h2 className="sr-only">Live Presensi</h2>
        {data && mark}
        {data && <HeadFigures figures={[
          ['Sedang bekerja', `${count(crew, 'WORKING')} dari ${expected(crew)}`],
          ['Istirahat', count(crew, 'BREAK')],
          ['Belum datang', count(crew, 'NOT_YET')],
          ['Tidak hadir', count(crew, 'ABSENT')],
          ...(floors.length ? [['Meja terisi', `${floors.reduce((n, f) => n + occupied(f), 0)} dari ${floors.reduce((n, f) => n + f.tables.length, 0)}`] as [string, React.ReactNode]] : []),
          ...(floors.some((f) => f.sales !== null) ? [['Omzet hari ini', rupiah(floors.reduce((n, f) => n + (f.sales ?? 0), 0))] as [string, React.ReactNode]] : []),
        ]} />}
      </header>
      {!one && notice}
      {!data ? !error && <Loader2 className="m-8 h-6 w-6 animate-spin motion-reduce:animate-none" aria-label="Memuat" /> : outlets.length === 0 ? <p className="p-8">Belum ada outlet yang aktif.</p> : (
        <ul className={`grid gap-3 p-3 ${outlets.length > 1 ? 'md:grid-cols-2 xl:grid-cols-3' : ''}`}>
          {outlets.map((o) => {
            const f = floors.find((x) => x.id === o.id);
            return (
              <li key={o.id}>
                <button type="button" onClick={() => setOutletId(o.id)} aria-label={`Buka layar penuh ${o.name}`} className="flex h-full w-full flex-col overflow-hidden rounded-md border-2 border-[#4b332a] bg-[#2c1d18] text-left hover:border-brand-400 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-brand-400">
                  <Camera resto={restoOf(o.id)} still={still} paused={!!one} className="block aspect-video w-full font-sans" />
                  <span className="block px-3 pb-2.5 pt-2">
                    <span className="flex items-baseline justify-between gap-3">
                      <b className="font-judul text-base font-bold">{o.name}</b>
                      {f && f.sales !== null && <b className="shrink-0 font-judul text-base tabular-nums">{rupiah(f.sales)}</b>}
                    </span>
                    <span className="mt-0.5 flex flex-wrap gap-x-4 tabular-nums text-[#f1dfd3]">
                      <span>{count(o.crew, 'WORKING')} dari {expected(o.crew)} {isOffice(o) ? 'staf' : 'kru'} bekerja</span>
                      {count(o.crew, 'BREAK') > 0 && <span>{count(o.crew, 'BREAK')} istirahat</span>}
                      {count(o.crew, 'ABSENT') > 0 && <span>{count(o.crew, 'ABSENT')} tidak hadir</span>}
                      {f ? <span>{occupied(f)} dari {f.tables.length} meja terisi</span> : !floorError && !isOffice(o) && <span>Belum ada di MRIS</span>}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {one && (
        <FullScreen o={one} floor={floors.find((f) => f.id === one.id)} resto={restoOf(one.id)} now={now} still={still} mark={mark} notice={notice}
          place={outlets.length > 1 ? `${at + 1} dari ${outlets.length}` : null}
          onStep={(by) => setOutletId(outlets[(at + by + outlets.length) % outlets.length].id)} onBack={() => setOutletId(null)} />
      )}
    </div>
  );
}
