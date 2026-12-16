import PDFDocument = require('pdfkit');
import { MissedKind, PayrollBreakdown, PayrollRules, SOP_FINES, SopFineCode } from './payroll.calculator';

/** Data satu slip: baris gaji tersimpan beserta karyawan dan cabang. */
export interface SlipData {
  row: Record<string, unknown> & {
    periodStart: Date;
    periodEnd: Date;
    status: string;
    isPaid: boolean;
    tenureMonths: number;
    daysPresent: number;
    unpaidLeaveDays: number;
    absentDays: number;
    lateMinutes: number;
    offExcessDays: number;
    breakLateMinutes: number;
    breakLateCharged: number;
    kpiScore: number | null;
    kpiGrade: string | null;
    adjustmentNote: string | null;
    sopFines: unknown;
    breakdown: unknown;
  };
  employee: { fullName: string; nik: string; position: { title: string } };
  outletName: string;
}

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const rp = (v: unknown) => rupiah.format(Number(v ?? 0));
const longDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const ymdDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

const KIND_LABEL: Record<MissedKind, string> = {
  OFF: 'Off',
  SAKIT: 'Sakit',
  IZIN: 'Izin',
  CUTI_TAHUNAN: 'Cuti tahunan',
  CUTI_KHUSUS: 'Cuti khusus',
  MANGKIR: 'Mangkir',
};
const DAY_LABEL = { WEEKDAY: '', WEEKEND: 'akhir pekan', HOLIDAY: 'libur nasional' } as const;

const INK = '#0f172a';
const MUTED = '#475569';
const LINE = '#cbd5e1';
const RED = '#b91c1c';

/** Slip gaji (satu atau banyak karyawan) sebagai PDF A4. */
export function renderPayslips(slips: SlipData[], rules: PayrollRules): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: 'Slip Gaji Barokah Grup' } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
  slips.forEach((s, i) => {
    if (i > 0) doc.addPage();
    if (s.row.isOffice) officeSlipPage(doc, s);
    else slipPage(doc, s);
  });
  // Panduan denda resto tidak berlaku untuk staf Kantor
  if (slips.some((s) => !s.row.isOffice)) {
    doc.addPage();
    deductionGuide(doc, rules);
  }
  doc.end();
  return done;
}

type Doc = InstanceType<typeof PDFDocument>;
const W = 595.28 - 80; // lebar isi A4

function ensure(doc: Doc, height: number) {
  if (doc.y + height > doc.page.height - doc.page.margins.bottom) doc.addPage();
}

function heading(doc: Doc, text: string) {
  ensure(doc, 40);
  doc.moveDown(0.6).font('Helvetica-Bold').fontSize(11).fillColor(INK).text(text, 40);
  const y = doc.y + 2;
  doc.moveTo(40, y).lineTo(40 + W, y).lineWidth(0.5).strokeColor(LINE).stroke();
  doc.moveDown(0.4);
}

function row(doc: Doc, label: string, value: string, opts: { bold?: boolean; color?: string; indent?: number } = {}) {
  ensure(doc, 16);
  const y = doc.y;
  const x = 40 + (opts.indent ?? 0);
  doc.font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5).fillColor(opts.color ?? INK);
  doc.text(label, x, y, { width: W - 150 - (opts.indent ?? 0) });
  const h = doc.y - y;
  doc.text(value, 40 + W - 150, y, { width: 150, align: 'right' });
  doc.y = y + Math.max(h, 13);
  doc.x = 40;
}

function note(doc: Doc, text: string) {
  ensure(doc, 14);
  doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(text, 40, doc.y, { width: W });
}

function slipHeader(doc: Doc, s: SlipData) {
  const r = s.row;
  doc.font('Helvetica-Bold').fontSize(15).fillColor(INK).text('SLIP GAJI', 40, 40);
  doc.font('Helvetica').fontSize(9.5).fillColor(MUTED).text(`Barokah Grup · ${s.outletName}`);
  doc.moveDown(0.5);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(INK).text(s.employee.fullName);
  doc.font('Helvetica').fontSize(9.5).fillColor(MUTED)
    .text(`NIK ${s.employee.nik} · ${s.employee.position.title} · bulan kerja ke-${r.tenureMonths + 1}`)
    .text(
      `Periode ${longDate.format(r.periodStart)} – ${longDate.format(r.periodEnd)} · ` +
        (r.status === 'DRAFT' ? 'DRAF (belum final)' : r.isPaid ? 'Final, sudah dibayar' : 'Final'),
    );
}

/** Slip staf Kantor: komponen manual dan potongan alpa saja. */
function officeSlipPage(doc: Doc, s: SlipData) {
  const r = s.row;
  const n = (k: string) => Number(r[k] ?? 0);
  slipHeader(doc, s);

  heading(doc, 'Pendapatan');
  const earnings: [string, string][] = [
    ['Gaji pokok', 'basicSalary'],
    ['Tunjangan lama bekerja', 'tenureAllowance'],
    ['Tunjangan transportasi', 'transportAllowance'],
    ['Insentif', 'bonusIncentive'],
  ];
  let gross = 0;
  for (const [label, key] of earnings) {
    gross += n(key);
    row(doc, label, rp(n(key)));
  }
  row(doc, 'Total pendapatan', rp(gross), { bold: true });

  heading(doc, 'Potongan');
  const deductions: [string, number][] = [
    ['Kasbon', n('kasbonDeduction')],
    [`Tidak masuk tanpa keterangan (${r.absentDays} hari)`, n('officeAbsentDeduction')],
  ];
  const shown = deductions.filter(([, v]) => v);
  for (const [label, v] of shown) row(doc, label, `-${rp(v)}`, { color: RED });
  if (!shown.length) note(doc, 'Tidak ada potongan.');
  else row(doc, 'Total potongan', `-${rp(shown.reduce((t, [, v]) => t + v, 0))}`, { bold: true, color: RED });

  heading(doc, 'Gaji bersih');
  row(doc, 'Gaji yang ditransfer', rp(n('netSalary')), { bold: true });
  if (r.adjustmentNote) note(doc, `Catatan HR: ${r.adjustmentNote}`);

  heading(doc, 'Kehadiran');
  note(
    doc,
    `Hari kerja ${n('daysEmployed')} (Senin–Sabtu, di luar tanggal merah keagamaan) · hadir ${r.daysPresent} · ` +
      `tidak masuk tanpa keterangan ${r.absentDays} · total terlambat ${r.lateMinutes} menit (dicatat, tanpa denda).`,
  );
  doc.moveDown(1);
  note(doc, 'Slip ini dibuat otomatis oleh HRIS Barokah Grup.');
}

function slipPage(doc: Doc, s: SlipData) {
  const r = s.row;
  const b = (r.breakdown ?? null) as PayrollBreakdown | null;
  const n = (k: string) => Number(r[k] ?? 0);

  // Kepala slip
  slipHeader(doc, s);

  // Pendapatan
  heading(doc, 'Pendapatan (ditransfer bersama gaji)');
  const earnings: [string, string][] = [
    [b?.basicDays != null ? `Gaji pokok (gaji harian ${rp(b.dailyRate)} × ${b.basicDays} hari berjalan)` : 'Gaji pokok', 'basicSalary'],
    [b?.mealDays != null ? `Uang makan (${b.mealDays} hari masuk tepat waktu)` : 'Uang makan', 'mealAllowance'],
    ['Tunjangan masa kerja', 'tenureAllowance'],
    ['Tunjangan keluarga', 'familyAllowance'],
    [`Tunjangan full hadir (${b?.unusedOff ?? 0} jatah off tidak diambil)`, 'attendanceAllowance'],
    [`Insentif KPI${r.kpiScore !== null ? ` (KPI ${r.kpiScore}${r.kpiGrade ? `, nilai ${r.kpiGrade}` : ''})` : ''}`, 'bonusIncentive'],
    [`Lembur (${r.daysPresent} hari masuk)`, 'overtimePay'],
    ['Service charge', 'serviceCharge'],
    ['Bonus lain', 'otherEarning'],
  ];
  let gross = 0;
  for (const [label, key] of earnings) {
    gross += n(key);
    if (key === 'basicSalary' || n(key)) row(doc, label, rp(n(key)));
  }
  row(doc, 'Total pendapatan', rp(gross), { bold: true });

  // Potongan
  heading(doc, 'Potongan');
  const unpaidDays = r.unpaidLeaveDays + r.absentDays + r.offExcessDays;
  const deductions: [string, number][] = [
    [
      `Hari tanpa gaji: ${[r.unpaidLeaveDays && `${r.unpaidLeaveDays} izin/sakit tidak dibayar`, r.absentDays && `${r.absentDays} mangkir`, r.offExcessDays && `${r.offExcessDays} off melebihi jatah`].filter(Boolean).join(', ') || '-'}`,
      unpaidDays ? n('unpaidDeduction') : 0,
    ],
    [`Terlambat masuk (${b?.late?.length ?? 0} hari)`, n('latePenalty')],
    [`Terlambat istirahat (${r.breakLateCharged} dari ${r.breakLateMinutes} menit dipotong)`, n('breakLatePenalty')],
    [
      `Denda off${b ? ` (${[b.weekendOffDays && `${b.weekendOffDays} akhir pekan`, b.holidayOffDays && `${b.holidayOffDays} libur nasional`, b.offExcessDays && `${b.offExcessDays} melebihi jatah`].filter(Boolean).join(', ')})` : ''}`,
      n('offFine'),
    ],
    ...((Array.isArray(r.sopFines) ? r.sopFines : []) as { code: string; qty: number; amount: number }[]).map(
      (f) => [`${SOP_FINES[f.code as SopFineCode]?.label ?? f.code} × ${f.qty}`, f.amount] as [string, number],
    ),
    ['Denda stok', n('stockFineDeduction')],
    ['Denda / sanksi lain', n('sanctionDeduction')],
    ['Cicilan kasbon', n('kasbonDeduction')],
    ['BPJS Kesehatan', n('bpjsKesehatan')],
    ['BPJS Ketenagakerjaan', n('bpjsKetenagakerjaan')],
    ['Potongan lain', n('otherDeduction')],
  ];
  const shown = deductions.filter(([, v]) => v);
  let totalDeductions = 0;
  for (const [label, v] of shown) {
    totalDeductions += v;
    row(doc, label, `-${rp(v)}`, { color: RED });
  }
  if (!shown.length) note(doc, 'Tidak ada potongan.');
  else row(doc, 'Total potongan', `-${rp(totalDeductions)}`, { bold: true, color: RED });

  // Ringkasan uang diterima
  heading(doc, 'Ringkasan uang yang Anda terima');
  const outside = n('monthlyBonus') + n('dailyBonus');
  row(doc, 'A. Gaji yang ditransfer akhir bulan (gaji bersih)', rp(n('netSalary')), { bold: true });
  row(doc, 'B. Pendapatan di luar gaji', rp(outside), { bold: true });
  if (n('monthlyBonus')) row(doc, 'Bonus bulanan', rp(n('monthlyBonus')), { indent: 12 });
  if (n('dailyBonus')) row(doc, 'Bonus harian', rp(n('dailyBonus')), { indent: 12 });
  row(doc, 'Total pendapatan bulan ini (A + B)', rp(n('netSalary') + outside), { bold: true });
  if (r.adjustmentNote) note(doc, `Catatan HR: ${r.adjustmentNote}`);

  // Off dan tidak masuk
  heading(doc, 'Rincian off dan tidak masuk');
  if (!b) {
    note(doc, 'Rincian belum tersedia untuk gaji yang dihitung sebelum fitur ini ada.');
  } else {
    if (!b.hasRoster) note(doc, 'Jadwal kerja periode ini belum dibuat, jadi off tidak dihitung.');
    else
      note(
        doc,
        `Hadir ${r.daysPresent} hari · off ${b.offTaken} dari jatah ${b.offQuota} · ` +
          `${b.days.filter((d) => d.kind === 'SAKIT').length} sakit · ${b.days.filter((d) => d.kind === 'IZIN').length} izin · ` +
          `${b.days.filter((d) => d.kind.startsWith('CUTI')).length} cuti · ${b.days.filter((d) => d.kind === 'MANGKIR').length} mangkir`,
      );
    doc.moveDown(0.3);
    if (!b.days.length) note(doc, 'Tidak ada hari off atau tidak masuk.');
    for (const d of b.days) {
      const tags = [DAY_LABEL[d.dayType], d.unpaid ? 'tidak dibayar' : ''].filter(Boolean).join(', ');
      row(doc, `${shortDate.format(ymdDate(d.date))}`, `${KIND_LABEL[d.kind] ?? d.kind}${tags ? ` (${tags})` : ''}`, { indent: 8 });
    }
  }

  // Terlambat
  heading(doc, 'Rincian terlambat');
  const late = b?.late ?? [];
  if (!late.length) note(doc, r.lateMinutes ? `Total ${r.lateMinutes} menit.` : 'Tidak pernah terlambat.');
  for (const l of late) {
    row(doc, `${shortDate.format(ymdDate(l.date))}${l.clockIn ? ` · masuk ${l.clockIn}` : ''}`, `${l.minutes} menit`, { indent: 8 });
  }
  if (late.length) row(doc, 'Total terlambat', `${late.length} hari, ${r.lateMinutes} menit${n('latePenalty') ? ` · -${rp(n('latePenalty'))}` : ''}`, { bold: true });

  // Terlambat kembali dari istirahat
  heading(doc, 'Rincian terlambat istirahat');
  const bl = b?.breakLate ?? [];
  if (!bl.length) note(doc, 'Tidak pernah terlambat kembali dari istirahat.');
  for (const l of bl) {
    row(
      doc,
      shortDate.format(ymdDate(l.date)),
      `${l.minutes} menit${l.charged ? ` · ${l.charged} dipotong` : ' · ditoleransi'}`,
      { indent: 8, color: l.charged ? RED : INK },
    );
  }
  if (bl.length) row(doc, 'Total', `${r.breakLateMinutes} menit · ${r.breakLateCharged} dipotong${n('breakLatePenalty') ? ` · -${rp(n('breakLatePenalty'))}` : ''}`, { bold: true });

  doc.moveDown(1);
  note(doc, 'Slip ini dibuat otomatis oleh HRIS Barokah Grup. Penjelasan jenis potongan ada di halaman terakhir.');
}

/** Halaman penjelasan jenis potongan (mengacu SOP). */
export function deductionGuideItems(rules: PayrollRules): [string, string][] {
  return [
    ['Hari tanpa gaji (SOP-HR-006)', 'Gaji pokok ÷ 30 per hari untuk izin, mangkir, sakit rawat jalan, sakit rawat inap hari ke-4 dst, dan off melebihi jatah.'],
    ['Terlambat masuk', `${rp(rules.latePenaltyPerMinute)} per hari terlambat dari jam mulai shift, berapa pun menitnya. Telat lewat batas jam cabang (awal 12:00) juga tidak dapat istirahat dan diberi teguran. Supervisor dan Asisten Supervisor tidak dipotong.`],
    [
      'Terlambat kembali dari istirahat',
      `Toleransi ${rules.breakLateDailyTolerance} menit per hari dan ${rules.breakLateMonthlyTolerance} menit per periode; kelebihannya ${rp(rules.breakLatePenaltyPerMinute)} per menit. Istirahat paling lambat dimulai sesuai toleransi cabang (bawaan 15 menit) setelah sesi; lewat itu dimulai otomatis; belum menekan selesai = dianggap masih istirahat.`,
    ],
    ['Off di akhir pekan (SOP-HR-003)', `${rp(rules.weekendOffFine)} per hari Sabtu/Minggu yang diambil off; jatah off ikut berkurang.`],
    ['Off di libur nasional (SOP-HR-003)', `${rp(rules.holidayOffFine)} per hari libur nasional yang diambil off; jatah off ikut berkurang.`],
    [
      `Off melebihi jatah ${rules.offQuota} hari (SOP-HR-003/006)`,
      `Gaji pokok ÷ 30 per hari, ditambah denda ${rp(rules.excessOffFineStaff)}/hari (staf) atau ${rp(rules.excessOffFineLeader)}/hari (leader).`,
    ],
    ['Pengajuan off mendadak (< H-3)', `${rp(rules.fineShortNotice)} per kejadian.`],
    ['Sakit di weekend/libur nasional tanpa surat dokter', `${rp(rules.fineSickNoLetter)} per kejadian.`],
    ['Masuk 25–50% jam kerja di weekend/libur nasional', `${rp(rules.fineHalfDay)} per kejadian; gaji, makan dan lembur hari itu tidak dibayar.`],
    ['Masuk < 25% jam kerja di weekend/libur nasional', `${rp(rules.fineQuarterDay)} per kejadian, dianggap tidak masuk, dan SP1.`],
    ['Cicilan kasbon (SOP-HR-002/004)', `Cicilan bulanan, paling banyak ${rules.kasbonMaxPercent}% gaji pokok, dan tidak membuat gaji minus.`],
    ['Denda / sanksi lain, BPJS, potongan lain', 'Diisi HR dengan catatan yang tampil di slip.'],
    ['Tidak memotong gaji', 'Cuti tahunan, cuti khusus, dan sakit rawat inap 3 hari pertama yang disetujui.'],
  ];
}

function deductionGuide(doc: Doc, rules: PayrollRules) {
  doc.font('Helvetica-Bold').fontSize(13).fillColor(INK).text('Jenis potongan gaji', 40, 40);
  note(doc, 'Mengacu SOP Barokah Grup. Nominal mengikuti Aturan Gaji yang berlaku.');
  doc.moveDown(0.5);
  for (const [title, body] of deductionGuideItems(rules)) {
    ensure(doc, 36);
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(INK).text(title, 40, doc.y, { width: W });
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(body, 40, doc.y, { width: W });
    doc.moveDown(0.4);
  }
}
