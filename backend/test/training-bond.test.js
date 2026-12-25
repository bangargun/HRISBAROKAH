const test = require('node:test');
const assert = require('node:assert/strict');
const { bondEnd, bondPenalty, bondState, dueBond } = require('../dist/modules/training/bond.util');

const bond = (over) => ({ id: 'a', status: 'SIGNED', date: '2027-01-10', endDate: '2029-01-09', penalty: 10_000_000, held: true, settledExitId: null, ...over });
const resign = (lastWorkingDate, over) => ({ id: 'x', type: 'RESIGN', lastWorkingDate, ...over });
const state = (b, exits = [], all = [b], today = '2027-06-01') => bondState(b, all, exits, today);

test('ikatan 2 tahun, ganti rugi Rp10 juta atau 3 kali biaya', () => {
  assert.equal(bondEnd('2027-01-10'), '2029-01-09');
  assert.equal(bondEnd('2028-02-29'), '2030-02-27');
  assert.deepEqual([2_500_000, 3_333_333, 4_000_000].map(bondPenalty), [10_000_000, 10_000_000, 12_000_000]);
});

test('hanya ditagih bila mundur di dalam masa ikatan', () => {
  const on = (day, b = bond()) => dueBond([b], day)?.id ?? null;
  assert.deepEqual(['2027-01-09', '2027-01-10', '2029-01-08', '2029-01-09'].map((d) => on(d)), [null, 'a', 'a', null]);
  assert.equal(on('2027-06-01', bond({ status: 'PENDING' })), null);
  assert.equal(on('2027-06-01', bond({ held: false })), null, 'tidak hadir');
});

test('beberapa ikatan: hanya yang terbesar', () => {
  const small = bond();
  const big = bond({ id: 'b', date: '2027-03-01', endDate: '2029-02-28', penalty: 12_000_000 });
  const all = [small, big];
  assert.deepEqual(all.map((b) => state(b, [resign('2027-05-01')], all)), ['CLOSED', 'DUE']);
  assert.deepEqual(all.map((b) => state(b, [resign('2027-02-01')], all)), ['DUE', 'ACTIVE'], 'training kedua belum terjadi');
});

test('keadaan ikatan', () => {
  assert.equal(state(bond()), 'ACTIVE');
  assert.equal(state(bond(), [], [bond()], '2029-01-10'), 'ENDED');
  assert.equal(state(bond({ held: false })), 'VOID');
  assert.equal(state(bond({ status: 'DECLINED', held: false })), 'DECLINED');
  assert.equal(state(bond(), [resign('2027-05-01', { type: 'TERMINATION' })]), 'CLOSED');
  assert.equal(state(bond(), [resign('2029-02-01')]), 'ENDED');
  assert.equal(state(bond({ settledExitId: 'x' }), [resign('2027-05-01')]), 'PAID');
  assert.equal(state(bond({ settledExitId: 'lama' }), [resign('2027-05-01')]), 'DUE', 'bayaran untuk proses keluar lain');
});
