const test = require('node:test');
const assert = require('node:assert/strict');
const { standardPeriods, customPeriod, total, weekday } = require('../dist/modules/outlet-sales/sales-periods');
const { matchShops } = require('../dist/modules/outlet-sales/outlet-sales.service');

const short = (p) => [p.from, p.to, p.prev.from, p.prev.to, p.partial];
const byKey = (today) => Object.fromEntries(standardPeriods(today).map((p) => [p.key, short(p)]));

test('periode tetap: hari sama pekan lalu, Senin s.d. hari ini, tanggal sama bulan lalu', () => {
  assert.deepEqual(byKey('2026-12-24'), {
    today: ['2026-12-24', '2026-12-24', '2026-12-17', '2026-12-17', true],
    yesterday: ['2026-12-23', '2026-12-23', '2026-12-16', '2026-12-16', false],
    week: ['2026-12-21', '2026-12-24', '2026-12-14', '2026-12-17', true],
    month: ['2026-12-01', '2026-12-24', '2026-11-01', '2026-11-24', true],
    lastMonth: ['2026-11-01', '2026-11-30', '2026-10-01', '2026-10-31', false],
  });
});

test('Minggu masih pekan yang sama; tanggal 31 dibanding bulan lalu penuh; Januari ke tahun lalu', () => {
  assert.equal(weekday('2026-12-27'), 6);
  assert.equal(byKey('2026-12-27').week[0], '2026-12-21');
  assert.deepEqual(byKey('2026-12-31').month, ['2026-12-01', '2026-12-31', '2026-11-01', '2026-11-30', false]);
  assert.deepEqual(byKey('2027-01-05').lastMonth, ['2026-12-01', '2026-12-31', '2026-11-01', '2026-11-30', false]);
});

test('rentang bebas digeser kelipatan 7 hari dan berhenti di hari ini', () => {
  assert.deepEqual(short(customPeriod({ from: '2026-12-10', to: '2026-12-19' }, '2026-12-24')), ['2026-12-10', '2026-12-19', '2026-11-26', '2026-12-05', false]);
  assert.deepEqual(short(customPeriod({ from: '2026-12-20', to: '2026-12-31' }, '2026-12-24')), ['2026-12-20', '2026-12-24', '2026-12-13', '2026-12-17', true]);
});

test('hari terakhir pembanding hanya sampai jam yang sama', () => {
  const days = [{ date: '2026-12-16', total: 100, untilNow: 40 }, { date: '2026-12-17', total: 100, untilNow: 30 }, { date: '2026-12-18', total: 9, untilNow: 9 }];
  assert.equal(total(days, { from: '2026-12-16', to: '2026-12-17' }, true), 130);
  assert.equal(total(days, { from: '2026-12-16', to: '2026-12-17' }), 200);
});

test('nama outlet MRIS dipasangkan ke cabang HRIS; yang meragukan tidak ditebak', () => {
  const outlets = [['1', 'Ayam Bakar Surabaya Tebing Tinggi'], ['2', 'Pecel Lele Surabaya Rantau Prapat'], ['3', 'Pecel Lele Pak Haji Kisaran'], ['4', 'Sate Kisaran'], ['5', 'Sate Tebing']].map(([id, name]) => ({ id, name }));
  const got = matchShops(['AYAM BAKAR SURABAYA', 'PECEL LELE PAK HAJI  KISARAN', 'PECEL LELE SURABAYA', 'SATE'], outlets);
  assert.deepEqual(got.map((s) => s.outletId), ['1', '3', '2', null]);
  assert.equal(got[3].name, 'SATE');
});
