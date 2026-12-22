/** Filter bersama tab Penggajian: outlet dan bulan yang dipilih tetap saat pindah tab. */
export interface PayFilter {
  /** Kosong = semua outlet */
  outletId: string;
  /** YYYY-MM; null = belum dipilih (Gaji: bulan ini, Kehadiran: periode yang sedang berjalan) */
  month: string | null;
}
export interface PayFilterProps {
  filter: PayFilter;
  onFilter: (patch: Partial<PayFilter>) => void;
}
export const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const DAY = 86_400_000;
const ymdOf = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Rentang tanggal periode gaji `month` (YYYY-MM); sama dengan payrollPeriod di backend. */
export function periodRange(month: string, cutoffDay: number) {
  const [y, m] = month.split('-').map(Number);
  // Hari ke-0 bulan berikutnya = hari terakhir bulan itu
  const close = (mm: number) => Date.UTC(y, mm - 1, Math.min(cutoffDay, new Date(Date.UTC(y, mm, 0)).getUTCDate()));
  return { start: ymdOf(close(m - 1) + DAY), end: ymdOf(close(m)) };
}
export const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
/** Periode gaji yang memuat tanggal `ymd`. */
export const runningMonth = (ymd: string, cutoffDay: number) => {
  const month = ymd.slice(0, 7);
  return ymd <= periodRange(month, cutoffDay).end ? month : shiftMonth(month, 1);
};
