/**
 * Isi slip gaji siap tampil (fungsi murni): kalender kehadiran, pendapatan dan potongan beserta cara
 * hitungnya. Dipakai bersama oleh PDF, web admin dan aplikasi kru agar isinya selalu sama.
 */
import { KasbonAllocation, MissedKind, OverrideKey, PayrollBreakdown, SOP_FINES, SopFineCode } from './payroll.calculator';

/** HADIR tepat waktu; ABSEN = tidak dibayar; CUTI = tidak masuk tetapi dibayar; KOSONG = belum ada catatan. */
export type SlipTone = 'HADIR' | 'TELAT' | 'ISTIRAHAT' | 'OFF' | 'CUTI' | 'ABSEN' | 'KOSONG';
export interface SlipDay {
  date: string;
  tone: SlipTone;
  label: string;
  notes: string[];
}
export interface SlipLine {
  label: string;
  amount: number;
  note: string | null;
}
export interface SlipView {
  days: SlipDay[];
  /** Keterangan bila sebagian tanggal kosong */
  daysNote: string | null;
  stats: { label: string; value: string }[];
  earnings: SlipLine[];
  deductions: SlipLine[];
  outside: SlipLine[];
  gross: number;
  totalDeductions: number;
  net: number;
}

/** Baris gaji tersimpan atau hasil hitung langsung; angka boleh Decimal/string. */
export type SlipRow = Record<string, unknown> & { periodStart: Date | string; periodEnd: Date | string };

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
export const rp = (v: unknown) => rupiah.format(Number(v ?? 0));
const dateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const iso = (d: Date | string) => (d instanceof Date ? d.toISOString() : d).slice(0, 10);
const DAY = 86_400_000;

const KIND_LABEL: Record<MissedKind, string> = {
  OFF: 'Off',
  SAKIT: 'Sakit',
  IZIN: 'Izin',
  CUTI_TAHUNAN: 'Cuti',
  CUTI_KHUSUS: 'Cuti khusus',
  MANGKIR: 'Mangkir',
};

/** "25 hari × Rp 20.000" bila hasil kalinya memang sama dengan nominalnya; selain itu tanpa tarif. */
function times(count: number, unit: string, amount: number) {
  return count > 0 && amount > 0 && amount % count === 0 ? `${count} ${unit} × ${rp(amount / count)}` : `${count} ${unit}`;
}

const list = (parts: (string | false | 0 | null | undefined)[]) => parts.filter(Boolean).join(', ');

export function buildSlip(row: SlipRow): SlipView {
  const n = (k: string) => Number(row[k] ?? 0);
  const office = !!row.isOffice;
  // Gaji kantor menyimpan sebagian rincian saja; data lama bisa tanpa rincian sama sekali
  const b = (row.breakdown ?? {}) as Partial<PayrollBreakdown>;
  const start = Date.parse(`${iso(row.periodStart)}T00:00:00Z`);
  const end = Date.parse(`${iso(row.periodEnd)}T00:00:00Z`);
  const periodDays = Math.round((end - start) / DAY) + 1;

  const missed = new Map((b.days ?? []).map((d) => [d.date, d]));
  const late = new Map((b.late ?? []).map((l) => [l.date, l]));
  const breakLate = new Map((b.breakLate ?? []).filter((l) => l.minutes > 0).map((l) => [l.date, l]));
  const present = new Set([...(b.presentDates ?? []), ...late.keys(), ...breakLate.keys()]);
  const noMeal = b.mealDays != null && b.mealDays < n('daysPresent');
  const latePerDay = late.size ? n('latePenalty') / late.size : 0;
  const auto = b.auto ?? {};
  /** Keterangan angka yang diganti HR; null bila dihitung otomatis. */
  const changed = (k: OverrideKey) => (auto[k] == null ? null : `Diubah HR, hitungan otomatis ${rp(auto[k])}`);
  const breakRate = n('breakLateCharged') ? (auto.breakLatePenalty ?? n('breakLatePenalty')) / n('breakLateCharged') : 0;
  const absentRate = office ? (n('absentDays') ? n('officeAbsentDeduction') / n('absentDays') : 0) : (b.dailyRate ?? 0);

  const days: SlipDay[] = [];
  for (let t = start; t <= end; t += DAY) {
    const date = new Date(t).toISOString().slice(0, 10);
    const m = missed.get(date);
    if (present.has(date)) {
      const l = late.get(date);
      const br = breakLate.get(date);
      days.push({
        date,
        tone: l ? 'TELAT' : br?.charged ? 'ISTIRAHAT' : 'HADIR',
        label: l ? `Telat ${l.minutes} mnt` : br ? `Istirahat +${br.minutes}` : 'Hadir',
        notes: [
          l && noMeal && 'Tanpa uang makan',
          l && latePerDay > 0 && `–${rp(latePerDay)}`,
          br && (br.charged ? `${l ? 'Istirahat ' : ''}–${rp(br.charged * breakRate)}` : !l && 'Ditoleransi'),
        ].filter((x): x is string => !!x),
      });
    } else if (m) {
      const finedOff = m.kind === 'OFF' && m.dayType !== 'WEEKDAY' && n('offFine') > 0;
      days.push({
        date,
        tone: m.unpaid ? 'ABSEN' : m.kind === 'OFF' ? 'OFF' : 'CUTI',
        label: KIND_LABEL[m.kind] ?? m.kind,
        notes: m.unpaid && absentRate > 0 ? [`–${rp(absentRate)}`] : finedOff ? ['Kena denda off'] : [],
      });
    } else days.push({ date, tone: 'KOSONG', label: '', notes: [] });
  }

  const tenureNth = n('tenureMonths') + 1;
  const earnings: SlipLine[] = [];
  /** Baris nol hanya tampil bila ada sebab yang berguna diketahui karyawan. */
  const earn = (label: string, key: string, note: string | null, zeroNote: string | null = null) => {
    const amount = n(key);
    const edited = changed(key as OverrideKey);
    if (edited) earnings.push({ label, amount, note: edited });
    else if (amount) earnings.push({ label, amount, note });
    else if (zeroNote && !office) earnings.push({ label, amount, note: zeroNote });
  };
  const daily = b.dailyRate ? rp(b.dailyRate) : null;
  earnings.push({
    label: 'Gaji pokok',
    amount: n('basicSalary'),
    note:
      changed('basicSalary') ??
      (office || !daily
        ? null
        : b.stage === 'SECOND'
          ? `Gaji kedua, sampai tutup buku outlet: ${b.basicDays ?? n('daysEmployed')} hari × ${daily}`
        : b.stage === 'FIRST'
          ? `Gaji pertama, genap 1 bulan sejak masuk, dibayar ${dateFmt.format(new Date(end + DAY))}${b.basicDays != null ? `. Sejauh ini ${b.basicDays} hari × ${daily}` : ''}`
        : b.basicDays != null
          ? `${b.basicDays} hari berjalan × ${daily}, digenapkan di akhir periode`
          : n('daysEmployed') < periodDays
            ? `Bekerja ${n('daysEmployed')} hari di periode ini, gaji harian ${daily}`
            : `Satu periode penuh, gaji harian ${daily}`),
  });
  earn('Uang makan', 'mealAllowance', b.mealDays == null ? null : times(b.mealDays, 'hari masuk tepat waktu', n('mealAllowance')), b.mealDays === 0 ? 'Belum ada hari masuk tepat waktu' : null);
  earn('Tunjangan masa kerja', 'tenureAllowance', `Bulan kerja ke-${tenureNth}`, tenureNth <= 6 ? `Bulan kerja ke-${tenureNth}, mulai diberikan di bulan ke-7` : null);
  earn('Tunjangan transportasi', 'transportAllowance', null);
  earn('Tunjangan keluarga', 'familyAllowance', b.stage === 'SECOND' ? 'Status menikah, sebanding hari di gaji kedua' : 'Status menikah', b.familyZeroNote);
  const used = new Map<string, number>();
  for (const d of b.days ?? []) used.set(KIND_LABEL[d.kind].toLowerCase(), (used.get(KIND_LABEL[d.kind].toLowerCase()) ?? 0) + 1);
  earn(
    'Tunjangan full hadir',
    'attendanceAllowance',
    b.unusedOff == null ? null : times(b.unusedOff, 'jatah off tidak diambil', n('attendanceAllowance')),
    b.unusedOff !== 0
      ? null
      : !b.hasRoster
        ? 'Jadwal kerja periode ini belum dibuat'
        : b.stage === 'SECOND' || n('daysEmployed') < periodDays
          ? 'Hanya untuk yang bekerja satu periode penuh'
          : `Jatah ${b.offQuota} hari sudah terpakai: ${list(Array.from(used, ([k, c]) => `${c} ${k}`))}`,
  );
  const grade = row.kpiGrade ? `nilai ${row.kpiGrade}` : null;
  earn(
    office ? 'Insentif' : b.headNote && row.kpiScore == null ? 'Insentif Kepala Cabang' : 'Tunjangan prestasi (KPI)',
    'bonusIncentive',
    list([row.kpiScore != null && `KPI ${row.kpiScore}`, row.kpiScore != null && grade, b.headNote]) || null,
    b.headNote && row.kpiScore == null ? b.headNote : row.kpiScore == null ? null : grade ? `KPI ${row.kpiScore}, ${grade}. Diberikan untuk nilai A` : 'Penilaian KPI periode ini belum lengkap',
  );
  // Ada hari masuk tetapi nol = tarif atau batas lembur cabang diisi 0
  earn('Lembur', 'overtimePay', times(n('daysPresent'), 'hari masuk', n('overtimePay')), n('cashOvertime') ? 'Di outlet ini dibayar tunai, lihat di luar gaji' : n('daysPresent') ? 'Tarif lembur cabang ini Rp 0' : 'Belum ada hari masuk');
  earn('Service charge', 'serviceCharge', null);
  earn('Bonus lain', 'otherEarning', null);

  const kasbons = (Array.isArray(row.kasbonAllocations) ? row.kasbonAllocations : []) as KasbonAllocation[];
  const sopFines = (Array.isArray(row.sopFines) ? row.sopFines : []) as { code: string; qty: number; amount: number }[];
  // Gaji harian bisa pecahan (1.000.000 ÷ 30), jadi selisih pembulatan per hari diterima
  const unpaidDays = n('unpaidLeaveDays') + n('absentDays') + n('offExcessDays');
  const unpaidParts = [
    n('unpaidLeaveDays') && `${n('unpaidLeaveDays')} izin/sakit tidak dibayar`,
    n('absentDays') && `${n('absentDays')} mangkir`,
    n('offExcessDays') && `${n('offExcessDays')} off lewat jatah`,
  ];
  const deductions: SlipLine[] = [
    { label: 'Hari tanpa gaji', key: 'unpaidDeduction' as const, amount: n('unpaidDeduction'), note: `${unpaidDays} hari${Math.abs(n('unpaidDeduction') - unpaidDays * (b.dailyRate ?? 0)) <= unpaidDays ? ` × ${daily}` : ''} (${list(unpaidParts)})` },
    { label: 'Tidak masuk tanpa keterangan', amount: n('officeAbsentDeduction'), note: times(n('absentDays'), 'hari', n('officeAbsentDeduction')) },
    { label: 'Terlambat masuk', amount: n('latePenalty'), note: late.size ? times(late.size, 'hari', n('latePenalty')) : null },
    { label: 'Terlambat istirahat', key: 'breakLatePenalty' as const, amount: n('breakLatePenalty'), note: times(n('breakLateCharged'), 'menit lewat toleransi', n('breakLatePenalty')) },
    {
      label: 'Denda off',
      key: 'offFine' as const,
      amount: n('offFine'),
      note: list([b.weekendOffDays && `${b.weekendOffDays} hari akhir pekan`, b.holidayOffDays && `${b.holidayOffDays} hari libur nasional`, b.offExcessDays && `${b.offExcessDays} hari lewat jatah`]) || null,
    },
    ...sopFines.map((f) => ({ label: 'Denda SOP', amount: Number(f.amount), note: `${SOP_FINES[f.code as SopFineCode]?.label ?? f.code}, ${f.qty} kali` })),
    { label: 'Denda stok', amount: n('stockFineDeduction'), note: null },
    { label: 'Denda atau sanksi lain', amount: n('sanctionDeduction'), note: null },
    {
      label: 'Cicilan kasbon',
      key: 'kasbonDeduction' as const,
      amount: n('kasbonDeduction'),
      note:
        kasbons
          .map((k) =>
            list([
              `Kasbon${k.loanAmount ? ` ${rp(k.loanAmount)}` : ''}${k.disbursedAt ? ` tanggal ${dateFmt.format(new Date(`${iso(k.disbursedAt)}T00:00:00Z`))}` : ''}`,
              kasbons.length > 1 && `cicilan ${rp(k.amount)}`,
              k.remainingAfter != null && (k.remainingAfter > 0 ? `sisa ${rp(k.remainingAfter)}` : 'lunas'),
            ]),
          )
          .join('; ') || null,
    },
    { label: 'BPJS Kesehatan', amount: n('bpjsKesehatan'), note: null },
    { label: 'BPJS Ketenagakerjaan', amount: n('bpjsKetenagakerjaan'), note: null },
    { label: 'Potongan lain', amount: n('otherDeduction'), note: null },
  ]
    .map(({ key, ...d }: SlipLine & { key?: OverrideKey }) => {
      const edited = key && changed(key);
      return edited ? { ...d, note: key === 'kasbonDeduction' ? list([edited, d.note]) : edited } : d;
    })
    .filter((d) => d.amount > 0 || d.note?.startsWith('Diubah HR'));

  const empty = days.some((d) => d.tone === 'KOSONG');
  const lateMinutes = n('lateMinutes');
  return {
    days,
    daysNote: !empty
      ? null
      : b.presentDates
        ? office
          ? 'Tanggal kosong: hari libur, atau belum ada absen.'
          : 'Tanggal kosong: belum ada absen atau jadwal.'
        : 'Slip ini dihitung sebelum hari hadir dicatat per tanggal. Jumlah hari hadirnya tetap benar.',
    stats: [
      { label: 'Hadir', value: `${n('daysPresent')} hari` },
      ...(b.late ? [{ label: 'Tepat waktu', value: `${Math.max(0, n('daysPresent') - late.size)} hari` }] : []),
      { label: 'Telat masuk', value: b.late ? (late.size ? `${late.size} hari, ${lateMinutes} mnt` : 'Tidak pernah') : `${lateMinutes} menit` },
      ...(b.days ? [{ label: 'Tidak masuk', value: `${b.days.length} hari` }] : []),
      ...(office ? [] : [{ label: 'Telat istirahat', value: `${n('breakLateMinutes')} menit` }]),
    ],
    earnings,
    deductions,
    outside: [
      { label: 'Bonus bulanan', amount: n('monthlyBonus'), note: null },
      { label: 'Bonus harian', amount: n('dailyBonus'), note: null },
      {
        label: 'Lembur akhir pekan & libur nasional (tunai)',
        amount: n('cashOvertime'),
        note: b.cashOvertimeDays ? `${b.cashOvertimeDays} hari masuk × ${b.cashOvertimeHours} jam × ${rp(n('cashOvertime') / b.cashOvertimeDays / (b.cashOvertimeHours ?? 1))}, dibayar di hari itu` : null,
      },
    ].filter((x) => x.amount > 0),
    gross: earnings.reduce((s, e) => s + e.amount, 0),
    totalDeductions: deductions.reduce((s, d) => s + d.amount, 0),
    net: n('netSalary'),
  };
}

/** Rekening untuk slip: hanya 4 angka terakhir, karena slip sering diteruskan lewat pesan. */
export function maskedAccount(e: { bankName: string | null; bankAccountNumber: string | null; bankAccountHolder: string | null }) {
  if (!e.bankAccountNumber) return null;
  return `${e.bankName ?? 'Rekening'} ••••${e.bankAccountNumber.slice(-4)}${e.bankAccountHolder ? ` a.n. ${e.bankAccountHolder}` : ''}`;
}
