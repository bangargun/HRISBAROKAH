import { addDays, businessDateTime } from '../../common/utils/business-date.util';

/** Aturan tugas berfoto, murni tanpa database agar bisa diuji. */

export type TaskState = 'OPEN' | 'RETAKE' | 'WAITING' | 'RATED' | 'MISSED' | 'CANCELLED';

export interface TaskTimes {
  dueAt: Date;
  submittedAt: Date | null;
  score: number | null;
  retakeDueAt: Date | null;
  retakeDoneAt: Date | null;
  cancelledAt: Date | null;
  graceMins: number;
}

const plusMinutes = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);

/** Batas terakhir server menerima laporan (batas tugas + kelonggaran jenis tugasnya). */
export const closesAt = (t: Pick<TaskTimes, 'dueAt' | 'graceMins'>) => plusMinutes(t.dueAt, t.graceMins);

export function taskState(t: TaskTimes, now = new Date()): TaskState {
  if (t.cancelledAt) return 'CANCELLED';
  if (t.score !== null) return 'RATED';
  if (t.submittedAt) return t.retakeDueAt && !t.retakeDoneAt && now <= t.retakeDueAt ? 'RETAKE' : 'WAITING';
  return now <= closesAt(t) ? 'OPEN' : 'MISSED';
}

/** Batas waktu tugas pada satu tanggal; null bila jam buka/tutup cabang belum diisi. */
export function dueAtFor(due: string, dueTime: string | null, hours: { open: string | null; close: string | null }, date: string): Date | null {
  // Jam sebelum 05.00 berarti lewat tengah malam: masih tugas hari sebelumnya
  const at = (hhmm: string) => businessDateTime(hhmm < '05:00' ? addDays(date, 1) : date, hhmm);
  if (due === 'OPEN') return hours.open ? businessDateTime(date, hours.open) : null;
  if (due === 'CLOSE') return hours.close ? plusMinutes(at(hours.close), 90) : null;
  // Laporan harian boleh dilengkapi sampai keesokan harinya
  if (due === 'REPORT') return businessDateTime(addDays(date, 1), '10:00');
  return dueTime ? at(dueTime) : null;
}

/** Giliran berikutnya setelah penerima terakhir, melewati yang tidak masuk; null bila tidak ada yang bisa. */
export function nextInRotation(ids: string[], last: string | null, canWork: (id: string) => boolean): string | null {
  const start = last ? ids.indexOf(last) + 1 : 0;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[(start + i) % ids.length];
    if (canWork(id)) return id;
  }
  return null;
}

/** Hitungan tugas untuk KPI: yang dinilai (1-5) dan yang tidak dilaporkan padahal orangnya masuk kerja (0). */
export function tallyTasks(rows: { state: TaskState; score: number | null; present: boolean }[]) {
  const scores = rows.filter((r) => r.state === 'RATED').map((r) => r.score!);
  const missed = rows.filter((r) => r.state === 'MISSED' && r.present).length;
  const waiting = rows.filter((r) => r.state === 'WAITING' || r.state === 'RETAKE').length;
  const counted = scores.length + missed;
  const sum = scores.reduce((n, s) => n + s, 0);
  return {
    rated: scores.length,
    missed,
    waiting,
    counted,
    average: scores.length ? Math.round((sum / scores.length) * 100) / 100 : null,
    value: counted ? Math.round(((sum * 20) / counted) * 10) / 10 : null,
  };
}
