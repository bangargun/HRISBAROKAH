const test = require('node:test');
const assert = require('node:assert/strict');
const { indicatorScore, sheetScore, kpiGrade, weightsComplete } = require('../dist/modules/kpi/kpi.score');

test('makin tinggi makin baik: capaian ÷ target, maksimal 100', () => {
  assert.equal(indicatorScore('HIGHER', 250_000_000, 232_500_000), 93);
  assert.equal(indicatorScore('HIGHER', 95, 120), 100);
  assert.equal(indicatorScore('HIGHER', 95, 0), 0);
});

test('makin rendah makin baik: target ÷ capaian', () => {
  assert.equal(indicatorScore('LOWER', 33, 35.1), 94);
  assert.equal(indicatorScore('LOWER', 15, 14.2), 100);
});

test('target 0 (selisih stok): toleransi menurunkan nilai lurus sampai 0', () => {
  assert.equal(indicatorScore('LOWER', 0, 0, 2_500_000), 100);
  assert.equal(indicatorScore('LOWER', 0, 1_000_000, 2_500_000), 60);
  assert.equal(indicatorScore('LOWER', 0, 3_000_000, 2_500_000), 0);
  assert.equal(indicatorScore('LOWER', 0, 1, null), 0);
});

test('belum diisi = null dan tidak ikut dihitung; bobotnya dibagi ulang', () => {
  assert.equal(indicatorScore('HIGHER', 95, null), null);
  const r = sheetScore([{ weight: 60, score: 90 }, { weight: 30, score: 80 }, { weight: 10, score: null }]);
  assert.deepEqual(r, { score: 86.7, grade: 'B', filledWeight: 90 });
  assert.deepEqual(sheetScore([{ weight: 100, score: null }]), { score: null, grade: null, filledWeight: 0 });
});

test('huruf A >= 90, B >= 80, C >= 70, D di bawahnya; bobot harus 100', () => {
  assert.deepEqual([90, 89.9, 80, 70, 69.9].map(kpiGrade), ['A', 'B', 'B', 'C', 'D']);
  assert.equal(weightsComplete([33.3, 33.3, 33.4]), true);
  assert.equal(weightsComplete([50, 45]), false);
});

test('target omzet bulan berjalan sebanding hari yang sudah selesai', () => {
  const { targetSoFar } = require('../dist/modules/kpi/kpi.score');
  assert.equal(targetSoFar(310_000_000, 23, 31), 230_000_000);
  assert.equal(targetSoFar(300_000_000, 31, 30), 300_000_000);
});
