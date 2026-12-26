// Aturan KPI admin kantor: kunjungan, batas laporan, kehadiran.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_OFFICE_WEIGHTS, OFFICE_KPI_KEYS, attendancePart, doneShare, outletDay, reportDeadline } = require('../dist/modules/office-kpi/office-kpi.rules');

const at = (d, hhmm) => new Date(`${d}T${hhmm}:00+07:00`);
const religious = new Set(['2027-01-05']); // Selasa
const day = (x) => outletDay({ date: '2027-01-07', today: '2027-01-20', religious, away: () => false, visits: [], minMinutes: 60, ...x });
const visit = (from, to, d = '2027-01-07') => ({ startAt: at(d, from), endAt: to && at(d, to) });

test('bobot bawaan berjumlah 100', () => assert.equal(OFFICE_KPI_KEYS.reduce((n, k) => n + DEFAULT_OFFICE_WEIGHTS[k], 0), 100));

test('kunjungan: genap 1 jam sah, dua kunjungan pendek tidak dijumlahkan, lupa pulang tidak sah', () => {
  assert.equal(day({ visits: [visit('10:00', '11:00')] }).visit.state, 'ok');
  assert.deepEqual(day({ visits: [visit('10:00', '10:40'), visit('14:00', '14:59')] }).visit, { state: 'short', minutes: 59 });
  assert.equal(day({ visits: [visit('10:00', null)] }).visit.state, 'none');
  assert.equal(day({}).visit.state, 'none');
  assert.equal(day({ today: '2027-01-07' }).visit.state, 'pending', 'hari ini masih bisa');
});

test('kunjungan tidak wajib di hari Minggu, tanggal merah keagamaan, dan saat cuti', () => {
  assert.equal(day({ date: '2027-01-10' }).visit.state, 'off');
  assert.equal(day({ date: '2027-01-05' }).visit.state, 'off');
  assert.equal(day({ away: (d) => d === '2027-01-07' }).visit.state, 'off');
});

test('batas laporan: hari kerja berikutnya, melewati Minggu dan tanggal merah', () => {
  assert.equal(reportDeadline('2027-01-07', religious), '2027-01-08');
  assert.equal(reportDeadline('2027-01-09', religious), '2027-01-11', 'Sabtu -> Senin');
  assert.equal(reportDeadline('2027-01-04', religious), '2027-01-06');
});

test('laporan: tepat waktu, terlambat, tidak ada, masih ditunggu, resto tutup, cuti di hari batas', () => {
  const mris = (closing, opname = null) => ({ mris: { closing, opname } });
  const iso = (d, t) => ({ at: at(d, t).toISOString() });
  assert.equal(day(mris(iso('2027-01-08', '23:59'))).report.state, 'ok');
  assert.equal(day(mris(iso('2027-01-09', '00:01'))).report.state, 'late');
  assert.equal(day(mris({ at: null })).report.state, 'ok', 'laporan lama tanpa jam');
  assert.equal(day(mris(null)).report.state, 'none');
  assert.equal(day({ ...mris(null), today: '2027-01-08' }).report.state, 'pending');
  assert.equal(day({}).report.state, 'off');
  assert.equal(day({ ...mris(null), away: (d) => d === '2027-01-08' }).report.state, 'off');
  assert.equal(day(mris(null, { at: null })).opname.state, 'ok');
  assert.equal(day(mris(iso('2027-01-08', '09:00'))).opname.state, 'none');
});

test('nilai: yang ditunggu dan tidak wajib tidak ikut; telat dihitung setengah', () => {
  const text = (n, m) => `${n}/${m}`;
  assert.deepEqual(doneShare(['ok', 'ok', 'none', 'late', 'pending', 'off'], text, '-'), { value: 50, detail: '2/4' });
  assert.deepEqual(doneShare(['pending', 'off'], text, 'kosong'), { value: null, detail: 'kosong' });
  assert.equal(attendancePart(['PRESENT', 'PRESENT', 'LATE', 'ABSENT']).value, 62.5);
  assert.equal(attendancePart([]).value, null);
});
