export type LiveStatus = 'WORKING' | 'BREAK' | 'NOT_YET' | 'ABSENT' | 'DONE' | 'LEAVE' | 'OFF';
export type LiveArea = 'KITCHEN' | 'SERVICE' | 'CASHIER' | 'OFFICE';

export interface LiveInput {
  now: Date;
  attendance: { clockIn: Date | null; clockOut: Date | null; breaks: { start: Date; end: Date | null }[] } | null;
  /** Cuti, izin, sakit atau off yang disetujui untuk hari ini */
  leaveType: string | null;
  scheduled: boolean;
  workStart: Date;
}

/** Keadaan satu kru saat ini. Absen selalu menang atas cuti dan jadwal. */
export function liveStatus({ now, attendance, leaveType, scheduled, workStart }: LiveInput): LiveStatus {
  if (attendance) {
    if (attendance.clockOut && attendance.clockOut <= now) return 'DONE';
    // Jam istirahat dari isian HR bisa belum tiba atau sudah lewat
    return attendance.breaks.some((b) => b.start <= now && (!b.end || b.end > now)) ? 'BREAK' : 'WORKING';
  }
  if (leaveType) return leaveType === 'OFF' ? 'OFF' : 'LEAVE';
  if (!scheduled) return 'OFF';
  return now < workStart ? 'NOT_YET' : 'ABSENT';
}

/** Bagian restoran tempat kru digambarkan, dari nama jabatan lalu departemennya. */
export function liveArea(position: string, department: string): LiveArea {
  if (/kasir|cashier/i.test(position)) return 'CASHIER';
  if (/kepala cabang|manager|supervisor|waiter|pelayan|barista|bartender/i.test(position)) return 'SERVICE';
  return /kitchen|dapur|\bboh\b|cook|koki|chef|masak|juru bakar|steward|cuci piring|produksi/i.test(`${position} ${department}`) ? 'KITCHEN' : 'SERVICE';
}
