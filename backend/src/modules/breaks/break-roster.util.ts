import { BadRequestException } from '@nestjs/common';
import { daysBetween } from '../../common/utils/business-date.util';

export interface BreakSettings {
  breakLimitMins: number;
  breakWindowStart?: string | null;
  breakWindowEnd?: string | null;
  breakRosterEnabled?: boolean;
  // Mode manual: tanpa jendela / giliran, jam tiap kru diatur setiap hari
  breakManual?: boolean;
  // Sesi diisi manual [{ start, end, capacity }]; kosong = giliran dari jendela + durasi
  breakSessions?: unknown;
  weekdayWorkStart?: string;
  weekdayWorkEnd?: string;
  weekendWorkStart?: string;
  weekendWorkEnd?: string;
  holidayWorkStart?: string;
  holidayWorkEnd?: string;
}

export interface Slot {
  start: string; // HH:mm
  end: string;
  // Jumlah orang maksimal (sesi manual); kosong = tanpa batas
  capacity?: number;
}

/** Sesi manual yang tersimpan di cabang, urut jam mulai; [] bila tidak memakai sesi manual. */
export function manualSessions(o: BreakSettings): Slot[] {
  const raw = Array.isArray(o.breakSessions) ? o.breakSessions : [];
  return raw
    .filter((s): s is Slot => !!s && typeof s.start === 'string' && typeof s.end === 'string')
    .map((s) => ({ start: s.start, end: s.end, capacity: Number(s.capacity) || undefined }))
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** Giliran yang berlaku: sesi manual bila ada, selain itu dari jendela + durasi. */
export function slotsOf(o: BreakSettings): Slot[] {
  const manual = manualSessions(o);
  if (manual.length) return manual;
  return o.breakWindowStart && o.breakWindowEnd ? slotsFor(o.breakWindowStart, o.breakWindowEnd, o.breakLimitMins) : [];
}

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Giliran sepanjang durasi istirahat yang muat di jendela, berurutan dari awal jendela. */
export function slotsFor(windowStart: string, windowEnd: string, durationMins: number): Slot[] {
  const from = toMin(windowStart);
  const to = toMin(windowEnd);
  if (durationMins <= 0 || to <= from) return [];
  const slots: Slot[] = [];
  for (let t = from; t + durationMins <= to; t += durationMins) slots.push({ start: toHhmm(t), end: toHhmm(t + durationMins) });
  return slots;
}

/**
 * Jendela istirahat: diisi keduanya atau dikosongkan keduanya, selesai setelah mulai (tidak lewat
 * tengah malam), minimal satu durasi, dan berada di dalam jam kerja setiap jenis hari.
 */
export function assertBreakWindow(o: BreakSettings) {
  // Mode manual tidak memakai jendela / sesi; jam tiap kru dicek saat diatur
  if (o.breakRosterEnabled && o.breakManual) return;
  const start = o.breakWindowStart ?? null;
  const end = o.breakWindowEnd ?? null;
  if (!!start !== !!end) throw new BadRequestException('Isi jam mulai dan jam selesai istirahat keduanya, atau kosongkan keduanya');
  if (!start || !end) {
    if (o.breakRosterEnabled) throw new BadRequestException('Isi jendela istirahat sebelum mengaktifkan pembagian giliran');
    return;
  }
  if (toMin(end) <= toMin(start)) throw new BadRequestException('Jam selesai istirahat harus setelah jam mulai (tidak lewat tengah malam)');
  const manual = manualSessions(o);
  if (manual.length) {
    for (const [i, s] of manual.entries()) {
      if (toMin(s.end) <= toMin(s.start)) throw new BadRequestException(`Sesi ${i + 1}: jam selesai harus setelah jam mulai`);
      assertWithinWork(o, s.start, s.end, `Sesi istirahat ${s.start}–${s.end}`);
    }
    return;
  }
  if (slotsFor(start, end, o.breakLimitMins).length === 0) {
    throw new BadRequestException(`Jendela istirahat ${start}–${end} lebih pendek dari durasi istirahat ${o.breakLimitMins} menit`);
  }
  assertWithinWork(o, start, end, `Jendela istirahat ${start}–${end}`);
}

function assertWithinWork(o: BreakSettings, start: string, end: string, what: string) {
  const days = { weekday: 'hari kerja', weekend: 'akhir pekan', holiday: 'libur nasional' } as const;
  for (const [key, label] of Object.entries(days)) {
    const ws = (o as unknown as Record<string, string | undefined>)[`${key}WorkStart`];
    const we = (o as unknown as Record<string, string | undefined>)[`${key}WorkEnd`];
    if (!ws || !we) continue;
    const workFrom = toMin(ws);
    let workTo = toMin(we);
    if (workTo <= workFrom) workTo += 24 * 60; // jam kerja lewat tengah malam
    let a = toMin(start);
    let b = toMin(end);
    if (a < workFrom) {
      a += 24 * 60;
      b += 24 * 60;
    }
    if (a < workFrom || b > workTo) {
      throw new BadRequestException(`${what} di luar jam kerja ${label} (${ws}–${we})`);
    }
  }
}

/**
 * Bagi kru ke giliran. `crew` sudah diurutkan per jabatan lalu nama, sehingga pembagian bergilir
 * menaruh jabatan yang sama di giliran berbeda dan jumlah per giliran selisih paling banyak 1.
 * Titik mulai bergeser satu giliran setiap hari: kru yang kemarin di giliran ke-n hari ini di n+1.
 */
export function assignSlots<T>(crew: T[], slotCount: number, ymd: string): Array<{ member: T; slot: number }> {
  if (slotCount <= 0) return [];
  const offset = ((daysBetween('2000-01-01', ymd) % slotCount) + slotCount) % slotCount;
  return crew.map((member, i) => ({ member, slot: (i + offset) % slotCount }));
}

/**
 * Seperti assignSlots, tetapi giliran yang sudah penuh (capacity) dilewati. Bila semua penuh, sisanya
 * masuk ke giliran paling sepi. `counts` = isi giliran yang sudah ada (diubah di tempat).
 */
export function assignWithCapacity<T>(crew: T[], slots: Slot[], ymd: string, counts: number[] = slots.map(() => 0)): Array<{ member: T; slot: number }> {
  const n = slots.length;
  if (n === 0) return [];
  let cursor = ((daysBetween('2000-01-01', ymd) % n) + n) % n;
  return crew.map((member) => {
    let slot = -1;
    for (let k = 0; k < n; k++) {
      const s = (cursor + k) % n;
      if (!slots[s].capacity || counts[s] < slots[s].capacity!) {
        slot = s;
        break;
      }
    }
    if (slot < 0) slot = leastLoaded(counts);
    else cursor = slot + 1;
    counts[slot]++;
    return { member, slot };
  });
}

/** Giliran dengan orang paling sedikit (seri: yang paling awal), untuk kru yang dijadwalkan belakangan. */
export function leastLoaded(counts: number[]): number {
  let best = 0;
  for (let i = 1; i < counts.length; i++) if (counts[i] < counts[best]) best = i;
  return best;
}
