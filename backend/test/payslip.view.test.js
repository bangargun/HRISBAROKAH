// Isi slip gaji (kalender dan cara hitung), lihat src/modules/payroll/payslip-view.ts
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildSlip, maskedAccount } = require('../dist/modules/payroll/payslip-view');

const row = {
  periodStart: '2026-11-09',
  periodEnd: '2026-12-08',
  tenureMonths: 7, daysEmployed: 30, daysPresent: 27, lateMinutes: 12, unpaidLeaveDays: 1, absentDays: 0, offExcessDays: 0,
  breakLateMinutes: 13, breakLateCharged: 5, breakLatePenalty: 5000,
  basicSalary: '1200000.00', mealAllowance: 520000, tenureAllowance: 100000, familyAllowance: 0, attendanceAllowance: 0, overtimePay: 200000,
  bonusIncentive: 0, kpiScore: 85, kpiGrade: 'B', unpaidDeduction: 40000, offFine: 200000, latePenalty: 0, kasbonDeduction: 150000,
  kasbonAllocations: [{ kasbonId: 'k', amount: 150000, loanAmount: 600000, disbursedAt: '2026-10-14', remainingAfter: 300000 }],
  sopFines: [], monthlyBonus: 0, dailyBonus: 75000, netSalary: 1625000,
  breakdown: {
    hasRoster: true, offQuota: 2, offTaken: 1, weekendOffDays: 1, holidayOffDays: 0, offExcessDays: 0, unusedOff: 0, isLeader: false,
    dailyRate: 40000, basicDays: null, mealDays: 26,
    presentDates: ['2026-11-09', '2026-11-12', '2026-11-20', '2026-11-21'],
    late: [{ date: '2026-11-12', clockIn: '09:12', minutes: 12 }],
    breakLate: [{ date: '2026-11-20', minutes: 10, tolerated: 5, charged: 5 }, { date: '2026-11-21', minutes: 3, tolerated: 3, charged: 0 }],
    days: [
      { date: '2026-11-14', kind: 'OFF', dayType: 'WEEKEND', unpaid: false },
      { date: '2026-12-02', kind: 'SAKIT', dayType: 'WEEKDAY', unpaid: true },
    ],
  },
};
const plain = (s) => s && s.replace(/\u00a0/g, ' ');
const day = (s, d) => { const x = s.days.find((y) => y.date === d); return [x.tone, x.label, ...x.notes.map(plain)]; };

test('kalender slip memuat seluruh periode dengan akibat ke gaji', () => {
  const s = buildSlip(row);
  assert.equal(s.days.length, 30);
  assert.deepEqual(day(s, '2026-11-09'), ['HADIR', 'Hadir']);
  assert.deepEqual(day(s, '2026-11-12'), ['TELAT', 'Telat 12 mnt', 'Tanpa uang makan']);
  assert.deepEqual(day(s, '2026-11-20'), ['ISTIRAHAT', 'Istirahat +10', '–Rp 5.000']);
  assert.deepEqual(day(s, '2026-11-21'), ['HADIR', 'Istirahat +3', 'Ditoleransi']);
  assert.deepEqual(day(s, '2026-11-14'), ['OFF', 'Off', 'Kena denda off']);
  assert.deepEqual(day(s, '2026-12-02'), ['ABSEN', 'Sakit', '–Rp 40.000']);
  assert.deepEqual(day(s, '2026-12-08'), ['KOSONG', '']);
});

test('jumlah slip cocok dengan gaji bersih, tarif hanya ditulis bila hasil kalinya benar', () => {
  const s = buildSlip(row);
  assert.equal(s.gross - s.totalDeductions, s.net);
  const note = (l) => plain([...s.earnings, ...s.deductions].find((x) => x.label === l)?.note);
  assert.equal(note('Uang makan'), '26 hari masuk tepat waktu × Rp 20.000');
  assert.equal(note('Lembur'), '27 hari masuk', '200.000 adalah batas, bukan 27 × tarif');
  const lembur = (p) => buildSlip({ ...row, overtimePay: 0, ...p }).earnings.find((x) => x.label === 'Lembur');
  assert.equal(lembur({}).note, 'Tarif lembur cabang ini Rp 0');
  assert.equal(lembur({ daysPresent: 0 }).note, 'Belum ada hari masuk');
  assert.equal(note('Hari tanpa gaji'), '1 hari × Rp 40.000 (1 izin/sakit tidak dibayar)');
  assert.equal(note('Tunjangan full hadir'), 'Jatah 2 hari sudah terpakai: 1 off, 1 sakit');
  assert.equal(note('Tunjangan prestasi (KPI)'), 'KPI 85, nilai B. Diberikan untuk nilai A');
  assert.equal(note('Cicilan kasbon'), 'Kasbon Rp 600.000 tanggal 14 Okt 2026, sisa Rp 300.000');
  assert.equal(note('Tunjangan keluarga'), undefined, 'nol tanpa sebab yang diketahui tidak ditampilkan');
  const keluarga = buildSlip({ ...row, breakdown: { ...row.breakdown, familyZeroNote: 'Sebab' } }).earnings.find((x) => x.label === 'Tunjangan keluarga');
  assert.deepEqual([keluarga.amount, keluarga.note], [0, 'Sebab']);
});

test('slip lama tanpa tanggal hadir dan gaji kantor tetap bisa ditampilkan', () => {
  const { presentDates, ...old } = row.breakdown;
  assert.match(buildSlip({ ...row, breakdown: old }).daysNote, /dihitung sebelum/);
  assert.equal(buildSlip({ ...row, breakdown: null }).gross, 2020000);
  const office = buildSlip({ ...row, isOffice: true, absentDays: 1, officeAbsentDeduction: 50000, breakdown: { presentDates: ['2026-11-09'], late: [], days: [{ date: '2026-11-10', kind: 'MANGKIR', dayType: 'WEEKDAY', unpaid: true }] } });
  assert.deepEqual(day(office, '2026-11-10'), ['ABSEN', 'Mangkir', '–Rp 50.000']);
  assert.equal(office.earnings.some((e) => e.amount === 0), false);
});

test('rekening di slip hanya memuat 4 angka terakhir', () => {
  assert.equal(maskedAccount({ bankName: 'BRI', bankAccountNumber: '001234567890', bankAccountHolder: 'Dimas' }), 'BRI ••••7890 a.n. Dimas');
  assert.equal(maskedAccount({ bankName: null, bankAccountNumber: null, bankAccountHolder: null }), null);
});

test('slip Kepala Cabang: baris insentif sendiri dengan asal nilainya', () => {
  const headNote = 'Scorecard Kepala Cabang Desember 2026: 91.2, nilai A';
  const line = (over, note) => buildSlip({ ...row, kpiScore: null, kpiGrade: null, ...over, breakdown: { ...row.breakdown, headNote: note } }).earnings.find((e) => /Insentif|prestasi/.test(e.label));
  assert.deepEqual(line({ bonusIncentive: 100000 }, headNote), { label: 'Insentif Kepala Cabang', amount: 100000, note: headNote });
  assert.equal(line({}, 'Scorecard Kepala Cabang Desember 2026 belum final').amount, 0);
});
