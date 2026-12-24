import { businessDateTime } from '../../common/utils/business-date.util';

/** Aturan Al-Qur'an dan shalat, murni tanpa database agar bisa diuji. */

export const PRAYERS = ['subuh', 'dzuhur', 'ashar', 'maghrib', 'isya'] as const;
export type Prayer = (typeof PRAYERS)[number];
export interface PrayerWindow { prayer: Prayer; start: Date; end: Date }

/** Waktu shalat satu tanggal. Isya dibatasi sampai akhir hari agar catatannya tidak pindah tanggal. */
export function prayerWindows(day: { date: string; times: { key: string; at: string }[] }): PrayerWindow[] {
  const at = (key: string) => new Date(day.times.find((t) => t.key === key)!.at);
  const ends: Record<Prayer, Date> = { subuh: at('terbit'), dzuhur: at('ashar'), ashar: at('maghrib'), maghrib: at('isya'), isya: businessDateTime(day.date, '23:59') };
  return PRAYERS.map((prayer) => ({ prayer, start: at(prayer), end: ends[prayer] }));
}

const LEAVING_SOON_MS = 10 * 60_000;

/**
 * Shalat yang jatuh di jam kerja: azan setelah absen masuk, bukan saat istirahat, dan bukan 10 menit
 * terakhir sebelum pulang. Waktu yang belum habis belum dihitung.
 */
export function duePrayers(windows: PrayerWindow[], work: { in: Date; out: Date; breaks: { start: Date; end: Date | null }[] }, now: Date): Prayer[] {
  return windows
    .filter((w) => w.end <= now && w.start >= work.in && w.start.getTime() <= work.out.getTime() - LEAVING_SOON_MS)
    .filter((w) => !work.breaks.some((b) => w.start >= b.start && w.start <= (b.end ?? work.out)))
    .map((w) => w.prayer);
}

/** Target juz sebanding hari yang dihitung (berhalangan dan hari yang belum lewat tidak ikut). */
export const targetJuzFor = (target: number, countedDays: number, periodDays: number) => Math.floor((target * Math.max(0, countedDays)) / periodDays);

/** Tercatat dibanding seharusnya, 0-100; null bila tidak ada yang seharusnya. */
export const shareOf = (done: number, due: number) => (due > 0 ? Math.round(Math.min(1, done / due) * 1000) / 10 : null);
