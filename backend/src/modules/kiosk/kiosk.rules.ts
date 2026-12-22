// Aturan murni absen tablet (kiosk): waktu efektif, deteksi offline/jam berubah,
// dan urutan kejadian yang sah. Tanpa akses database agar mudah diuji.

import { businessDateTime } from '../../common/utils/business-date.util';

export type KioskEventType = 'CLOCK_IN' | 'BREAK_START' | 'BREAK_END' | 'CLOCK_OUT';

// Penanda pada Attendance / AttendanceEvent
export const FLAG_OFFLINE = 'OFFLINE';
export const FLAG_PIN = 'PIN';
export const FLAG_GUEST = 'GUEST';
export const FLAG_UNSCHEDULED = 'UNSCHEDULED';
export const FLAG_CLOCK_CHANGED = 'CLOCK_CHANGED';
export const FLAG_FACE_REVIEW = 'FACE_REVIEW';
export const FLAG_NO_FACE = 'NO_FACE';
export const FLAG_PENDING_REVIEW = 'PENDING_REVIEW';
// Pulang saat istirahat belum selesai: istirahat ditutup otomatis pada jam pulang
export const FLAG_BREAK_AUTO_CLOSED = 'BREAK_AUTO_CLOSED';
// Istirahat dimulai di luar giliran yang dibagikan cabang (informasi, tidak perlu ditinjau)
export const FLAG_OUTSIDE_BREAK_ROSTER = 'OUTSIDE_BREAK_ROSTER';

// Alasan penolakan urutan kejadian
export const REASON_ALREADY_CLOCKED_IN = 'Sudah absen masuk';
export const REASON_NOT_CLOCKED_IN = 'Belum absen masuk';
export const REASON_ALREADY_ON_BREAK = 'Masih istirahat';
export const REASON_NOT_ON_BREAK = 'Tidak sedang istirahat';
export const REASON_BEFORE_CLOCK_IN = 'Waktu sebelum absen masuk';
export const REASON_TOO_EARLY = 'Belum jam masuk';
export const REASON_SEVERE_LATE = 'Telat masuk lewat batas jam cabang, tidak dapat jatah istirahat';

// Absen masuk paling cepat 30 menit sebelum jam buka cabang (scan lewat tengah malam bukan hari baru)
export const CLOCK_IN_EARLY_MINS = 30;

/** Jam paling awal absen masuk pada tanggal `ymd` untuk jam buka `workStart` (HH:mm). */
export function clockInOpensAt(ymd: string, workStart: string): Date {
  return new Date(businessDateTime(ymd, workStart).getTime() - CLOCK_IN_EARLY_MINS * 60_000);
}

// Absen yang belum pulang dianggap tidak lagi terbuka setelah 16 jam
export const OPEN_ATTENDANCE_MAX_MS = 16 * 3600_000;

export interface DayState {
  attendanceId: string;
  clockIn: Date;
  clockOut: Date | null;
  openBreakStart: Date | null;
  // Telat berat (isSevereLate): istirahat ditolak
  noBreak?: boolean;
}

/** Telat berat: terlambat masuk dan jam masuknya pada/lewat `cutoff` (HH:mm) tanggal absen itu. */
export function isSevereLate(clockIn: Date, lateMinutes: number, ymd: string, cutoff: string): boolean {
  return lateMinutes > 0 && clockIn.getTime() >= businessDateTime(ymd, cutoff).getTime();
}

// offsetAtEventMs = waktu server - waktu tablet saat kejadian
export function effectiveTime(deviceTime: Date, offsetAtEventMs: number): Date {
  return new Date(deviceTime.getTime() + offsetAtEventMs);
}

// Jam tablet digeser bila selisihnya berubah lebih dari toleransi
export function clockChanged(offsetAtEventMs: number, offsetNowMs: number, toleranceMs = 120_000): boolean {
  return Math.abs(offsetNowMs - offsetAtEventMs) > toleranceMs;
}

// Offline = diterima server lebih dari 2 menit setelah kejadian
export function wasOffline(effective: Date, receivedAt: Date): boolean {
  return receivedAt.getTime() - effective.getTime() > 120_000;
}

// Waktu efektif lebih dari 2 menit di depan waktu terima server: jam tablet dimajukan
export function inFuture(effective: Date, receivedAt: Date): boolean {
  return effective.getTime() - receivedAt.getTime() > 120_000;
}

export function isOpen(state: DayState | null, at: Date): boolean {
  if (!state || state.clockOut) return false;
  return at.getTime() - state.clockIn.getTime() <= OPEN_ATTENDANCE_MAX_MS;
}

export type TransitionResult = { ok: true; closeBreakAt?: Date } | { ok: false; reason: string };

// Untuk CLOCK_IN, pemanggil memberi state baris absen pada tanggal itu (atau null) dan jam paling awal masuk.
export function checkTransition(state: DayState | null, type: KioskEventType, at: Date, opensAt?: Date): TransitionResult {
  if (state && at.getTime() < state.clockIn.getTime()) {
    return { ok: false, reason: REASON_BEFORE_CLOCK_IN };
  }
  if (type === 'CLOCK_IN') {
    if (state) return { ok: false, reason: REASON_ALREADY_CLOCKED_IN };
    return opensAt && at.getTime() < opensAt.getTime() ? { ok: false, reason: REASON_TOO_EARLY } : { ok: true };
  }
  if (!state || !isOpen(state, at)) return { ok: false, reason: REASON_NOT_CLOCKED_IN };
  if (type === 'BREAK_START') {
    if (state.openBreakStart) return { ok: false, reason: REASON_ALREADY_ON_BREAK };
    return state.noBreak ? { ok: false, reason: REASON_SEVERE_LATE } : { ok: true };
  }
  if (type === 'BREAK_END') {
    return state.openBreakStart ? { ok: true } : { ok: false, reason: REASON_NOT_ON_BREAK };
  }
  // CLOCK_OUT: istirahat yang masih terbuka ikut ditutup
  return state.openBreakStart ? { ok: true, closeBreakAt: at } : { ok: true };
}
