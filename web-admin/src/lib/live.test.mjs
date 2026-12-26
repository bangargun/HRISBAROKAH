import test from 'node:test';
import assert from 'node:assert/strict';
import { assignSlots, breakMinutes, duration, officeDesks, recentEvents, shortNames } from './live.ts';

const p = (employeeId, status = 'WORKING', area = 'KITCHEN') => ({ employeeId, status, area });

test('kru yang tetap di zonanya tidak bergeser; tempat kosong diisi kru baru', () => {
  const one = assignSlots({}, [p('a'), p('b'), p('c')]);
  assert.deepEqual([one.a.slot, one.b.slot, one.c.slot], [0, 1, 2]);
  const two = assignSlots(one, [p('a', 'BREAK'), p('b'), p('c'), p('d')]);
  assert.deepEqual(two, { a: { zone: 'BREAK', slot: 0 }, b: one.b, c: one.c, d: { zone: 'KITCHEN', slot: 0 } });
  // Dua orang tersisa: yang di tempat ketiga maju supaya barisnya rapat
  assert.deepEqual(assignSlots(one, [p('b'), p('c')]), { b: { zone: 'KITCHEN', slot: 1 }, c: { zone: 'KITCHEN', slot: 0 } });
});

test('nama pendek tetap bisa dibedakan', () => {
  const names = ['Ratika Dewi', 'Ahmad Sardi', 'Ahmad Fauzi', 'Muhammad Rizki', 'M. Iqbal', 'Budi'].map((fullName, i) => ({ employeeId: String(i), fullName }));
  assert.deepEqual(Object.values(shortNames(names)), ['Ratika', 'A. Sardi', 'A. Fauzi', 'M. Rizki', 'M. Iqbal', 'Budi']);
});

test('lama istirahat dan urutan kejadian', () => {
  const crew = { ...p('a', 'BREAK'), fullName: 'Budi', clockIn: '2026-12-25T02:00:00Z', clockOut: null, lateMinutes: 65, breaks: [{ start: '2026-12-25T05:00:00Z', end: '2026-12-25T05:20:00Z' }, { start: '2026-12-25T07:00:00Z', end: null }] };
  assert.equal(breakMinutes(crew, Date.parse('2026-12-25T07:15:30Z')), 35);
  assert.deepEqual(recentEvents({ crew: [crew] }).map((e) => e.text), ['mulai istirahat', 'selesai istirahat', 'mulai istirahat', 'absen masuk, telat 1 j 5 mnt']);
  assert.equal(duration(120), '2 j');
});

test('meja kantor: satu per staf, tidak bertumpuk, dan tetap di dalam ruangan', () => {
  for (const staff of [1, 7, 18, 24]) {
    const desks = officeDesks(staff, 885);
    assert.equal(new Set(desks.map(String)).size, staff);
    assert.ok(desks.every(([x, y]) => x > 80 && x < 1520 && y > 400 && y < 790), JSON.stringify(desks));
  }
});
