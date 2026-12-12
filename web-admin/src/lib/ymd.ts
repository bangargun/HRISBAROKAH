// Zona waktu bisnis backend (BUSINESS_TIMEZONE, bawaan Asia/Jakarta)
const parts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Tanggal kalender YYYY-MM-DD di zona Asia/Jakarta. Disusun dari bagian-bagiannya, bukan dari
 * format 'en-CA': Chrome 110 (mis. Samsung Browser 21 di tablet) memformat en-CA sebagai
 * "12/12/2026", yang membuat tanggal rusak dan papan tablet crash ("Invalid time value").
 */
export function ymdInJakarta(at: Date): string {
  const p = Object.fromEntries(parts.formatToParts(at).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

export const todayYmd = () => ymdInJakarta(new Date());
