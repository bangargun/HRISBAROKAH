'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Maximize2, Tablet, Wifi, WifiOff } from 'lucide-react';
import { TABLET_THEME } from '@/lib/tabletTheme';
import { apiFetch } from '@/lib/api';
import { BACKEND_API } from '@/lib/auth';
import Board from '@/components/kiosk/Board';
import type { BootstrapPayload } from '@/lib/kiosk/types';

const REFRESH_MS = 5_000;
// Ukuran layar tablet cabang (landscape); papan digambar di ukuran ini lalu diperkecil utuh
const TABLET_W = 1280;
const TABLET_H = 800;
const UPLOADS_ORIGIN = BACKEND_API.replace(/\/api\/v1\/?$/, '');

interface MonitorData {
  outlet: { id: string; name: string };
  serverTime: string;
  devices: {
    id: string;
    name: string;
    pairedAt: string;
    lastSeenAt: string | null;
    pendingCount: number | null;
    pendingReportedAt: string | null;
    online: boolean;
  }[];
  events: {
    id: string;
    type: 'CLOCK_IN' | 'BREAK_START' | 'BREAK_END' | 'CLOCK_OUT';
    method: string;
    effectiveTime: string;
    receivedAt: string;
    status: string;
    photoPath: string | null;
    device: { name: string } | null;
    employee: { fullName: string };
  }[];
  board: BootstrapPayload;
}

const TYPE_LABEL: Record<string, string> = { CLOCK_IN: 'Masuk', BREAK_START: 'Mulai istirahat', BREAK_END: 'Selesai istirahat', CLOCK_OUT: 'Pulang' };
const METHOD_LABEL: Record<string, string> = { FACE_LOCAL: 'Wajah', FACE_SERVER: 'Wajah', PIN: 'Nama + PIN' };
const time = (iso: string) => new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
const dayTime = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Pantau tablet absen cabang: status tablet, papan persis seperti di tablet, dan absen terbaru. Diperbarui tiap 5 detik. */
export default function TabletMonitorModule() {
  const [outlets, setOutlets] = useState<{ id: string; name: string }[] | null>(null);
  const [outletId, setOutletId] = useState('');
  const [data, setData] = useState<MonitorData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  // Selisih jam server dan jam browser, agar jam papan berdetik sesuai server
  const [offsetMs, setOffsetMs] = useState(0);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date(Date.now() + offsetMs)), 1000);
    return () => clearInterval(t);
  }, [offsetMs]);

  useEffect(() => {
    apiFetch<{ id: string; name: string }[]>('/outlets')
      .then((list) => {
        // Server sudah membatasi kepala cabang ke cabangnya sendiri
        setOutlets(list);
        setOutletId((cur) => cur || list[0]?.id || '');
      })
      .catch((e) => setError((e as Error).message));
  }, []);

  const load = useCallback(async () => {
    if (!outletId) return;
    try {
      const d = await apiFetch<MonitorData>(`/kiosk-monitor/${outletId}`);
      setData(d);
      setOffsetMs(Date.parse(d.serverTime) - Date.now());
      setUpdatedAt(new Date());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [outletId]);

  useEffect(() => {
    setData(null);
    load();
    const timer = setInterval(() => {
      // Tab tersembunyi tidak perlu memuat ulang
      if (document.visibilityState === 'visible') load();
    }, REFRESH_MS);
    // Kembali ke tab ini: langsung muat
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  if (outlets && outlets.length === 0) {
    return <p className="empty-state card">Belum ada cabang. Tambahkan cabang dan pasangkan tablet absennya di menu Cabang.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex w-full items-center gap-2 text-sm sm:w-auto">
          <span className="font-medium text-slate-700">Cabang</span>
          <select value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input min-w-0 flex-1" disabled={!outlets}>
            {outlets?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        <span className="text-xs text-slate-500">
          {updatedAt ? (
            <>
              <span className="mr-1 inline-block h-2 w-2 animate-pulse rounded-full bg-rose-500 align-middle" aria-hidden />
              <span className="font-semibold text-rose-700">LIVE</span> · diperbarui{' '}
              {Math.max(0, Math.round((Date.now() - updatedAt.getTime()) / 1000))} detik lalu
            </>
          ) : (
            'Memuat…'
          )}
        </span>
      </div>

      {error && <p role="alert" className="alert-error">{error}</p>}

      {!data ? (
        <Loader2 className="h-6 w-6 animate-spin text-slate-500" aria-label="Memuat" />
      ) : (
        <>
          <section className="card p-4" aria-labelledby="tablet-status">
            <h2 id="tablet-status" className="mb-3 text-sm font-semibold text-slate-900">Tablet di {data.outlet.name}</h2>
            {data.devices.length === 0 ? (
              <p className="text-sm text-slate-600">Belum ada tablet yang dipasangkan. Pasangkan dari menu Cabang → Tablet absen.</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.devices.map((d) => (
                  <li key={d.id} className="flex items-start gap-3 rounded-md border border-slate-200 p-3">
                    <Tablet className="mt-0.5 h-5 w-5 text-slate-500" aria-hidden />
                    <div className="min-w-0 text-sm">
                      <div className="font-medium text-slate-900">{d.name}</div>
                      <div className={`flex items-center gap-1 ${d.online ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {d.online ? <Wifi className="h-3.5 w-3.5" aria-hidden /> : <WifiOff className="h-3.5 w-3.5" aria-hidden />}
                        {d.online ? 'Terhubung' : d.lastSeenAt ? `Terputus sejak ${dayTime(d.lastSeenAt)}` : 'Belum pernah terhubung'}
                      </div>
                      <div className="text-xs text-slate-500">
                        {d.pendingCount ? `${d.pendingCount} absen belum terkirim (laporan ${dayTime(d.pendingReportedAt!)})` : 'Tidak ada absen yang tertahan'}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <section aria-labelledby="board-preview" className="space-y-2">
              <h2 id="board-preview" className="text-sm font-semibold text-slate-900">Tampilan papan tablet</h2>
              <TabletFrame>
                <Board
                  preview
                  config={{ token: '', deviceId: '', deviceName: 'Pratinjau dari data server', outletName: data.outlet.name, offsetMs, lastSyncAt: data.serverTime }}
                  sync={null}
                  bootstrap={data.board}
                  queued={[]}
                  now={now}
                  onAbsen={() => undefined}
                  onOtherOutlet={() => undefined}
                  onSwapBreak={() => undefined}
                  onOpenRecap={() => undefined}
                />
              </TabletFrame>
              <p className="text-xs text-slate-500">
                Hanya tampilan: tombol absen tidak aktif. Absen yang masih tertahan di tablet (belum terkirim) belum terlihat di sini.
              </p>
            </section>

            <section className="card overflow-hidden" aria-labelledby="recent-events">
              <h2 id="recent-events" className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900">Absen terbaru</h2>
              {data.events.length === 0 ? (
                <p className="empty-state">Belum ada absen dari tablet cabang ini.</p>
              ) : (
                <ul className="max-h-[600px] divide-y divide-slate-100 overflow-y-auto">
                  {data.events.map((e) => (
                    <li key={e.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                      {e.photoPath ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`${UPLOADS_ORIGIN}${e.photoPath}`} alt="" className="h-10 w-10 rounded object-cover" loading="lazy" />
                      ) : (
                        <div className="h-10 w-10 rounded bg-slate-100" aria-hidden />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-slate-900">{e.employee.fullName}</div>
                        <div className="text-xs text-slate-500">
                          {TYPE_LABEL[e.type] ?? e.type} · {METHOD_LABEL[e.method] ?? e.method} · {e.device?.name ?? 'HP kru'}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="tabular-nums text-slate-900">{time(e.effectiveTime)}</div>
                        {e.status === 'NEEDS_REVIEW' && <span className="badge badge-warning">Perlu ditinjau</span>}
                        {e.status === 'REJECTED' && <span className="badge badge-danger">Ditolak</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

/** Bingkai tablet: isi digambar di ukuran layar tablet lalu diperkecil utuh mengikuti lebar; bisa layar penuh. */
function TabletFrame({ children }: { children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = outer.current;
    if (!el) return;
    const fit = () => {
      const full = document.fullscreenElement === el;
      setScale(full ? Math.min(el.clientWidth / TABLET_W, el.clientHeight / TABLET_H) : el.clientWidth / TABLET_W);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    document.addEventListener('fullscreenchange', fit);
    return () => {
      ro.disconnect();
      document.removeEventListener('fullscreenchange', fit);
    };
  }, []);

  return (
    <div className="space-y-2">
      <div ref={outer} className={`${TABLET_THEME} flex items-center justify-center overflow-hidden rounded-2xl border-[10px] border-ink bg-ink`}>
        <div style={{ width: TABLET_W * scale, height: TABLET_H * scale }}>
          <div
            className="overflow-hidden bg-ink text-slate-100"
            style={{ width: TABLET_W, height: TABLET_H, transform: `scale(${scale})`, transformOrigin: 'top left' }}
          >
            {children}
          </div>
        </div>
      </div>
      <button type="button" onClick={() => outer.current?.requestFullscreen?.()} className="btn btn-secondary">
        <Maximize2 className="h-4 w-4" aria-hidden /> Layar penuh
      </button>
    </div>
  );
}
