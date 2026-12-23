import { useEffect, useMemo, useRef, useState } from 'react';
import { getSessionUser } from './auth';
import { AdminRequest, AdminRequestsStore, actionFor } from './requests';

export interface Inbox {
  /** Pengajuan yang menunggu keputusan akun ini, terbaru di atas. */
  awaiting: AdminRequest[];
  /** Id yang belum pernah dilihat di perangkat ini. */
  unread: Set<string>;
  /** Pengajuan yang masuk selagi halaman terbuka, untuk pemberitahuan. */
  arrivals: AdminRequest[];
  dismiss: () => void;
}

/** Kotak masuk pengajuan: mana yang baru, dan mana yang baru saja datang. `reading`: halaman Persetujuan sedang terbuka. */
export function useInbox(store: AdminRequestsStore, reading: boolean): Inbox {
  const user = getSessionUser();
  const role = user?.role;
  const key = `hris.inboxSeen.${user?.id}`;
  const { requests, loading, error } = store;
  const awaiting = useMemo(() => requests.filter((r) => actionFor(r, role)), [requests, role]);
  const ready = !loading && !error;

  const [seen, setSeen] = useState<string[] | null>(null);
  useEffect(() => {
    try {
      setSeen(JSON.parse(localStorage.getItem(key) ?? '[]'));
    } catch {
      setSeen([]);
    }
  }, [key]);
  const unread = useMemo(() => new Set(seen ? awaiting.map((r) => r.id).filter((id) => !seen.includes(id)) : []), [awaiting, seen]);

  // Membuka Persetujuan berarti semua yang menunggu sudah terlihat
  useEffect(() => {
    if (!reading || !ready || unread.size === 0) return;
    const next = awaiting.map((r) => r.id);
    setSeen(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Penyimpanan penuh atau diblokir: tanda baru muncul lagi saat halaman dibuka ulang
    }
  }, [reading, ready, unread, awaiting, key]);

  const known = useRef<Set<string> | null>(null);
  const [arrived, setArrived] = useState<string[]>([]);
  useEffect(() => {
    if (!ready) return;
    const before = known.current;
    known.current = new Set(awaiting.map((r) => r.id));
    if (!before) return;
    const fresh = awaiting.map((r) => r.id).filter((id) => !before.has(id));
    if (fresh.length) setArrived((a) => [...fresh, ...a]);
  }, [awaiting, ready]);
  const arrivals = useMemo(() => (reading ? [] : awaiting.filter((r) => arrived.includes(r.id))), [reading, awaiting, arrived]);
  useEffect(() => {
    if (reading) setArrived([]);
  }, [reading]);

  // Jumlah yang baru tampil di judul tab browser
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, '');
    document.title = unread.size ? `(${unread.size}) ${base}` : base;
    return () => {
      document.title = base;
    };
  }, [unread.size]);

  return { awaiting, unread, arrivals, dismiss: () => setArrived([]) };
}
