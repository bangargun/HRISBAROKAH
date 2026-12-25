// Uji aturan gaji (docs/payroll-rules.md). Jalankan: npm test (build lalu node --test).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { calculatePayroll, classifyDays, withManualDays, payrollPeriod, payrollMonthOf, completedMonths, tenureAllowance, breakLateCharges, employeePeriod, addDays } = require('../dist/modules/payroll/payroll.calculator');

const rules = {
  basicSalaryProbation: 1_000_000,
  basicSalaryRegular: 1_200_000,
  probationMonths: 3,
  mealAllowancePerDay: 20_000,
  latePenaltyPerMinute: 1_000,
  tenureAllowanceMonth7: 100_000,
  tenureAllowanceMonth13: 200_000,
  tenureAllowanceMonth19: 250_000,
  tenureAllowanceStep: 50_000,
  kasbonMaxPercent: 50,
  kpiIncentiveGradeA: 100_000,
  headIncentiveGradeA: 150_000,
  familyAllowance: 200_000,
  // Aturan off dimatikan di uji lama (jatah besar, denda 0); diuji tersendiri di bawah
  offQuota: 31,
  attendanceAllowancePerDay: 0,
  weekendOffFine: 0,
  holidayOffFine: 0,
  excessOffFineStaff: 0,
  excessOffFineLeader: 0,
  // Lembur otomatis dimatikan di uji lama; diuji tersendiri
  overtimePerDay: 0,
  overtimeMaxPerPeriod: 0,
  cashOvertimePerHour: 0,
  cashOvertimeHours: 1,
  fineShortNotice: 50_000,
  fineSickNoLetter: 50_000,
  fineHalfDay: 100_000,
  fineQuarterDay: 200_000,
  breakLatePenaltyPerMinute: 1_000,
  breakLateDailyTolerance: 5,
  breakLateMonthlyTolerance: 15,
};
const sop = { ...rules, offQuota: 2, attendanceAllowancePerDay: 75_000, weekendOffFine: 200_000, holidayOffFine: 250_000, excessOffFineStaff: 15_000, excessOffFineLeader: 25_000 };

const nov = { start: '2026-11-01', end: '2026-11-30' };
const base = { joinDate: '2025-01-10', period: nov, today: '2026-12-05', attendance: [], scheduledDates: [], approvedLeaves: [], kasbons: [] };
const days = (from, n) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 10, from + i)).toISOString().slice(0, 10));

test('periode mengikuti tanggal tutup buku', () => {
  assert.deepEqual(payrollPeriod(2026, 11, 31), { start: '2026-11-01', end: '2026-11-30' });
  assert.deepEqual(payrollMonthOf('2026-12-08', 8), { year: 2026, month: 12 });
  assert.deepEqual(payrollMonthOf('2026-12-09', 8), { year: 2027, month: 1 });
  assert.deepEqual(payrollMonthOf('2026-11-30', 31), { year: 2026, month: 11 });
  assert.deepEqual(payrollPeriod(2026, 11, 25), { start: '2026-10-26', end: '2026-11-25' });
  assert.deepEqual(payrollPeriod(2027, 2, 31), { start: '2027-02-01', end: '2027-02-28' });
  assert.deepEqual(payrollPeriod(2027, 3, 30), { start: '2027-03-01', end: '2027-03-30' }); // Feb hanya 28 hari
  assert.deepEqual(payrollPeriod(2027, 1, 25), { start: '2026-12-26', end: '2027-01-25' });
});

test('masa kerja dihitung dalam bulan penuh', () => {
  assert.equal(completedMonths('2026-08-15', '2026-11-14'), 2);
  assert.equal(completedMonths('2026-08-15', '2026-11-15'), 3);
  assert.equal(completedMonths('2026-12-01', '2026-11-30'), 0);
});

test('tunjangan masa kerja per bulan kerja ke-n', () => {
  const t = (months) => tenureAllowance(rules, months);
  assert.equal(t(5), 0); // bulan ke-6
  assert.equal(t(6), 100_000); // bulan ke-7
  assert.equal(t(11), 100_000); // bulan ke-12
  assert.equal(t(12), 200_000); // bulan ke-13
  assert.equal(t(18), 250_000); // bulan ke-19
  assert.equal(t(23), 250_000); // bulan ke-24
  assert.equal(t(24), 300_000); // bulan ke-25
  assert.equal(t(30), 350_000); // bulan ke-31
});

test('gaji pokok: masa percobaan vs reguler', () => {
  const probation = calculatePayroll(rules, { ...base, joinDate: '2026-09-15', period: { start: '2026-11-01', end: '2026-11-30' } });
  // masuk 15 Sep: per 30 Nov baru 2 bulan penuh -> masa percobaan, tidak prorata (masuk sebelum periode)
  assert.equal(probation.tenureMonths, 2);
  assert.equal(probation.basicSalary, 1_000_000);
  const regular = calculatePayroll(rules, base);
  assert.equal(regular.basicSalary, 1_200_000);
});

test('karyawan baru di tengah periode mendapat gaji pokok prorata', () => {
  const r = calculatePayroll(rules, { ...base, joinDate: '2026-11-16' });
  assert.equal(r.daysEmployed, 15);
  assert.equal(r.basicSalary, 500_000); // 1.000.000 / 30 x 15
});

test('telat masuk: tidak dapat uang makan hari itu, tanpa denda tambahan', () => {
  const attendance = days(2, 20).map((d, i) => ({ date: d, lateMinutes: i < 3 ? 10 : 0 }));
  const r = calculatePayroll(rules, { ...base, attendance });
  assert.equal(r.daysPresent, 20);
  assert.equal(r.mealAllowance, 340_000); // 20 hadir, 3 telat: 17 × 20.000
  assert.equal(r.breakdown.mealDays, 17);
  // Supervisor/Asisten tetap dapat uang makan walau telat
  assert.equal(calculatePayroll(rules, { ...base, attendance, exemptLatePenalty: true }).mealAllowance, 400_000);
  assert.equal(r.lateMinutes, 30);
  assert.equal(r.latePenalty, 0); // tidak dua kali: uang makan sudah hilang
});

test('izin dan mangkir memotong gaji; cuti dan sakit tidak', () => {
  const scheduled = days(2, 10); // 2-11 Nov dijadwalkan
  const attendance = days(2, 5).map((d) => ({ date: d, lateMinutes: 0 })); // hadir 2-6
  const approvedLeaves = [
    { type: 'IZIN', start: '2026-11-07', end: '2026-11-08' }, // 2 hari izin (tanpa gaji)
    { type: 'SAKIT', start: '2026-11-09', end: '2026-11-09' }, // sakit, dibayar
    { type: 'CUTI_TAHUNAN', start: '2026-11-10', end: '2026-11-10' }, // cuti, dibayar
  ];
  // 11 Nov dijadwalkan, tidak hadir, tidak ada pengajuan -> mangkir
  const r = calculatePayroll(rules, { ...base, scheduledDates: scheduled, attendance, approvedLeaves });
  assert.equal(r.unpaidLeaveDays, 2);
  assert.equal(r.absentDays, 1);
  assert.equal(r.unpaidDeduction, 120_000); // 1.200.000 / 30 x 3
});

test('hari ini dan hari mendatang belum dihitung mangkir', () => {
  const r = calculatePayroll(rules, { ...base, today: '2026-11-20', scheduledDates: ['2026-11-19', '2026-11-20', '2026-11-25'] });
  assert.equal(r.absentDays, 1); // hanya 19 Nov
});

test('izin di hari yang tetap dihadiri tidak memotong gaji', () => {
  const r = calculatePayroll(rules, {
    ...base,
    attendance: [{ date: '2026-11-05', lateMinutes: 0 }],
    approvedLeaves: [{ type: 'IZIN', start: '2026-11-05', end: '2026-11-06' }],
  });
  assert.equal(r.unpaidLeaveDays, 1);
});

test('hari sebelum tanggal masuk tidak dihitung mangkir maupun izin', () => {
  const r = calculatePayroll(rules, { ...base, joinDate: '2026-11-16', scheduledDates: ['2026-11-10', '2026-11-17'], today: '2026-12-01' });
  assert.equal(r.absentDays, 1);
});

test('cicilan kasbon dibatasi 50% gaji pokok dan sisa pinjaman', () => {
  const kasbons = [
    { id: 'a', monthlyDeduction: 500_000, remainingAmount: 300_000 },
    { id: 'b', monthlyDeduction: 500_000, remainingAmount: 1_000_000 },
  ];
  const r = calculatePayroll(rules, { ...base, attendance: days(2, 20).map((d) => ({ date: d, lateMinutes: 0 })), kasbons });
  // batas 600.000: kasbon a 300.000 (sisa), kasbon b 300.000
  assert.deepEqual(r.kasbonAllocations, [{ kasbonId: 'a', amount: 300_000, remainingAfter: 0 }, { kasbonId: 'b', amount: 300_000, remainingAfter: 700_000 }]);
  assert.equal(r.kasbonDeduction, 600_000);
});

test('gaji bersih tidak pernah minus; kasbon yang tak terpotong tetap jadi sisa', () => {
  const scheduled = days(1, 30);
  // masuk 1 Jun 2026: bulan kerja ke-6, tunjangan masa kerja Rp 0
  const r = calculatePayroll(rules, {
    ...base,
    joinDate: '2026-06-01',
    scheduledDates: scheduled,
    kasbons: [{ id: 'a', monthlyDeduction: 400_000, remainingAmount: 400_000 }],
  });
  // mangkir 30 hari: potongan = gaji pokok penuh, tidak ada sisa untuk kasbon
  assert.equal(r.unpaidDeduction, 1_200_000);
  assert.equal(r.kasbonDeduction, 0);
  assert.equal(r.netSalary, 0);
});

test('tunjangan masa kerja tetap dibayar walau tidak hadir (sesuai SOP saat ini)', () => {
  const r = calculatePayroll(rules, {
    ...base,
    scheduledDates: days(1, 30),
    kasbons: [{ id: 'a', monthlyDeduction: 400_000, remainingAmount: 400_000 }],
  });
  assert.equal(r.tenureAllowance, 250_000);
  assert.equal(r.kasbonDeduction, 250_000); // hanya sebesar sisa gaji
  assert.equal(r.netSalary, 0);
});

test('contoh lengkap sesuai dokumen', () => {
  const r = calculatePayroll(rules, {
    ...base,
    joinDate: '2025-03-01', // per 30 Nov 2026: 20 bulan penuh -> bulan ke-21 -> tunjangan 250.000
    attendance: days(2, 22).map((d, i) => ({ date: d, lateMinutes: i === 0 ? 15 : 0 })),
    kasbons: [{ id: 'k', monthlyDeduction: 250_000, remainingAmount: 750_000 }],
  });
  assert.equal(r.basicSalary, 1_200_000);
  assert.equal(r.mealAllowance, 420_000); // hari telat tanpa uang makan
  assert.equal(r.tenureAllowance, 250_000);
  assert.equal(r.latePenalty, 0);
  assert.equal(r.kasbonDeduction, 250_000);
  assert.equal(r.netSalary, 1_200_000 + 420_000 + 250_000 - 250_000);
});

test('karyawan keluar di tengah periode: gaji pokok dan tunjangan prorata sampai hari terakhir', () => {
  // Masuk 2025-01-10 → November 2026 bulan kerja ke-23 (tunjangan 250.000)
  const r = calculatePayroll(rules, { ...base, endDate: '2026-11-15' });
  assert.equal(r.daysEmployed, 15);
  assert.equal(r.basicSalary, 600_000); // 1.200.000 / 30 x 15
  assert.equal(r.tenureAllowance, 125_000); // 250.000 / 30 x 15
});

test('hari setelah hari terakhir kerja tidak dihitung mangkir maupun hadir', () => {
  const r = calculatePayroll(rules, {
    ...base,
    endDate: '2026-11-15',
    scheduledDates: ['2026-11-14', '2026-11-20'],
    attendance: [{ date: '2026-11-20', lateMinutes: 30 }],
  });
  assert.equal(r.absentDays, 1);
  assert.equal(r.daysPresent, 0);
  assert.equal(r.lateMinutes, 0);
});

test('hari terakhir kerja sebelum periode dimulai: tidak ada gaji', () => {
  const r = calculatePayroll(rules, { ...base, endDate: '2026-10-31' });
  assert.equal(r.daysEmployed, 0);
  assert.equal(r.basicSalary, 0);
  assert.equal(r.tenureAllowance, 0);
  assert.equal(r.netSalary, 0);
});

// ---------------------------------------------------------------- KPI
const present = (dates, late = []) => dates.map((date) => ({ date, lateMinutes: late.includes(date) ? 10 : 0, late: late.includes(date) }));

test('KPI disiplin masuk = hari tepat waktu / (hari masuk + mangkir) x 100', () => {
  const att = present(days(2, 8), [days(2, 8)[0], days(2, 8)[1]]); // 8 hadir, 2 terlambat
  const r = calculatePayroll(rules, { ...base, attendance: att, scheduledDates: days(2, 10) }); // 2 mangkir
  assert.equal(r.absentDays, 2);
  assert.equal(r.kpi.disciplineIn, 60); // 6 tepat waktu / 10
});

test('KPI disiplin istirahat = hari istirahat sesuai batas / hari istirahat x 100', () => {
  const breakDays = [...days(2, 3).map((date) => ({ date, overLimit: false })), { date: days(5, 1)[0], overLimit: true }];
  const r = calculatePayroll(rules, { ...base, attendance: present(days(2, 4)), breakDays });
  assert.equal(r.kpi.disciplineBreak, 75);
});

test('KPI sikap dari rata-rata survei 360 (1-5) x 20; kasbon 100 bila bebas kasbon', () => {
  const r = calculatePayroll(rules, { ...base, attendance: present(days(2, 4)), surveyAverage: 4.5 });
  assert.equal(r.kpi.attitude, 90);
  assert.equal(r.kpi.kasbon, 100);
  const withLoan = calculatePayroll(rules, { ...base, kasbons: [{ id: 'k', monthlyDeduction: 0, remainingAmount: 100 }] });
  assert.equal(withLoan.kpi.kasbon, 0);
});

test('KPI skor berbobot 30/25/35/10 dan nilai A memberi insentif yang masuk gaji', () => {
  const r = calculatePayroll(rules, {
    ...base,
    attendance: present(days(2, 10)),
    scheduledDates: days(2, 10),
    breakDays: days(2, 10).map((date) => ({ date, overLimit: false })),
    surveyAverage: 4.5,
  });
  // 100*0.30 + 100*0.25 + 90*0.35 + 100*0.10 = 96.5
  assert.equal(r.kpi.score, 96.5);
  assert.equal(r.kpi.grade, 'A');
  assert.equal(r.kpiIncentive, 100_000);
  assert.equal(r.netSalary, 1_200_000 + 200_000 + 250_000 + 100_000); // gaji + uang makan 10 hari + tunjangan + insentif
});

test('Kepala Cabang: tanpa insentif KPI kru, dapat insentif dari scorecard final nilai A', () => {
  const work = { ...base, attendance: present(days(2, 10)), scheduledDates: days(2, 10), surveyAverage: 5, isHead: true, headMonth: 'Desember 2026' };
  const waiting = calculatePayroll(rules, work);
  assert.deepEqual([waiting.kpi.grade, waiting.kpiIncentive, waiting.headIncentive], ['A', 0, 0]);
  assert.match(waiting.breakdown.headNote, /Desember 2026 belum final/);
  const a = calculatePayroll(rules, { ...work, headScore: { label: 'Desember 2026', score: 91.2, grade: 'A' } });
  assert.equal(a.headIncentive, 150_000);
  assert.equal(a.netSalary, waiting.netSalary + 150_000);
  // Nilai B, atau data di bawah 70% (tanpa nilai huruf): tidak dapat
  for (const grade of ['B', null]) assert.equal(calculatePayroll(rules, { ...work, headScore: { label: 'x', score: 95, grade } }).headIncentive, 0);
  // Kru biasa tidak punya catatan kepala
  assert.equal(calculatePayroll(rules, { ...work, isHead: false }).breakdown.headNote, undefined);
});

test('KPI tanpa survei atau tanpa hari masuk: bobot dibagi ulang, tapi tidak dapat insentif', () => {
  const r = calculatePayroll(rules, { ...base, attendance: present(days(2, 10)), scheduledDates: days(2, 10) });
  assert.equal(r.kpi.attitude, null);
  assert.equal(r.kpi.disciplineBreak, null);
  assert.equal(r.kpi.score, 100); // (100*0.30 + 100*0.10) / 0.40
  assert.equal(r.kpi.complete, false);
  assert.equal(r.kpi.grade, null);
  assert.equal(r.kpiIncentive, 0);
});

test('KPI nilai B ke bawah tidak dapat insentif', () => {
  const att = present(days(2, 10), days(2, 4)); // 4 dari 10 terlambat
  const r = calculatePayroll(rules, { ...base, attendance: att, scheduledDates: days(2, 10), surveyAverage: 4 });
  // 60*0.30 + 80*0.35 + 100*0.10 = 56 / 0.75 = 74.7
  assert.equal(r.kpi.score, 74.7);
  assert.equal(r.kpi.grade, 'C');
  assert.equal(r.kpiIncentive, 0);
});

test('tunjangan keluarga: berstatus Menikah, mulai gajian kedua', () => {
  const married = { ...base, maritalStatus: 'Menikah' };
  // Masuk di tengah periode: gajian pertama, belum dapat
  assert.equal(calculatePayroll(rules, { ...married, joinDate: '2026-11-16' }).familyAllowance, 0);
  // Masuk tepat di awal periode: tetap gajian pertama
  assert.equal(calculatePayroll(rules, { ...married, joinDate: '2026-11-01' }).familyAllowance, 0);
  // Gajian kedua: masuk 16 Okt, periode November
  const second = calculatePayroll(rules, { ...married, joinDate: '2026-10-16' });
  assert.equal(second.familyAllowance, 200_000);
  const single = calculatePayroll(rules, { ...base, joinDate: '2026-10-16', maritalStatus: 'Belum menikah' });
  assert.equal(second.netSalary - single.netSalary, 200_000);
  for (const status of ['Belum menikah', 'Cerai hidup', 'Cerai mati', null]) {
    assert.equal(calculatePayroll(rules, { ...base, maritalStatus: status }).familyAllowance, 0, String(status));
  }
  // Keluar di tengah periode: prorata sampai hari terakhir kerja (15 dari 30 hari)
  assert.equal(calculatePayroll(rules, { ...married, endDate: '2026-11-15' }).familyAllowance, 100_000);
  // Nominal mengikuti pengaturan
  assert.equal(calculatePayroll({ ...rules, familyAllowance: 250_000 }, married).familyAllowance, 250_000);
  // Sebab nol ditulis di slip
  const why = (p, r = rules) => calculatePayroll(r, { ...married, ...p }).breakdown.familyZeroNote;
  assert.equal(why({}), null);
  assert.match(why({ maritalStatus: null }), /belum diisi/);
  assert.match(why({ maritalStatus: 'Belum menikah' }), /tercatat: Belum menikah/);
  assert.match(why({ joinDate: '2026-11-16' }), /gajian kedua/);
  assert.match(why({}, { ...rules, familyAllowance: 0 }), /Rp 0/);
});

// November 2026: 1 Nov Minggu. Jadwal = semua hari kecuali tanggal off yang diberikan.
const roster = (offs) => days(1, 30).filter((d) => !offs.includes(d));
const allPresent = (offs, extra = []) => roster(offs).filter((d) => !extra.includes(d)).map((d) => ({ date: d, lateMinutes: 0 }));

test('tunjangan kehadiran: Rp 75.000 per jatah off yang tidak diambil, masuk gaji', () => {
  const none = calculatePayroll(sop, { ...base, scheduledDates: roster([]), attendance: allPresent([]) });
  assert.deepEqual([none.attendanceAllowance, none.breakdown.unusedOff, none.offFine], [150_000, 2, 0]);
  const one = calculatePayroll(sop, { ...base, scheduledDates: roster(['2026-11-10']), attendance: allPresent(['2026-11-10']) });
  assert.deepEqual([one.attendanceAllowance, one.breakdown.offTaken], [75_000, 1]);
  assert.equal(one.netSalary - calculatePayroll({ ...sop, attendanceAllowancePerDay: 0 }, { ...base, scheduledDates: roster(['2026-11-10']), attendance: allPresent(['2026-11-10']) }).netSalary, 75_000);
  // Sakit juga memakai jatah
  const sick = calculatePayroll(sop, {
    ...base, scheduledDates: roster([]), attendance: allPresent([], ['2026-11-11']),
    approvedLeaves: [{ type: 'SAKIT', start: '2026-11-11', end: '2026-11-11' }],
  });
  assert.equal(sick.attendanceAllowance, 75_000);
  // Karyawan baru di tengah periode tidak dapat
  assert.equal(calculatePayroll(sop, { ...base, joinDate: '2026-11-05', scheduledDates: roster([]), attendance: allPresent([]) }).attendanceAllowance, 0);
  // Tanpa jadwal: aturan off dilewati
  const noRoster = calculatePayroll(sop, base);
  assert.deepEqual([noRoster.attendanceAllowance, noRoster.offFine, noRoster.breakdown.hasRoster], [0, 0, false]);
});

test('denda off di akhir pekan dan libur nasional', () => {
  // 7 Nov Sabtu (weekend), 17 Nov Selasa dijadikan libur nasional
  const r = calculatePayroll(sop, { ...base, holidays: ['2026-11-17'], scheduledDates: roster(['2026-11-07', '2026-11-17']), attendance: allPresent(['2026-11-07', '2026-11-17']) });
  assert.deepEqual([r.breakdown.weekendOffDays, r.breakdown.holidayOffDays, r.offFine, r.attendanceAllowance], [1, 1, 450_000, 0]);
  assert.deepEqual(r.breakdown.days.map((d) => [d.date, d.kind, d.dayType]), [['2026-11-07', 'OFF', 'WEEKEND'], ['2026-11-17', 'OFF', 'HOLIDAY']]);
});

test('off melebihi jatah: potong gaji harian dan denda staf / leader', () => {
  const offs = ['2026-11-03', '2026-11-04', '2026-11-05', '2026-11-10'];
  const input = { ...base, scheduledDates: roster(offs), attendance: allPresent(offs) };
  const staff = calculatePayroll(sop, input);
  assert.deepEqual([staff.offExcessDays, staff.unpaidDeduction, staff.offFine], [2, 80_000, 30_000]);
  assert.equal(calculatePayroll(sop, { ...input, isLeader: true }).offFine, 50_000);
});

test('sakit sesuai SOP-HR-006: rawat inap 3 hari dibayar, rawat jalan tidak dibayar, data lama dibayar', () => {
  const sickRun = (sickType, n) => calculatePayroll(sop, {
    ...base, scheduledDates: roster([]), attendance: allPresent([], days(11, n)),
    approvedLeaves: [{ type: 'SAKIT', start: '2026-11-11', end: days(11, n)[n - 1], sickType }],
  });
  assert.equal(sickRun('RAWAT_INAP', 5).unpaidDeduction, 80_000); // hari ke-4 dan ke-5
  assert.equal(sickRun('RAWAT_JALAN', 2).unpaidDeduction, 80_000);
  assert.equal(sickRun('TANPA_SURAT', 1).unpaidDeduction, 40_000);
  assert.equal(sickRun(null, 5).unpaidDeduction, 0);
  assert.deepEqual(sickRun('RAWAT_INAP', 5).breakdown.days.map((d) => d.unpaid), [false, false, false, true, true]);
});

test('rincian terlambat: tanggal, jam masuk dan menit', () => {
  const r = calculatePayroll(rules, { ...base, attendance: [{ date: '2026-11-03', lateMinutes: 12, clockIn: '09:12' }, { date: '2026-11-02', lateMinutes: 0 }] });
  assert.deepEqual(r.breakdown.late, [{ date: '2026-11-03', clockIn: '09:12', minutes: 12 }]);
});

test('terlambat istirahat: lebih 5 menit/hari dipotong, toleransi dijumlah sampai 15 menit/periode', () => {
  const c = breakLateCharges(
    [
      { date: '2026-11-02', minutes: 8 },
      { date: '2026-11-03', minutes: 4 },
      { date: '2026-11-04', minutes: 5 },
      { date: '2026-11-05', minutes: 3 },
      { date: '2026-11-06', minutes: 0 },
    ],
    rules,
  );
  assert.deepEqual(c.map((x) => [x.tolerated, x.charged]), [[5, 3], [4, 0], [5, 0], [1, 2]]);
  const r = calculatePayroll(rules, { ...base, breakLate: [{ date: '2026-11-02', minutes: 8 }, { date: '2026-11-03', minutes: 4 }, { date: '2026-11-04', minutes: 5 }, { date: '2026-11-05', minutes: 3 }] });
  assert.deepEqual([r.breakLateMinutes, r.breakLateCharged, r.breakLatePenalty], [20, 5, 5_000]);
  assert.equal(calculatePayroll(rules, base).netSalary - r.netSalary, 5_000);
});

test('Supervisor / Asisten Supervisor telat tetap dapat uang makan, menit tetap dicatat', () => {
  const input = { ...base, attendance: [{ date: '2026-11-03', lateMinutes: 30 }, { date: '2026-11-04', lateMinutes: 0 }] };
  const crew = calculatePayroll(rules, input);
  const spv = calculatePayroll(rules, { ...input, exemptLatePenalty: true });
  assert.deepEqual([crew.latePenalty, crew.mealAllowance], [0, 20_000]);
  assert.deepEqual([spv.latePenalty, spv.lateMinutes, spv.mealAllowance], [0, 30, 40_000]);
});

test('off yang disetujui: hari off, bukan mangkir, walau masih dijadwalkan', () => {
  const r = calculatePayroll(sop, {
    ...base,
    scheduledDates: roster([]),
    attendance: allPresent([], ['2026-11-10']),
    approvedLeaves: [{ type: 'OFF', start: '2026-11-10', end: '2026-11-10' }],
  });
  assert.deepEqual([r.absentDays, r.breakdown.offTaken, r.attendanceAllowance], [0, 1, 75_000]);
});

test('hari tanpa jadwal cabang sama sekali bukan off (jadwal belum disusun)', () => {
  // Jadwal cabang baru dibuat mulai 16 Nov; 1-15 Nov tidak dihitung off
  const sched = days(16, 15);
  const r = calculatePayroll(sop, { ...base, scheduledDates: sched, rosterDates: sched, attendance: sched.map((d) => ({ date: d, lateMinutes: 0 })) });
  assert.deepEqual([r.breakdown.offTaken, r.offFine, r.offExcessDays], [0, 0, 0]);
});

test('jendela pengajuan kasbon: 10 hari setelah gajian s.d. 7 hari sebelum gajian berikutnya', () => {
  const { kasbonWindow, addMonths } = require('../dist/modules/payroll/payroll.calculator');
  assert.deepEqual(kasbonWindow('2026-12-13', 1, 10, 7), { open: '2026-12-11', close: '2026-12-25' });
  assert.deepEqual(kasbonWindow('2026-12-05', 1, 10, 7), { open: '2026-12-11', close: '2026-12-25' }, 'belum dibuka: jendela bulan ini');
  assert.deepEqual(kasbonWindow('2026-12-28', 1, 10, 7), { open: '2027-01-11', close: '2027-01-25' }, 'sudah ditutup: jendela berikutnya');
  assert.deepEqual(kasbonWindow('2027-02-10', 31, 10, 7), { open: '2027-02-10', close: '2027-02-21' }, 'gajian akhir bulan');
  assert.deepEqual(kasbonWindow('2026-12-02', 4, 10, 7), { open: '2026-12-14', close: '2026-12-28' }, 'gajian tgl 4: jendela Nov sudah tutup 27 Nov');
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
});

test('classifyDays: status per hari sama dengan hitungan gaji', () => {
  const input = {
    ...base,
    today: '2026-11-10',
    // 1-6 dijadwalkan, 7 tidak (jadwal cabang sudah disusun), 8-12 dijadwalkan
    scheduledDates: [...days(1, 6), ...days(8, 5)],
    rosterDates: days(1, 12),
    attendance: [
      { date: '2026-11-01', lateMinutes: 0 },
      { date: '2026-11-02', lateMinutes: 4 },
      { date: '2026-11-05', lateMinutes: 0 },
    ],
    approvedLeaves: [
      { type: 'SAKIT', start: '2026-11-03', end: '2026-11-03' },
      { type: 'OFF', start: '2026-11-06', end: '2026-11-06' },
    ],
  };
  const k = classifyDays(days(1, 13), input);
  assert.deepEqual(days(1, 13).map((d) => k[d]), [
    'HADIR', 'TELAT', 'SAKIT', 'MANGKIR', 'HADIR', 'OFF', 'OFF', 'MANGKIR', 'MANGKIR', 'BELUM', 'BELUM', 'BELUM', null,
  ]);
  const r = calculatePayroll(sop, { ...input, period: { start: '2026-11-01', end: '2026-11-12' } });
  assert.equal(r.absentDays, Object.values(k).filter((x) => x === 'MANGKIR').length);
  assert.equal(r.breakdown.days.filter((d) => d.kind === 'OFF').length, Object.values(k).filter((x) => x === 'OFF').length);
});

test('sebelum tanggal mulai: hanya isian manual; sel kosong tidak dihitung alpa maupun off', () => {
  const input = {
    attendance: [{ date: '2026-12-01', lateMinutes: 30 }, { date: '2026-12-05', lateMinutes: 0 }],
    scheduledDates: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-05'],
    rosterDates: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'],
    breakLate: [{ date: '2026-12-01', minutes: 9 }, { date: '2026-12-05', minutes: 3 }],
  };
  const manual = [
    { date: '2026-12-01', kind: 'HADIR', lateMinutes: 0 },
    { date: '2026-12-02', kind: 'TELAT', lateMinutes: 12 },
    { date: '2026-12-03', kind: 'ALPA', lateMinutes: 0 },
    { date: '2026-12-04', kind: 'OFF', lateMinutes: 0 },
    { date: '2026-12-06', kind: 'ALPA', lateMinutes: 0 }, // sesudah tanggal mulai: diabaikan
  ];
  const out = withManualDays(input, '2026-12-05', manual);
  assert.deepEqual(out.breakLate, [{ date: '2026-12-05', minutes: 3 }]);
  const k = classifyDays(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'], { today: '2026-12-07', approvedLeaves: [], ...out });
  assert.deepEqual(k, { '2026-12-01': 'HADIR', '2026-12-02': 'TELAT', '2026-12-03': 'MANGKIR', '2026-12-04': 'OFF', '2026-12-05': 'HADIR', '2026-12-06': null });
  // Tanpa isian manual untuk 1-4 Des: tidak ada alpa/off/telat dari data otomatis lama
  const empty = withManualDays(input, '2026-12-05', []);
  const k2 = classifyDays(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'], { today: '2026-12-07', approvedLeaves: [], ...empty });
  assert.deepEqual(Object.values(k2), [null, null, null, null]);
  // Tanggal mulai kosong: isian manual diabaikan
  assert.equal(withManualDays(input, null, manual), input);
  // Isian beralasan menggantikan absen otomatis, sebelum maupun sesudah tanggal mulai
  const fix = [{ date: '2026-12-05', kind: 'ALPA', lateMinutes: 0, override: true }];
  for (const start of ['2026-12-02', null]) {
    const o = withManualDays(input, start, fix);
    assert.deepEqual(o.attendance.map((a) => a.date), start ? [] : ['2026-12-01']);
    assert.ok(!o.breakLate.some((b) => b.date === '2026-12-05'));
    assert.equal(classifyDays(['2026-12-05'], { today: '2026-12-07', approvedLeaves: [], ...o })['2026-12-05'], 'MANGKIR');
  }
});

test('isian manual: jam istirahat ikut dihitung telat istirahat', () => {
  const input = { attendance: [], scheduledDates: [], rosterDates: [], breakLate: [{ date: '2026-12-06', minutes: 4 }], breakDays: [] };
  const manual = [
    { date: '2026-12-01', kind: 'HADIR', lateMinutes: 0, breakLateMinutes: 10 },
    { date: '2026-12-02', kind: 'TELAT', lateMinutes: 5, breakLateMinutes: 0 },
    { date: '2026-12-03', kind: 'HADIR', lateMinutes: 0, breakLateMinutes: null }, // tanpa jam istirahat
    { date: '2026-12-04', kind: 'OFF', lateMinutes: 0, breakLateMinutes: 30 }, // bukan hari kerja: diabaikan
  ];
  const out = withManualDays(input, '2026-12-05', manual);
  assert.deepEqual(out.breakLate, [{ date: '2026-12-06', minutes: 4 }, { date: '2026-12-01', minutes: 10 }, { date: '2026-12-02', minutes: 0 }]);
  assert.deepEqual(out.breakDays, [{ date: '2026-12-01', overLimit: true }, { date: '2026-12-02', overLimit: false }]);
});

test('periode berjalan: gaji harian × hari berjalan; selesai digenapkan', () => {
  const run = calculatePayroll(rules, { ...base, today: '2026-11-10' });
  assert.equal(run.breakdown.basicDays, 10);
  assert.equal(run.basicSalary, 400_000); // 1.200.000 ÷ 30 × 10
  assert.equal(run.breakdown.dailyRate, 40_000);
  const done = calculatePayroll(rules, { ...base, today: '2026-12-05' });
  assert.equal(done.breakdown.basicDays, null);
  assert.equal(done.basicSalary, 1_200_000);
  // Februari 28 hari tetap gaji pokok penuh
  const feb = calculatePayroll(rules, { ...base, period: { start: '2026-02-01', end: '2026-02-28' }, today: '2026-03-01' });
  assert.equal(feb.basicSalary, 1_200_000);
  // Mangkir di tengah periode berjalan tetap dipotong
  const absent = calculatePayroll(rules, { ...base, today: '2026-11-10', scheduledDates: ['2026-11-03'] });
  assert.equal(absent.unpaidDeduction, 40_000);
});

test('lembur otomatis per hari masuk dengan batas per periode; 0 = tanpa lembur', () => {
  const ot = { ...rules, overtimePerDay: 7_000, overtimeMaxPerPeriod: 200_000 };
  const attendance = (n) => days(1, n).map((d) => ({ date: d, lateMinutes: 0 }));
  assert.equal(calculatePayroll(ot, { ...base, attendance: attendance(10) }).overtimePay, 70_000);
  assert.equal(calculatePayroll(ot, { ...base, attendance: attendance(29) }).overtimePay, 200_000);
  const none = calculatePayroll({ ...ot, overtimePerDay: 0 }, { ...base, attendance: attendance(10) });
  assert.equal(none.overtimePay, 0);
  const r = calculatePayroll(ot, { ...base, attendance: attendance(10) });
  assert.equal(r.netSalary, calculatePayroll(rules, { ...base, attendance: attendance(10) }).netSalary + 70_000);
});

test('rincian kasbon menyimpan tanggal dan jumlah pinjaman', () => {
  const r = calculatePayroll(rules, { ...base, kasbons: [{ id: 'k', monthlyDeduction: 100_000, remainingAmount: 300_000, amount: 300_000, disbursedAt: '2026-10-20' }] });
  assert.deepEqual(r.kasbonAllocations, [{ kasbonId: 'k', amount: 100_000, remainingAfter: 200_000, loanAmount: 300_000, disbursedAt: '2026-10-20' }]);
});

test('gaji pertama genap 1 bulan sejak masuk, gaji kedua sampai tutup buku, lalu ikut outlet', () => {
  // Contoh pemilik: masuk 5 Mei, gajian 5 Juni; outlet tutup buku tanggal 25
  assert.deepEqual(employeePeriod('2027-05-05', 2027, 5, 25), { start: '2027-05-05', end: '2027-06-04', stage: 'FIRST' });
  assert.deepEqual(employeePeriod('2027-05-05', 2027, 6, 25), { start: '2027-06-05', end: '2027-06-25', stage: 'SECOND' });
  assert.deepEqual(employeePeriod('2027-05-05', 2027, 7, 25), { start: '2027-06-26', end: '2027-07-25' });
  // Contoh SOP-HR-004: masuk 10 Mei, tutup buku tanggal 5
  assert.deepEqual(employeePeriod('2027-05-10', 2027, 6, 5), { start: '2027-05-10', end: '2027-06-09', stage: 'FIRST' });
  assert.deepEqual(employeePeriod('2027-05-10', 2027, 7, 5), { start: '2027-06-10', end: '2027-07-05', stage: 'SECOND' });
  // Karyawan yang masuk sebelum aturan ini tidak berubah
  assert.deepEqual(employeePeriod('2026-12-24', 2027, 1, 8), payrollPeriod(2027, 1, 8));
});

test('gaji karyawan baru menyambung tanpa hari terlewat atau dobel, untuk semua tanggal masuk dan tutup buku', () => {
  for (let cutoff = 1; cutoff <= 31; cutoff++) {
    for (let join = '2026-12-25'; join < '2028-03-02'; join = addDays(join, 1)) {
      let { year, month } = payrollMonthOf(join, cutoff);
      let next = join;
      for (let i = 0; i < 4; i++) {
        const p = employeePeriod(join, year, month, cutoff);
        assert.ok(p.start === next && p.end >= p.start, `masuk ${join}, tutup buku ${cutoff}, bulan ${year}-${month}: ${JSON.stringify(p)}`);
        next = addDays(p.end, 1);
        [year, month] = month === 12 ? [year + 1, 1] : [year, month + 1];
      }
    }
  }
});

test('gaji pertama penuh, gaji kedua sebanding hari', () => {
  const run = (month, today) => {
    const { stage, ...period } = employeePeriod('2027-05-05', 2027, month, 25);
    return calculatePayroll(rules, { ...base, joinDate: '2027-05-05', maritalStatus: 'Menikah', period, stage, today });
  };
  const first = run(5, '2027-06-05');
  assert.deepEqual([first.basicSalary, first.familyAllowance, first.breakdown.stage], [1_000_000, 0, 'FIRST']);
  // 5 sampai 25 Juni = 21 hari
  const second = run(6, '2027-06-26');
  assert.deepEqual([second.basicSalary, second.familyAllowance, second.breakdown.stage], [700_000, 140_000, 'SECOND']);
  assert.deepEqual([run(7, '2027-07-26').basicSalary, run(7, '2027-07-26').breakdown.stage], [1_000_000, undefined]);
});

test('lembur akhir pekan dan libur nasional: tunai, di luar gaji bersih', () => {
  const surabaya = { ...rules, cashOvertimePerHour: 5_000, cashOvertimeHours: 1 };
  // 6 Nov 2026 Jumat, 7 Sabtu, 8 Minggu; 10 Selasa libur nasional
  const input = { ...base, holidays: ['2026-11-10'], attendance: days(6, 5).map((date) => ({ date, lateMinutes: 0 })) };
  const r = calculatePayroll(surabaya, input);
  assert.deepEqual([r.cashOvertime, r.breakdown.cashOvertimeDays, r.overtimePay], [15_000, 3, 0]);
  assert.equal(r.netSalary, calculatePayroll(rules, input).netSalary, 'gaji bersih tidak berubah');
});
