export type ManualReason = 'TELAT_ABSEN' | 'KEPALA_CABANG' | 'ADMIN' | 'APLIKASI_BELUM_UPDATE';

/** Alasan hari kehadiran diisi manual: nama dan penjelasan singkat. */
export const MANUAL_REASONS: Record<ManualReason, [string, string]> = {
  TELAT_ABSEN: ['Telat absen', 'Orangnya hadir, lupa atau terlambat menekan absen'],
  KEPALA_CABANG: ['Dikonfirmasi kepala cabang', ''],
  ADMIN: ['Dikonfirmasi admin', ''],
  APLIKASI_BELUM_UPDATE: ['Aplikasi belum update', 'Tablet atau HP belum memakai versi terbaru'],
};
