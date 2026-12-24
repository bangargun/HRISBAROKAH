/** Rumus nilai KPI 2027 (skala 0-100), murni tanpa database agar bisa diuji. */

export type KpiDirection = 'HIGHER' | 'LOWER';
export type KpiGrade = 'A' | 'B' | 'C' | 'D';

const round1 = (n: number) => Math.round(n * 10) / 10;

export function kpiGrade(score: number): KpiGrade {
  return score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : 'D';
}

/**
 * Nilai satu indikator, 0-100 (maksimal 100), atau null bila target/capaian belum ada.
 * Target 0 dengan arah LOWER (selisih stok/kas): 0 = 100, >= toleransi = 0, di antaranya turun lurus;
 * tanpa toleransi, capaian di atas 0 langsung 0.
 */
export function indicatorScore(direction: KpiDirection, target: number | null, actual: number | null, tolerance?: number | null): number | null {
  if (target === null || actual === null || !Number.isFinite(target) || !Number.isFinite(actual)) return null;
  let v: number;
  if (direction === 'LOWER') {
    if (target <= 0) {
      if (actual <= 0) v = 100;
      else v = tolerance && tolerance > 0 ? Math.max(0, 100 * (1 - actual / tolerance)) : 0;
    } else v = actual <= 0 ? 100 : (target / actual) * 100;
  } else {
    if (target <= 0) v = 100;
    else v = actual <= 0 ? 0 : (actual / target) * 100;
  }
  return round1(Math.min(100, Math.max(0, v)));
}

/** Nilai akhir = jumlah(nilai × bobot) ÷ jumlah bobot yang terisi; indikator kosong tidak dihitung. */
export function sheetScore(rows: { weight: number; score: number | null }[]) {
  let sum = 0;
  let weight = 0;
  for (const r of rows) {
    if (r.score === null || !(r.weight > 0)) continue;
    sum += r.score * r.weight;
    weight += r.weight;
  }
  if (!weight) return { score: null, grade: null, filledWeight: 0 };
  const score = round1(sum / weight);
  return { score, grade: kpiGrade(score), filledWeight: round1(weight) };
}

/** Nilai huruf, peringkat, dan insentif Kepala Cabang baru diberikan bila bobot yang terisi mencapai angka ini. */
export const MIN_FILLED = 70;

/** Target omzet bulan berjalan sebanding dengan hari yang sudah selesai. */
export const targetSoFar = (target: number, days: number, daysInMonth: number) => Math.round((target * Math.min(days, daysInMonth)) / daysInMonth);

/** Bobot satu scorecard harus tepat 100 (toleransi pembulatan 0,05). */
export const weightsComplete = (weights: number[]) => Math.abs(weights.reduce((s, w) => s + w, 0) - 100) < 0.05;
