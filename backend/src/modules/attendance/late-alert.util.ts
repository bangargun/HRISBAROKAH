import type { LiveStatus } from './live-status.util';

export type LateKind = 'CLOCK_IN' | 'BREAK';

/** Lewat berapa menit tiap tingkat atasan diberi tahu: Kepala Cabang, Asisten SPV, SPV. */
export const LEVEL_MINUTES = [5, 15, 30] as const;

interface LateOutlet {
  id: string;
  name: string;
  breakLimitMins: number;
  workStart: string;
  startAt: Date;
  endAt: Date;
  crew: { employeeId: string; fullName: string; position: string; status: LiveStatus; breaks: { start: Date; end: Date | null }[] }[];
}

export interface LateItem {
  /** Tetap sama selama kejadiannya sama, agar tiap tingkat hanya diberi tahu sekali */
  key: string;
  kind: LateKind;
  outletId: string;
  outletName: string;
  employeeId: string;
  fullName: string;
  position: string;
  /** Jam masuk cabang, atau jam mulai istirahat */
  since: Date;
  breakLimitMins: number;
  minutes: number;
}

export const levelOf = (minutes: number) => LEVEL_MINUTES.filter((m) => minutes >= m).length;

/** Kru yang belum absen masuk atau belum kembali istirahat, minimal `minMinutes` menit, sampai jam kerja cabang selesai. */
export function lateItems(outlets: LateOutlet[], now: Date, ymd: string, minMinutes: number = LEVEL_MINUTES[0]): LateItem[] {
  const passed = (from: number) => Math.floor((now.getTime() - from) / 60_000);
  return outlets
    .flatMap((o) =>
      o.crew.flatMap((p): LateItem[] => {
        const base = { outletId: o.id, outletName: o.name, employeeId: p.employeeId, fullName: p.fullName, position: p.position, breakLimitMins: o.breakLimitMins };
        if (p.status === 'ABSENT') {
          return now < o.endAt ? [{ ...base, kind: 'CLOCK_IN', key: `CLOCK_IN:${p.employeeId}:${ymd}`, since: o.startAt, minutes: passed(o.startAt.getTime()) }] : [];
        }
        const open = p.status === 'BREAK' ? p.breaks.find((b) => !b.end) : undefined;
        if (!open) return [];
        // Istirahat sebelum jam masuk hari ini milik shift kemarin yang lewat tengah malam
        const close = open.start < o.startAt ? o.endAt.getTime() - 86_400_000 : o.endAt.getTime();
        if (now.getTime() >= close) return [];
        return [{ ...base, kind: 'BREAK', key: `BREAK:${p.employeeId}:${open.start.toISOString()}`, since: open.start, minutes: passed(open.start.getTime()) - o.breakLimitMins }];
      }),
    )
    .filter((i) => i.minutes >= minMinutes)
    .sort((a, b) => b.minutes - a.minutes);
}
