import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from './api';

export interface LateCrew {
  key: string;
  kind: 'CLOCK_IN' | 'BREAK';
  outletName: string;
  employeeId: string;
  fullName: string;
  position: string;
  since: string;
  breakLimitMins: number;
  minutes: number;
  phone: string;
  contacted: { by: string; role: string; at: string } | null;
}

export const clock = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)).replace(':', '.');

/** Nomor HP Indonesia menjadi 62...; null bila bukan nomor yang bisa dihubungi. */
export function intlPhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, '').replace(/^0/, '62').replace(/^8/, '628');
  return /^62\d{8,13}$/.test(digits) ? digits : null;
}

export function waLink(phone: string, p: Pick<LateCrew, 'kind' | 'fullName' | 'since' | 'minutes' | 'breakLimitMins'>, sender: string) {
  const what =
    p.kind === 'BREAK'
      ? `Waktu istirahat ${p.breakLimitMins} menit sudah lewat ${p.minutes} menit dan Anda belum absen kembali.`
      : `Jam masuk ${clock(p.since)} sudah lewat ${p.minutes} menit dan Anda belum absen masuk.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(`Halo ${p.fullName}, saya ${sender}. ${what} Apakah ada kendala?`)}`;
}

export interface LateCrewStore {
  crew: LateCrew[];
  /** Catat bahwa akun ini menghubungi kru tersebut. */
  contact: (key: string) => Promise<void>;
}

export const LateCrewContext = createContext<LateCrewStore>({ crew: [], contact: async () => {} });
export const useLateCrew = () => useContext(LateCrewContext);

/** Daftar kru yang perlu dihubungi, diperbarui tiap menit selama halaman terlihat. */
export function useLateCrewStore(enabled: boolean): LateCrewStore {
  const [crew, setCrew] = useState<LateCrew[]>([]);
  const load = useCallback(
    // Gagal dimuat: daftar terakhir tetap tampil, dicoba lagi semenit kemudian
    () => apiFetch<LateCrew[]>('/live-attendance/late').then((list) => setCrew(list ?? [])).catch(() => undefined),
    [],
  );
  useEffect(() => {
    if (!enabled) return setCrew([]);
    const refresh = () => document.visibilityState === 'visible' && void load();
    refresh();
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [enabled, load]);
  const contact = useCallback(
    async (key: string) => {
      await apiFetch('/live-attendance/late/contact', { method: 'POST', body: JSON.stringify({ key }) });
      await load();
    },
    [load],
  );
  return { crew, contact };
}
