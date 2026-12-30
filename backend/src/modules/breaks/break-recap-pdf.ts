import PDFDocument = require('pdfkit');
import type { BreakRecapService } from './break-recap.service';

type Recap = Awaited<ReturnType<BreakRecapService['recapFor']>>;
type Doc = InstanceType<typeof PDFDocument>;
type Col = { label: string; width: number; right?: boolean };
type Row = { cells: string[]; bold?: boolean; alert?: number[] };

const X = 36;
const W = 595.28 - 2 * X;
const [INK, MUTED, LINE, RED, HEAD] = ['#2b1a10', '#6b5a4e', '#ddd0c5', '#be123c', '#a9420b'];
const dayFmt = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
const longDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const at = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const rp = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;
const mins = (n: number) => (n ? `${n} mnt` : '-');

const DAYS: Col[] = [
  { label: 'Tanggal', width: 118 }, { label: 'Mulai', width: 62 }, { label: 'Selesai', width: 95 },
  { label: 'Durasi', width: 78, right: true }, { label: 'Telat kembali', width: 85, right: true }, { label: 'Denda', width: W - 438, right: true },
];
const TOTALS: Col[] = [
  { label: 'Karyawan', width: 150 }, { label: 'Istirahat', width: 50, right: true }, { label: 'Total durasi', width: 68, right: true },
  { label: 'Telat kembali', width: 68, right: true }, { label: 'Ditoleransi', width: 58, right: true }, { label: 'Kena denda', width: 66, right: true }, { label: 'Denda', width: W - 460, right: true },
];

function fit(doc: Doc, text: string, x: number, y: number, width: number, size: number, align: 'left' | 'right' = 'left') {
  let s = size;
  while (s > 6 && doc.fontSize(s).widthOfString(text) > width) s -= 0.5;
  doc.fontSize(s).text(text, x, y, { width, height: s * 1.2, ellipsis: true, align });
}

/** Tabel sederhana; kepala diulang bila pindah halaman. */
function table(doc: Doc, cols: Col[], rows: Row[], h: number) {
  let y = doc.y;
  const line = (cells: string[], paint: (i: number) => string, font: string) => {
    let x = X;
    cols.forEach((c, i) => {
      doc.font(font).fillColor(paint(i));
      fit(doc, cells[i], x + 5, y + (h - 9) / 2, c.width - 10, 9, c.right ? 'right' : 'left');
      x += c.width;
    });
    y += h;
  };
  const head = () => {
    doc.rect(X, y, W, h).fill(HEAD);
    line(cols.map((c) => c.label), () => '#ffffff', 'Helvetica-Bold');
  };
  head();
  for (const r of rows) {
    if (y + h > doc.page.height - doc.page.margins.bottom) {
      doc.addPage();
      y = doc.y;
      head();
    }
    line(r.cells, (i) => (r.alert?.includes(i) ? RED : INK), r.bold ? 'Helvetica-Bold' : 'Helvetica');
    doc.moveTo(X, y).lineTo(X + W, y).lineWidth(0.5).stroke(LINE);
  }
  doc.x = X;
  doc.y = y + 14;
}

/** Rekap istirahat: satu halaman per karyawan (semua tanggal periode), lalu hitungan telat dan dendanya. */
export function renderBreakRecap(recap: Recap, dates: string[], employeeId?: string): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: X, info: { Title: `Rekap istirahat ${recap.outlet.name}` } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
  const { rules, outlet, period } = recap;
  const range = `${longDate.format(at(period.start))} sampai ${longDate.format(at(period.end))}`;

  const title = (text: string, sub: string) => {
    doc.fillColor(INK).font('Helvetica-Bold');
    fit(doc, text, X, doc.y, W, 16);
    doc.moveDown(0.2).font('Helvetica').fontSize(9.5).fillColor(MUTED).text(`${sub}\n${range}`, X, doc.y, { width: W });
    doc.moveDown(0.8);
  };
  const minutesOf = (id: string) => recap.rows.reduce((n, r) => n + (r.employeeId === id ? r.minutes : 0), 0);
  const totals = (list: Recap['summary']) => {
    const sum = (f: (s: Recap['summary'][number]) => number) => list.reduce((n, s) => n + f(s), 0);
    const row = (name: string, f: (g: (s: Recap['summary'][number]) => number) => number): Row => ({
      cells: [name, `${f((s) => s.breaks)} kali`, mins(f((s) => minutesOf(s.employeeId))), mins(f((s) => s.lateMinutes)), mins(f((s) => s.tolerated)), mins(f((s) => s.charged)), f((s) => s.penalty) ? rp(f((s) => s.penalty)) : '-'],
      alert: f((s) => s.penalty) ? [5, 6] : [],
    });
    table(doc, TOTALS, [...list.map((s) => row(s.fullName, (g) => g(s))), ...(list.length > 1 ? [{ ...row('Total', sum), bold: true }] : [])], 18);
    doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(
      `Batas istirahat ${outlet.breakLimitMins} menit. Telat kembali = durasi dikurangi batas. Toleransi ${rules.dailyTolerance} menit per hari dan ${rules.monthlyTolerance} menit per periode; ` +
        `sisanya didenda ${rp(rules.penaltyPerMinute)} per menit.`,
      X, doc.y, { width: W },
    );
  };

  const people = recap.summary.filter((s) => !employeeId || s.employeeId === employeeId).sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
  people.forEach((s, i) => {
    if (i) doc.addPage();
    title(`Istirahat ${s.fullName}`, `${s.position}, ${outlet.name}`);
    const rows = dates.flatMap((date): Row[] => {
      const day = dayFmt.format(at(date));
      const list = recap.rows.filter((r) => r.employeeId === s.employeeId && r.date === date).sort((a, b) => a.start.localeCompare(b.start));
      if (!list.length) return [{ cells: [day, '-', '-', '-', '-', '-'] }];
      return list.map((r, k) => ({
        cells: [k ? '' : day, r.start, r.end ?? 'belum selesai', mins(r.minutes), mins(r.lateMinutes), r.charged ? rp(Math.round(r.charged * rules.penaltyPerMinute)) : r.tolerated ? 'ditoleransi' : '-'],
        alert: r.charged ? [4, 5] : [],
      }));
    });
    table(doc, DAYS, rows, 17);
    if (doc.y + 80 > doc.page.height - doc.page.margins.bottom) doc.addPage();
    totals([s]);
  });
  if (!employeeId || !people.length) {
    if (people.length) doc.addPage();
    title(`Telat dan denda istirahat`, outlet.name);
    if (people.length) totals(people);
    else doc.fontSize(10).fillColor(INK).text('Belum ada istirahat tercatat pada periode ini.');
  }
  doc.end();
  return done;
}
