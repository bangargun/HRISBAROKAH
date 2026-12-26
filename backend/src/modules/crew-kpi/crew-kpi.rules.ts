/** Rumus KPI kru (docs/payroll-rules.md, bagian KPI). Murni tanpa database agar bisa diuji. */

export const CREW_KPI_KEYS = ['tasks', 'survey', 'disciplineIn', 'disciplineBreak', 'quiz', 'quran', 'prayer', 'training'] as const;
export type CrewKpiKey = (typeof CREW_KPI_KEYS)[number];
export type CrewWeights = Record<CrewKpiKey, number>;
export interface CrewPart {
  /** 0-100; null = tidak dihitung, bobotnya dibagi ke indikator lain */
  value: number | null;
  /** Dari mana nilainya berasal, untuk rincian */
  detail: string;
}

export const DEFAULT_CREW_WEIGHTS: CrewWeights = { tasks: 30, survey: 20, disciplineIn: 15, disciplineBreak: 10, quiz: 10, quran: 5, prayer: 5, training: 5 };
/** Bobot terisi minimal untuk mendapat nilai huruf; sama dengan scorecard Kepala Cabang. */
export const CREW_MIN_FILLED = 70;
const MIN_PEERS = 3;
const TRIM_FROM = 5;

const round1 = (n: number) => Math.round(n * 10) / 10;
const mean = (xs: number[]) => xs.reduce((n, x) => n + x, 0) / xs.length;

export const crewScore = (parts: Record<CrewKpiKey, CrewPart>, weights: CrewWeights) => weightedScore(CREW_KPI_KEYS, parts, weights);

/** Rata-rata berbobot; bagian tanpa nilai tidak ikut dan bobotnya terbagi ke yang lain. */
export function weightedScore<K extends string>(keys: readonly K[], parts: Record<K, CrewPart>, weights: Record<K, number>) {
  let sum = 0;
  let filled = 0;
  for (const k of keys) {
    const v = parts[k].value;
    if (v === null) continue;
    sum += v * weights[k];
    filled += weights[k];
  }
  return { score: filled ? round1(sum / filled) : 0, filled, complete: filled >= CREW_MIN_FILLED };
}

/** Survei 360°: rekan 75%, Kepala Cabang 25%; mulai 5 rekan nilai tertinggi dan terendah dibuang. */
export function surveyPart(peers: number[], managers: number[]): CrewPart {
  if (peers.length < MIN_PEERS) return { value: null, detail: `Baru ${peers.length} rekan yang menilai, minimal ${MIN_PEERS}` };
  const sorted = [...peers].sort((a, b) => a - b);
  const kept = sorted.length >= TRIM_FROM ? sorted.slice(1, -1) : sorted;
  const average = managers.length ? mean(kept) * 0.75 + mean(managers) * 0.25 : mean(kept);
  return { value: round1(average * 20), detail: managers.length ? `${peers.length} rekan (75%) dan Kepala Cabang (25%)` : `${peers.length} rekan, Kepala Cabang belum menilai` };
}

/** Rata-rata skor kuis; `null` di daftar = tidak ikut (0). */
export function quizPart(scores: (number | null)[]): CrewPart {
  if (!scores.length) return { value: null, detail: 'Tidak ada kuis untuk jabatannya' };
  const missed = scores.filter((s) => s === null).length;
  const list = scores.filter((s) => s !== null).join(', ');
  return {
    value: round1(mean(scores.map((s) => s ?? 0))),
    detail: `${scores.length} kuis: ${[list, missed ? `${missed} tidak ikut (0)` : ''].filter(Boolean).join(', dan ')}`,
  };
}
