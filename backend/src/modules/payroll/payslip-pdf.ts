import { existsSync } from 'fs';
import { join } from 'path';
import PDFDocument = require('pdfkit');
import { PayrollRules } from './payroll.calculator';
import { SlipLine, SlipTone, SlipView, rp } from './payslip-view';

/** Data satu slip: baris gaji tersimpan, isi slip siap tampil, karyawan dan cabang. */
export interface SlipData {
  row: {
    periodStart: Date;
    periodEnd: Date;
    periodYear: number;
    periodMonth: number;
    status: string;
    isPaid: boolean;
    isOffice: boolean;
    adjustmentNote: string | null;
  };
  slip: SlipView;
  /** Rekening tujuan, sudah disamarkan */
  account: string | null;
  employee: { fullName: string; nik: string; position: { title: string } };
  outletName: string;
}

const longDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortMonth = new Intl.DateTimeFormat('id-ID', { month: 'short', timeZone: 'UTC' });

const INK = '#15181e';
const MUTED = '#5a6779';
const LINE = '#cbd5e1';
const RED = '#be123c';
const GREEN = '#065f46';
const BLUE = '#1e40af';
const YELLOW = '#fde047';
/** [latar, tulisan] per status hari; sama dengan web admin dan aplikasi kru. */
const TONES: Record<SlipTone, [string, string]> = {
  HADIR: ['#d1fae5', '#022c22'],
  TELAT: [YELLOW, INK],
  ISTIRAHAT: ['#fed7aa', INK],
  OFF: ['#5b21b6', '#ffffff'],
  CUTI: [BLUE, '#ffffff'],
  ABSEN: [RED, '#ffffff'],
  KOSONG: ['#f1f5f9', MUTED],
};
const LOGO = join(__dirname, '../../../assets/logo-barokah.jpg');

/** Slip gaji (satu atau banyak karyawan) sebagai PDF A4. */
export function renderPayslips(slips: SlipData[], rules: PayrollRules): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: X, info: { Title: 'Slip Gaji Barokah Grup' } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
  slips.forEach((s, i) => {
    if (i > 0) doc.addPage();
    slipPage(doc, s);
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
const PAGE = 595.28;
const X = 36;
const W = PAGE - 2 * X; // lebar isi A4

function ensure(doc: Doc, height: number) {
  if (doc.y + height > doc.page.height - doc.page.margins.bottom) doc.addPage();
}

function note(doc: Doc, text: string) {
  ensure(doc, 14);
  doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(text, X, doc.y, { width: W });
}

/** Satu baris yang dikecilkan sampai muat, agar nama panjang tidak terpotong. */
function fitText(doc: Doc, text: string, x: number, y: number, width: number, size: number, min: number) {
  let s = size;
  while (s > min && doc.fontSize(s).widthOfString(text) > width) s -= 0.5;
  doc.fontSize(s).text(text, x, y, { width, height: s * 1.2, ellipsis: true, lineBreak: false });
}

function header(doc: Doc, s: SlipData) {
  const r = s.row;
  const H = 122;
  const side = 200;
  doc.rect(0, 0, PAGE - side, H).fill(BLUE);
  doc.rect(PAGE - side, 0, side, H).fill(YELLOW);
  const w = PAGE - side - X - 12;
  if (existsSync(LOGO)) doc.image(LOGO, X, 16, { height: 27 });
  const status = r.status === 'DRAFT' ? 'draf, belum final' : r.isPaid ? 'sudah dibayar' : 'final';
  const month = monthName.format(new Date(Date.UTC(r.periodYear, r.periodMonth - 1, 1)));
  doc.fillColor('#ffffff').font('Helvetica').fontSize(9.5).text(`Slip gaji ${month}, ${status}`, X + 78, 25, { width: w - 78, lineBreak: false });
  doc.font('Helvetica-Bold');
  fitText(doc, s.employee.fullName, X, 57, w, 19, 11);
  doc.font('Helvetica');
  fitText(doc, `${s.employee.position.title}, ${s.outletName}, ${s.employee.nik}`, X, 82, w, 9.5, 7);
  if (s.account) fitText(doc, s.account, X, 96, w, 9.5, 7);

  const sx = PAGE - side + 18;
  doc.fillColor(INK).font('Helvetica').fontSize(9.5).text(r.isPaid ? 'Gaji yang ditransfer' : 'Gaji yang akan ditransfer', sx, 52, { width: side - 30, lineBreak: false });
  doc.font('Helvetica-Bold');
  fitText(doc, rp(s.slip.net), sx, 67, side - 30, 21, 12);
  doc.font('Helvetica');
  fitText(doc, `${rp(s.slip.gross)} dikurangi ${rp(s.slip.totalDeductions)}`, sx, 94, side - 30, 8.5, 6.5);
  doc.y = H + 16;
}

function calendar(doc: Doc, s: SlipData) {
  const { days, daysNote, stats } = s.slip;
  doc.font('Helvetica-Bold').fontSize(11.5).fillColor(INK)
    .text(`Kehadiran ${longDate.format(s.row.periodStart)} sampai ${longDate.format(s.row.periodEnd)}`, X, doc.y, { width: W });
  const top = doc.y + 7;
  const gap = 3;
  const cw = (W - 6 * gap) / 7;
  const ch = 43;
  doc.font('Helvetica').fontSize(8).fillColor(MUTED);
  ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'].forEach((d, i) => doc.text(d, X + i * (cw + gap), top, { width: cw, lineBreak: false }));
  const lead = (new Date(`${days[0].date}T00:00:00Z`).getUTCDay() + 6) % 7;
  days.forEach((d, i) => {
    const slot = lead + i;
    const x = X + (slot % 7) * (cw + gap);
    const y = top + 12 + Math.floor(slot / 7) * (ch + gap);
    const [bg, fg] = TONES[d.tone];
    const date = new Date(`${d.date}T00:00:00Z`);
    doc.roundedRect(x, y, cw, ch, 2.5).fill(bg);
    doc.fillColor(fg).font('Helvetica-Bold').fontSize(8.5)
      .text(`${date.getUTCDate()}${i === 0 || date.getUTCDate() === 1 ? ` ${shortMonth.format(date)}` : ''}`, x + 5, y + 4, { width: cw - 8, lineBreak: false });
    if (d.label) fitText(doc, d.label, x + 5, y + 15, cw - 8, 8, 6);
    doc.font('Helvetica');
    d.notes.forEach((t, k) => fitText(doc, t, x + 5, y + 25 + k * 8.5, cw - 8, 7, 5));
  });
  doc.x = X;
  doc.y = top + 12 + Math.ceil((lead + days.length) / 7) * (ch + gap) + 1;
  if (daysNote) note(doc, daysNote);

  const y = doc.y + 6;
  const rule = (at: number) => doc.moveTo(X, at).lineTo(X + W, at).lineWidth(1).strokeColor(INK).stroke();
  rule(y);
  const sw = W / stats.length;
  stats.forEach((st, i) => {
    doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(st.label, X + i * sw, y + 6, { width: sw - 6, lineBreak: false });
    doc.fillColor(INK).font('Helvetica-Bold');
    fitText(doc, st.value, X + i * sw, y + 17, sw - 6, 11, 7);
  });
  rule(y + 34);
  doc.y = y + 46;
}

const GAP = 26;
const CW = (W - GAP) / 2;

/** Pendapatan kiri, potongan kanan; berpindah halaman per pasangan baris agar tidak terpotong. */
function amounts(doc: Doc, slip: SlipView) {
  const cols: { title: string; total: number; items: SlipLine[]; minus: boolean; x: number }[] = [
    { title: 'Pendapatan', total: slip.gross, items: slip.earnings, minus: false, x: X },
    { title: 'Potongan', total: slip.totalDeductions, items: slip.deductions, minus: true, x: X + CW + GAP },
  ];
  const money = (v: number, minus: boolean) => (minus && v ? `–${rp(v)}` : rp(v));
  ensure(doc, 50);
  let y = doc.y;
  for (const c of cols) {
    doc.font('Helvetica-Bold').fontSize(11.5).fillColor(c.minus ? RED : GREEN);
    doc.text(c.title, c.x, y, { width: CW / 2, lineBreak: false });
    doc.text(money(c.total, c.minus), c.x + CW / 2, y, { width: CW / 2, align: 'right', lineBreak: false });
    if (!c.items.length) doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('Tidak ada potongan.', c.x, y + 19, { width: CW });
  }
  doc.y = y + 18;
  const nw = CW - 76;
  const height = (l?: SlipLine) => (!l ? 0 : 17 + (l.note ? doc.font('Helvetica').fontSize(7.5).heightOfString(l.note, { width: nw }) : 0));
  const count = Math.max(slip.earnings.length, slip.deductions.length);
  for (let i = 0; i < count; i++) {
    const h = Math.max(...cols.map((c) => height(c.items[i])));
    ensure(doc, h);
    y = doc.y;
    for (const c of cols) {
      const l = c.items[i];
      if (!l) continue;
      const color = l.amount ? (c.minus ? RED : INK) : MUTED;
      doc.font('Helvetica-Bold').fontSize(9).fillColor(l.amount ? INK : MUTED).text(l.label, c.x, y + 3, { width: nw, lineBreak: false });
      doc.fillColor(color).text(money(l.amount, c.minus), c.x + nw, y + 3, { width: CW - nw, align: 'right', lineBreak: false });
      if (l.note) doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(l.note, c.x, y + 14, { width: nw });
      doc.moveTo(c.x, y + h).lineTo(c.x + CW, y + h).lineWidth(0.5).strokeColor(LINE).stroke();
    }
    doc.y = y + h;
  }
  doc.x = X;
  doc.y += 8;
}

function slipPage(doc: Doc, s: SlipData) {
  header(doc, s);
  calendar(doc, s);
  amounts(doc, s.slip);
  if (s.slip.outside.length) note(doc, `Di luar gaji ini: ${s.slip.outside.map((o) => `${o.label.toLowerCase()} ${rp(o.amount)}${o.note ? ` (${o.note})` : ''}`).join(', ')}.`);
  if (s.row.adjustmentNote) note(doc, `Catatan HR: ${s.row.adjustmentNote}`);
  note(doc, `Dibuat otomatis oleh HRIS Barokah Grup.${s.row.isOffice ? '' : ' Penjelasan jenis potongan ada di halaman terakhir.'} Ada yang tidak cocok? Hubungi HR.`);
}

/** Halaman penjelasan jenis potongan (mengacu SOP). */
export function deductionGuideItems(rules: PayrollRules): [string, string][] {
  return [
    ['Hari tanpa gaji (SOP-HR-006)', 'Gaji pokok ÷ 30 per hari untuk izin, mangkir, sakit rawat jalan, sakit rawat inap hari ke-4 dst, dan off melebihi jatah.'],
    ['Terlambat masuk', 'Tidak dapat uang makan hari itu, tanpa denda lain; telat 1 menit sudah kena. Telat lewat batas jam cabang (awal 12:00) juga tidak dapat istirahat dan diberi teguran. Supervisor dan Asisten Supervisor tetap dapat uang makan.'],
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
  doc.font('Helvetica-Bold').fontSize(13).fillColor(INK).text('Jenis potongan gaji', X, 40);
  note(doc, 'Mengacu SOP Barokah Grup. Nominal mengikuti Aturan Gaji yang berlaku.');
  doc.moveDown(0.5);
  for (const [title, body] of deductionGuideItems(rules)) {
    ensure(doc, 36);
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(INK).text(title, X, doc.y, { width: W });
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(body, X, doc.y, { width: W });
    doc.moveDown(0.4);
  }
}
