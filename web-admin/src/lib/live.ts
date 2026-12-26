/** Live Presensi: bentuk data server dan hitungan letak tokoh di gambar restoran. */
export type LiveStatus = 'WORKING' | 'BREAK' | 'NOT_YET' | 'ABSENT' | 'DONE' | 'LEAVE' | 'OFF';

export interface LiveCrew {
  employeeId: string;
  fullName: string;
  /** 'Laki-laki', 'Perempuan', atau null bila belum diisi */
  gender: string | null;
  position: string;
  area: 'KITCHEN' | 'SERVICE' | 'CASHIER' | 'OFFICE';
  /** Cabang asal bila hari ini bertugas di cabang lain */
  homeOutletName: string | null;
  status: LiveStatus;
  leaveType: string | null;
  /** Jam kerja orang ini; null = jam staf Kantor belum diisi */
  workStart: string | null;
  workEnd: string | null;
  startAt: string;
  endAt: string;
  clockIn: string | null;
  clockOut: string | null;
  lateMinutes: number;
  breaks: { start: string; end: string | null }[];
  photoUrl: string | null;
}

export interface LiveOutlet {
  id: string;
  name: string;
  kind: 'RESTO' | 'KANTOR';
  breakLimitMins: number;
  workStart: string;
  workEnd: string;
  startAt: string;
  endAt: string;
  /** Jam buka untuk tamu */
  open: string;
  openAt: string;
  closeAt: string;
  crew: LiveCrew[];
}

export interface LiveData {
  serverTime: string;
  outlets: LiveOutlet[];
}

/** AWAY = tidak digambar (sudah pulang atau libur). */
export type Zone = 'KITCHEN' | 'CASHIER' | 'SERVICE' | 'OFFICE' | 'BREAK' | 'NOT_YET' | 'ABSENT' | 'AWAY';

export const zoneOf = (p: Pick<LiveCrew, 'status' | 'area'>): Zone =>
  p.status === 'WORKING' ? p.area : p.status === 'BREAK' || p.status === 'NOT_YET' ? p.status : p.status === 'ABSENT' || p.status === 'LEAVE' ? 'ABSENT' : 'AWAY';

const minutes = (ms: number) => Math.max(0, Math.floor(ms / 60_000));

/** Total menit istirahat hari ini, termasuk yang sedang berjalan. */
export const breakMinutes = (p: Pick<LiveCrew, 'breaks'>, now: number) =>
  minutes(p.breaks.reduce((ms, b) => ms + (b.end ? Date.parse(b.end) : now) - Date.parse(b.start), 0));

/** "52 mnt" atau "2 j 5 mnt". */
export const duration = (mins: number) => (mins < 60 ? `${mins} mnt` : `${Math.floor(mins / 60)} j${mins % 60 ? ` ${mins % 60} mnt` : ''}`);

export const minutesSince = (iso: string, now: number) => minutes(now - Date.parse(iso));

/** Meja kerja di gambar Kantor: satu per staf, tiga di tiap sisi lorong `cx`. */
export function officeDesks(staff: number, cx: number): [number, number][] {
  const rows = Math.max(1, Math.ceil(staff / 6));
  const gap = Math.min(140, 420 / rows);
  return Array.from({ length: Math.max(1, staff) }, (_, i) => {
    const col = i % 6;
    return [cx + (col < 3 ? -160 - col * 230 : 160 + (col - 3) * 215), 430 + Math.floor(i / 6) * gap];
  });
}

export type Slots = Record<string, { zone: Zone; slot: number }>;

/** Tempat tiap kru di zonanya. Yang zonanya tetap tidak bergeser; yang baru mengisi tempat kosong pertama. */
export function assignSlots(prev: Slots, crew: Pick<LiveCrew, 'employeeId' | 'status' | 'area'>[]): Slots {
  const next: Slots = {};
  const count: Partial<Record<Zone, number>> = {};
  for (const p of crew) count[zoneOf(p)] = (count[zoneOf(p)] ?? 0) + 1;
  const taken = new Set<string>();
  for (const p of crew) {
    const zone = zoneOf(p);
    const old = prev[p.employeeId];
    // Tempat di luar jumlah kru sekarang dilepas, supaya barisnya tidak bolong
    if (old?.zone === zone && old.slot < count[zone]!) {
      next[p.employeeId] = old;
      taken.add(`${zone}${old.slot}`);
    }
  }
  for (const p of crew) {
    if (next[p.employeeId]) continue;
    const zone = zoneOf(p);
    let slot = 0;
    while (taken.has(`${zone}${slot}`)) slot++;
    taken.add(`${zone}${slot}`);
    next[p.employeeId] = { zone, slot };
  }
  return next;
}

/** Nama pendek di bawah tokoh; nama depan yang sama di satu cabang dibedakan dengan kata kedua. */
export function shortNames(crew: Pick<LiveCrew, 'employeeId' | 'fullName'>[]): Record<string, string> {
  const words = crew.map((p) => p.fullName.trim().split(/\s+/));
  const seen = new Map<string, number>();
  for (const [first] of words) seen.set(first.toLowerCase(), (seen.get(first.toLowerCase()) ?? 0) + 1);
  const cut = (s: string) => (s.length > 11 ? `${s.slice(0, 10)}…` : s);
  return Object.fromEntries(
    crew.map((p, i) => {
      const [first, second] = words[i];
      const vague = seen.get(first.toLowerCase())! > 1 || first.replace('.', '').length < 3 || /^m(uh|och)/i.test(first);
      return [p.employeeId, cut(second && vague ? `${first[0]}. ${second}` : first)];
    }),
  );
}

export interface LiveEvent { key: string; at: string; name: string; text: string }

/** Kejadian terbaru satu cabang, dibaca dari jam absen dan istirahat. */
export function recentEvents(o: LiveOutlet, limit = 8): LiveEvent[] {
  return o.crew
    .flatMap((p) => {
      const ev = (at: string | null, text: string) => (at ? [{ key: `${p.employeeId}${at}${text}`, at, name: p.fullName, text }] : []);
      return [
        ...ev(p.clockIn, p.lateMinutes ? `absen masuk, telat ${duration(p.lateMinutes)}` : 'absen masuk'),
        ...ev(p.clockOut, 'absen pulang'),
        ...p.breaks.flatMap((b) => [...ev(b.start, 'mulai istirahat'), ...ev(b.end, 'selesai istirahat')]),
      ];
    })
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}
