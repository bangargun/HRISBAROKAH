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
