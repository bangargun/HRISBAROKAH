import test from 'node:test';
import assert from 'node:assert/strict';
import { W, guestsOf, hallLayout, tableWidth } from './live-floor.ts';

const tables = (n, seats = 4) => Array.from({ length: n }, (_, i) => ({ id: `${i}`, label: `${i + 1}`, seats }));

test('meja tidak bertumpuk, tidak keluar gambar, dan tidak menutup lorong', () => {
  for (const list of [tables(1), tables(8), tables(30), tables(41), tables(60), tables(20, 8), [...tables(20), { id: 'vip', label: 'VIP', seats: 12 }]]) {
    const { cx, spots } = hallLayout(list);
    assert.equal(spots.length, list.length);
    for (const s of spots) {
      const half = tableWidth(s.seats) / 2;
      assert.ok(s.x - half > 0 && s.x + half < W && s.y < 790, `${list.length} meja: di luar gambar`);
      assert.ok(Math.abs(s.x - cx) >= half + 30, `${list.length} meja: menutup lorong`);
      for (const o of spots) assert.ok(o === s || o.y !== s.y || Math.abs(o.x - s.x) >= half + tableWidth(o.seats) / 2, 'bertumpuk');
    }
  }
});

test('perkiraan tamu tidak melebihi kursi dan paling sedikit satu', () => {
  assert.deepEqual([guestsOf(0, 4), guestsOf(5, 4), guestsOf(40, 4)], [1, 2, 4]);
});
