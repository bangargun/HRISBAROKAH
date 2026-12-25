// Uji gaji staf Kantor (docs/superpowers/specs/2026-12-09-office-attendance-design.md). Jalankan: npm test.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { offBeyondQuota, officeWorkDays, calculateOfficePayroll } = require('../dist/modules/payroll/office.calculator');

// 2026-11-26 (Kamis) s.d. 2026-12-25 (Jumat)
const period = { start: '2026-11-26', end: '2026-12-25' };
const manual = { basicSalary: 3_000_000, tenureAllowance: 100_000, transportAllowance: 200_000, bonusIncentive: 150_000, kasbonDeduction: 250_000 };

test('Minggu dan tanggal merah keagamaan bukan hari kerja; libur non-keagamaan tetap kerja', () => {
  const days = officeWorkDays(period, '2020-01-01', null, ['2026-12-25']);
  assert.ok(!days.includes('2026-11-29')); // Minggu
  assert.ok(!days.includes('2026-12-25')); // Natal (keagamaan)
  assert.ok(days.includes('2026-11-28')); // Sabtu tetap kerja
  // 30 hari periode − 4 Minggu − 1 tanggal merah keagamaan
  assert.equal(days.length, 25);
});

test('mengikuti hari resto: semua hari kerja; off lewat jatah tidak bebas potongan', () => {
  assert.equal(officeWorkDays(period, '2020-01-01', null, ['2026-12-25'], true).length, 30);
  // Off 27 Nov tetap masuk kerja, jadi tidak memakai jatah; yang lewat jatah adalah off paling akhir
  assert.deepEqual(offBeyondQuota(['2026-12-01', '2026-11-27', '2026-11-29', '2026-11-30'], ['2026-11-27'], 2), ['2026-12-01']);
  assert.deepEqual(offBeyondQuota(['2026-11-29'], [], 2), []);
});

test('masa kerja membatasi hari kerja', () => {
  const days = officeWorkDays(period, '2026-12-21', '2026-12-23', []);
  assert.deepEqual(days, ['2026-12-21', '2026-12-22', '2026-12-23']);
});

test('alpa dipotong 50 ribu per hari; hadir dan izin tidak; hari yang belum lewat tidak dihitung', () => {
  const r = calculateOfficePayroll({
    period,
    joinDate: '2020-01-01',
    endDate: null,
    religiousHolidays: ['2026-12-25'],
    presentDates: ['2026-11-26', '2026-11-27'],
    excusedDates: ['2026-11-28'],
    manual,
    absentFine: 50_000,
    today: '2026-12-01',
  });
  // Hari kerja sampai 2026-12-01: 26, 27, 28, 30 Nov, 1 Des = 5; hadir 2, izin 1 → alpa 2
  assert.equal(r.daysPresent, 2);
  assert.equal(r.absentDays, 2);
  assert.equal(r.officeAbsentDeduction, 100_000);
  assert.equal(r.workDays, 25);
  assert.equal(r.netSalary, 3_000_000 + 100_000 + 200_000 + 150_000 - 250_000 - 100_000);
  assert.equal(r.transportAllowance, 200_000);
});

test('gaji bersih tidak pernah minus', () => {
  const r = calculateOfficePayroll({
    period,
    joinDate: '2020-01-01',
    endDate: null,
    religiousHolidays: [],
    presentDates: [],
    excusedDates: [],
    manual: { ...manual, basicSalary: 100_000, tenureAllowance: 0, transportAllowance: 0, bonusIncentive: 0, kasbonDeduction: 0 },
    absentFine: 50_000,
    today: '2026-12-31',
  });
  assert.equal(r.absentDays, 26);
  assert.equal(r.netSalary, 0);
});

test('kantor sebelum tanggal mulai: hanya isian manual (HADIR hadir, ALPA alpa, kosong tidak dipotong)', () => {
  const r = calculateOfficePayroll({
    period,
    joinDate: '2020-01-01',
    endDate: null,
    religiousHolidays: [],
    presentDates: ['2026-11-26', '2026-12-01'],
    excusedDates: [],
    manual,
    absentFine: 50_000,
    today: '2026-12-01',
    autoStart: '2026-11-30',
    manualDays: [{ date: '2026-11-27', kind: 'HADIR' }, { date: '2026-11-28', kind: 'ALPA' }],
  });
  // 26 Nov: absen otomatis sebelum mulai diabaikan, tanpa isian -> tidak dihitung; 27 hadir; 28 alpa; 30 Nov alpa otomatis; 1 Des hadir
  assert.equal(r.daysPresent, 2);
  assert.equal(r.absentDays, 2);
});
