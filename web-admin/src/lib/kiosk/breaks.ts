// Jadwal istirahat di tablet (sama dengan BreakRosterService.outside di backend).
import type { BootstrapPayload, BootstrapTodayRow, BreakSession } from './types';
import { businessDate, type CurrentDay, type StatusEvent } from './status';
import { noBreakAfter } from './today';

// Boleh mulai istirahat paling cepat 10 menit sebelum sesi
const EARLY_TOLERANCE_MS = 10 * 60_000;

/** Sesi istirahat kru hari ini; null bila cabang tidak membagi giliran atau kru tidak punya sesi. */
export function sessionOf(bootstrap: BootstrapPayload, employeeId: string, at: Date): BreakSession | null {
  const roster = bootstrap.breakRoster;
  if (!roster || roster.date !== businessDate(at)) return null;
  return roster.sessions.find((s) => s.crew.some((c) => c.employeeId === employeeId)) ?? null;
}

/** Alasan penolakan bila kru memulai istirahat di luar sesinya; null = boleh. */
export function breakBlockedReason(bootstrap: BootstrapPayload, employeeId: string, at: Date): string | null {
  const s = sessionOf(bootstrap, employeeId, at);
  if (!s) return null;
  const t = at.getTime();
  if (t < Date.parse(s.startAt) - EARLY_TOLERANCE_MS) return `Belum waktunya istirahat. Sesi istirahat Anda ${s.start}–${s.end}.`;
  if (t >= Date.parse(s.endAt)) return `Sesi istirahat Anda (${s.start}–${s.end}) sudah lewat. Hubungi Kepala Cabang untuk pindah sesi.`;
  return null;
}


/**
 * Istirahat otomatis seperti BreakRosterService.autoStartAt: kru sudah masuk sebelum sesinya, belum
 * pernah istirahat hari ini, dan sudah lewat toleransi cabang dari mulai sesi -> dianggap sedang istirahat
 * sejak mulai sesi + toleransi (server membuat catatannya; tablet menampilkannya sebelum paket baru tiba).
 */
export function withAutoBreak(
  bootstrap: BootstrapPayload,
  todayRows: BootstrapTodayRow[],
  queued: StatusEvent[],
  employeeId: string,
  day: CurrentDay,
  now: Date,
): CurrentDay {
  if (day.status !== 'IN' || !day.clockIn || noBreakAfter(bootstrap, employeeId, day.clockIn) || bootstrap.noBreak?.includes(employeeId)) return day;
  const s = sessionOf(bootstrap, employeeId, now);
  if (!s) return day;
  const start = Date.parse(s.startAt);
  // Toleransi khusus kru, lalu cabang (Outlet.breakAutoStartMins); paket tablet lama tanpa nilai ini = 15 menit
  const mins = s.crew.find((c) => c.employeeId === employeeId)?.autoStartMins ?? bootstrap.outlet.breakAutoStartMins ?? 15;
  const AUTO_START_AFTER_MS = mins * 60_000;
  if (day.clockIn.getTime() > start || now.getTime() < start + AUTO_START_AFTER_MS) return day;
  const serverHadBreak = todayRows.some((r) => r.employeeId === employeeId && r.hadBreak);
  const localBreak = queued.some((e) => e.employeeId === employeeId && (e.type === 'BREAK_START' || e.type === 'BREAK_END'));
  if (serverHadBreak || localBreak) return day;
  return { ...day, status: 'ON_BREAK', openBreakStart: new Date(start + AUTO_START_AFTER_MS) };
}

const minOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const durationText = (m: number) => [Math.floor(m / 60) && `${Math.floor(m / 60)} jam`, m % 60 && `${m % 60} menit`].filter(Boolean).join(' ') || '0 menit';

/** Peringatan bila jam istirahat yang diatur manual panjangnya beda dari durasi cabang; null bila sesuai. */
export function breakLengthWarning(start: string, end: string, durationMins: number): string | null {
  if (!start || !end) return null;
  const mins = minOf(end) - minOf(start);
  if (mins <= 0) return 'Jam selesai harus setelah jam mulai';
  const off = mins - durationMins;
  return off === 0 ? null : `${durationText(mins)}, ${off > 0 ? 'lebih' : 'kurang'} ${durationText(Math.abs(off))} dari durasi ${durationText(durationMins)}`;
}

/** Jam mulai + durasi, HH:mm (dipakai mengisi jam selesai saat jam mulai diubah). */
export function addMinutes(start: string, mins: number): string {
  const t = (minOf(start) + mins) % (24 * 60);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
