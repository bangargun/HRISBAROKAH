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
  if (day.status !== 'IN' || !day.clockIn || noBreakAfter(bootstrap, employeeId, day.clockIn)) return day;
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
