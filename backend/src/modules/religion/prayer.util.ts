import { CalculationParameters, Coordinates, Madhab, PrayerTimes } from 'adhan';

/** Zona waktu Indonesia menurut bujur (cukup untuk lokasi cabang). */
export function indonesianZone(longitude: number): { label: 'WIB' | 'WITA' | 'WIT'; tz: string } {
  if (longitude >= 125) return { label: 'WIT', tz: 'Asia/Jayapura' };
  if (longitude >= 114.5) return { label: 'WITA', tz: 'Asia/Makassar' };
  return { label: 'WIB', tz: 'Asia/Jakarta' };
}

/**
 * Jadwal sholat metode Kemenag RI: Subuh 20°, Isya 18°, Ashar mazhab Syafi'i, ihtiyat 2 menit
 * (terbit dikurangi 2 menit). Imsak = Subuh - 10 menit.
 */
export function kemenagTimes(latitude: number, longitude: number, ymd: string) {
  const params = new CalculationParameters('Other', 20, 18);
  params.madhab = Madhab.Shafi;
  params.adjustments = { fajr: 2, sunrise: -2, dhuhr: 2, asr: 2, maghrib: 2, isha: 2 };
  const [y, m, d] = ymd.split('-').map(Number);
  // adhan memakai tanggal kalender dari komponen lokal objek Date
  const t = new PrayerTimes(new Coordinates(latitude, longitude), new Date(y, m - 1, d), params);
  return {
    imsak: new Date(t.fajr.getTime() - 10 * 60_000),
    subuh: t.fajr,
    terbit: t.sunrise,
    dzuhur: t.dhuhr,
    ashar: t.asr,
    maghrib: t.maghrib,
    isya: t.isha,
  };
}
