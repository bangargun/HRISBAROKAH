import { ChevronLeft, ChevronRight } from 'lucide-react';
import { MONTHS, periodRange, shiftMonth } from '@/lib/payFilter';

const fmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const day = (ymd: string) => fmt.format(new Date(`${ymd}T00:00:00Z`));
export const monthName = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;

/** Pemilih periode gaji (YYYY-MM) dengan rentang tanggalnya. `running` null = tanggal tutup buku outlet belum dimuat; `cutoff` null = rentangnya beda tiap outlet. */
export default function PeriodPicker({ value, running, cutoff, disabled, onChange }: {
  value: string; running: string | null; cutoff: number | null; disabled?: boolean; onChange: (month: string) => void;
}) {
  const periods = running ? Array.from({ length: 14 }, (_, i) => shiftMonth(running, 1 - i)) : [];
  if (running && !periods.includes(value)) periods.push(value);
  const off = disabled || !running;
  return (
    <div className="flex w-full gap-1 sm:w-auto">
      <button type="button" onClick={() => onChange(shiftMonth(value, -1))} disabled={off} className="btn btn-secondary px-2.5" aria-label="Periode sebelumnya">
        <ChevronLeft className="h-4 w-4" aria-hidden />
      </button>
      <select aria-label="Periode gaji" value={running ? value : ''} onChange={(e) => onChange(e.target.value)} disabled={off} className="input min-w-0 flex-1 font-medium sm:w-80">
        {periods.map((m) => (
          <option key={m} value={m}>{monthName(m)}{cutoff !== null && ` (${day(periodRange(m, cutoff).start)} sampai ${day(periodRange(m, cutoff).end)})`}</option>
        ))}
      </select>
      <button type="button" onClick={() => onChange(shiftMonth(value, 1))} disabled={off || value > running!} className="btn btn-secondary px-2.5" aria-label="Periode berikutnya">
        <ChevronRight className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
