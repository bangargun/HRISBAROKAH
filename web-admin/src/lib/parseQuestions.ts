import type { QuestionInput } from '@/components/training/shared';

export const PASTE_EXAMPLE = `1. Berapa lama cuci tangan dengan sabun?
A. 5 detik
B. 20 detik
Kunci: B`;

const QUESTION = /^(?:soal\s*)?(\d{1,3})[.):](?:\s+|(?=\D))(\S.*)$/i;
const OPTION = /^(?:[-*•]\s*)?\(?([A-H])[.)]\s*(\S.*)$/i;
const KEY = /^(?:kunci(?:\s+jawaban)?|jawaban(?:\s+benar)?)\s*[:=]\s*\(?([A-H])(?![\w])/i;
const SOURCE = /^(?:sumber|halaman)\s*:/i;

/** Teks soal yang ditempel menjadi soal kuis. Soal yang meragukan ditolak dengan alasan, tidak ditebak. */
export function parseQuestions(text: string): { questions: QuestionInput[]; errors: string[] } {
  const errors: string[] = [];
  const found: { no: string; prompt: string; options: string[]; key: number | null }[] = [];

  for (const raw of text.replace(/\*\*/g, '').split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line || SOURCE.test(line)) continue;
    const q = found[found.length - 1];
    let m: RegExpMatchArray | null;
    if ((m = line.match(QUESTION))) {
      found.push({ no: m[1], prompt: m[2], options: [], key: null });
    } else if (!q) {
      errors.push(`"${line.slice(0, 60)}" bukan awal soal. Mulai setiap soal dengan nomor, misalnya "1."`);
      break;
    } else if ((m = line.match(KEY))) {
      if (q.key !== null) errors.push(`Soal ${q.no}: ada dua kunci jawaban`);
      q.key = m[1].toUpperCase().charCodeAt(0) - 65;
    } else if (q.key !== null) {
      errors.push(`Setelah soal ${q.no}: "${line.slice(0, 60)}" tidak dikenali`);
    } else if ((m = line.match(OPTION))) {
      if (m[1].toUpperCase().charCodeAt(0) - 65 !== q.options.length) errors.push(`Soal ${q.no}: huruf pilihan tidak urut di "${line.slice(0, 40)}"`);
      q.options.push(m[2]);
    } else if (q.options.length > 0) {
      q.options[q.options.length - 1] += ` ${line}`;
    } else {
      q.prompt += ` ${line}`;
    }
  }

  // Batas panjang dan jumlah sama dengan QuestionDto di server
  for (const q of found) {
    if (q.options.length < 2 || q.options.length > 5) errors.push(`Soal ${q.no}: harus punya 2 sampai 5 pilihan, ditemukan ${q.options.length}`);
    if (q.key === null) errors.push(`Soal ${q.no}: baris "Kunci:" belum ada`);
    else if (q.key >= q.options.length) errors.push(`Soal ${q.no}: kunci menunjuk pilihan yang tidak ada`);
    if (q.prompt.length > 500) errors.push(`Soal ${q.no}: pertanyaan lebih dari 500 huruf`);
    if (q.options.some((o) => o.length > 300)) errors.push(`Soal ${q.no}: ada pilihan lebih dari 300 huruf`);
  }
  if (!found.length && !errors.length) errors.push('Belum ada soal yang ditempel');
  return { questions: found.map((q) => ({ prompt: q.prompt, options: q.options, correctIndex: q.key ?? 0 })), errors };
}
