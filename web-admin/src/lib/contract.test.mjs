import test from 'node:test';
import assert from 'node:assert/strict';
import { contractBody, periodEnd } from './contract.ts';

const pay = {
  basicSalaryProbation: 1000000, basicSalaryRegular: 1200000, probationMonths: 3, mealAllowancePerDay: 20000, familyAllowance: 0,
  attendanceAllowancePerDay: 75000, offQuota: 2, overtimePerDay: 0, overtimeMaxPerPeriod: 0, tenureAllowanceMonth7: 100000,
};
const base = {
  permanent: true, position: 'Cook', outlet: 'Outlet Uji', outletAddress: 'Jl. Uji', start: '2027-01-04', end: '', reason: '',
  probationMonths: 3, salary: 0, office: false, paydayDay: 1, pay,
};

test('akhir masa percobaan', () => {
  assert.equal(periodEnd('2027-01-04', 3), '2027-04-03');
  assert.equal(periodEnd('2026-11-30', 3), '2027-02-27');
  assert.equal(periodEnd('2027-12-01', 1), '2027-12-31');
});

test('kontrak tetap: masa percobaan, gaji bertahap, tunjangan nol tidak ditulis', () => {
  const t = contractBody(base);
  assert.match(t, /masa percobaan 3 \(tiga\) bulan, sampai dengan 3 April 2027/);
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
