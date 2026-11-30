// Jadwal istirahat di tablet (sama dengan BreakRosterService.outside di backend).
import type { BootstrapPayload, BreakSession } from './types';
import { businessDate } from './status';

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
