import test from 'node:test';
import assert from 'node:assert/strict';
import { articleSummaries, contractBody, monthsWorked, periodEnd } from './contract.ts';

const pay = {
  basicSalaryProbation: 1000000, basicSalaryRegular: 1200000, probationMonths: 3, mealAllowancePerDay: 20000, familyAllowance: 0,
  attendanceAllowancePerDay: 75000, offQuota: 2, overtimePerDay: 0, overtimeMaxPerPeriod: 0, cashOvertimePerHour: 0, cashOvertimeHours: 1, tenureAllowanceMonth7: 100000,
};
const base = {
  permanent: true, position: 'Cook', outlet: 'Outlet Uji', outletAddress: 'Jl. Uji', joinDate: '2027-01-04', start: '2027-01-04', end: '', reason: '',
  probationMonths: 3, salary: 0, office: false, paydayDay: 1, pay,
};

test('akhir masa percobaan', () => {
  assert.equal(periodEnd('2027-01-04', 3), '2027-04-03');
  assert.equal(periodEnd('2026-11-30', 3), '2027-02-27');
  assert.equal(periodEnd('2027-12-01', 1), '2027-12-31');
});

test('kontrak tetap: masa percobaan, gaji bertahap, tunjangan nol tidak ditulis', () => {
  const t = contractBody(base);
  assert.match(t, /masa percobaan 3 \(tiga\) bulan sejak tanggal masuk, sampai dengan 3 April 2027/);
  assert.match(t, /Rp 1\.000\.000 per bulan selama masa kerja kurang dari 3 \(tiga\) bulan, dan Rp 1\.200\.000/);
  assert.doesNotMatch(t, /tunjangan keluarga|lembur disepakati|Jangka Waktu/);
  assert.doesNotMatch(contractBody({ ...base, probationMonths: 0 }), /masa percobaan/);
});

test('kontrak waktu tertentu: tanpa masa percobaan, alasan dan tanggal akhir tertulis', () => {
  const t = contractBody({ ...base, permanent: false, end: '2028-01-03', reason: 'outlet baru', salary: 1500000 });
  assert.match(t, /sampai dengan 3 Januari 2028/);
  assert.match(t, /bersifat: outlet baru\./);
  assert.match(t, /tidak memakai masa percobaan/);
  assert.match(t, /Gaji pokok Rp 1\.500\.000 per bulan\./);
});

test('masa percobaan dan masa kerja dihitung dari tanggal masuk, bukan tanggal kontrak', () => {
  const t = contractBody({ ...base, joinDate: '2026-11-10' });
  assert.match(t, /sampai dengan 9 Februari 2027/);
  assert.match(t, /sejak tanggal masuk, 10 November 2026, yaitu 1 bulan saat perjanjian ini berlaku/);
  // Sudah 5 bulan: gaji percobaan tidak ditulis lagi
  const old = contractBody({ ...base, joinDate: '2026-08-01', probationMonths: 0 });
  assert.match(old, /Gaji pokok Rp 1\.200\.000 per bulan\./);
  assert.doesNotMatch(old, /1\.000\.000/);
  assert.deepEqual([monthsWorked('2026-11-10', '2026-12-09'), monthsWorked('2026-11-10', '2026-12-10'), monthsWorked('2026-11-30', '2027-02-28')], [0, 1, 3]);
});

test('ringkasan pasal: kosong untuk pasal yang diubah sendiri, tetap cocok walau nomornya bergeser', () => {
  const body = contractBody(base);
  assert.equal(articleSummaries(body, base).length, 12);
  assert.ok(articleSummaries(body, base).every(Boolean));
  assert.match(articleSummaries(body, base)[2], /Rp 1\.000\.000 per bulan .* tanggal 1\./);
  const edited = articleSummaries(body.replace('Satu pelanggaran hanya', 'Setiap pelanggaran'), base);
  assert.deepEqual(edited.map(Boolean), [true, true, true, true, true, true, true, true, true, false, true, true]);
  const moved = articleSummaries(`Pasal 1\nTambahan\n1. Baru.\n\n${body}`, base);
  assert.deepEqual([moved.length, moved[0], !!moved[1]], [13, '', true]);
});

test('mengundurkan diri: tanpa pembayaran, dan ringkasan kru menyebutkannya', () => {
  for (const c of [base, { ...base, permanent: false, end: '2028-01-03', reason: 'outlet baru' }]) {
    const t = contractBody(c);
    assert.match(t, /mengundurkan diri, PIHAK PERTAMA tidak melakukan pembayaran apa pun, termasuk upah periode gaji terakhir/);
    assert.doesNotMatch(t, /uang kompensasi|Pasal 90/);
    assert.match(articleSummaries(t, c)[10], /gaji periode terakhir TIDAK dibayar/);
  }
});
