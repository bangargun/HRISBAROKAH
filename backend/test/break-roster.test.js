// Uji pembagian giliran istirahat. Jalankan: npm test (build lalu node --test).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { slotsFor, assignSlots, leastLoaded, assertBreakWindow, assignWithCapacity, slotsOf } = require('../dist/modules/breaks/break-roster.util');

const hours = { weekdayWorkStart: '09:00', weekdayWorkEnd: '22:00', weekendWorkStart: '09:00', weekendWorkEnd: '22:00', holidayWorkStart: '09:00', holidayWorkEnd: '22:00' };

test('giliran sepanjang durasi yang muat di jendela', () => {
  assert.deepEqual(slotsFor('14:00', '17:00', 60), [
    { start: '14:00', end: '15:00' },
    { start: '15:00', end: '16:00' },
    { start: '16:00', end: '17:00' },
  ]);
  assert.equal(slotsFor('14:00', '16:30', 60).length, 2, 'sisa 30 menit tidak cukup satu giliran');
  assert.equal(slotsFor('14:00', '14:30', 60).length, 0);
});

test('rata (selisih paling banyak 1) dan jabatan sama di giliran berbeda', () => {
  const crew = ['Kasir', 'Kasir', 'Masak', 'Masak', 'Masak', 'Pelayan', 'Pelayan'];
  const out = assignSlots(crew, 3, '2026-12-01');
  const counts = [0, 0, 0];
  for (const a of out) counts[a.slot]++;
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, JSON.stringify(counts));
  for (const pos of ['Kasir', 'Masak', 'Pelayan']) {
    const slots = out.filter((a) => a.member === pos).map((a) => a.slot);
    assert.equal(new Set(slots).size, slots.length, `${pos} tidak boleh satu giliran`);
  }
});

test('bergeser satu giliran setiap hari', () => {
  const crew = ['A', 'B', 'C'];
  const d1 = assignSlots(crew, 3, '2026-12-01');
  const d2 = assignSlots(crew, 3, '2026-12-02');
  for (let i = 0; i < 3; i++) assert.equal(d2[i].slot, (d1[i].slot + 1) % 3);
});

test('kru tambahan masuk giliran tersepi (seri: paling awal)', () => {
  assert.equal(leastLoaded([2, 1, 1]), 1);
  assert.equal(leastLoaded([1, 1, 1]), 0);
});

test('validasi jendela istirahat', () => {
  assert.doesNotThrow(() => assertBreakWindow({ ...hours, breakLimitMins: 60, breakWindowStart: '14:00', breakWindowEnd: '17:00', breakRosterEnabled: true }));
  assert.doesNotThrow(() => assertBreakWindow({ ...hours, breakLimitMins: 60 }));
  assert.throws(() => assertBreakWindow({ ...hours, breakLimitMins: 60, breakWindowStart: '14:00' }), /keduanya/);
  assert.throws(() => assertBreakWindow({ ...hours, breakLimitMins: 60, breakRosterEnabled: true }), /jendela istirahat/);
  assert.throws(() => assertBreakWindow({ ...hours, breakLimitMins: 60, breakWindowStart: '14:00', breakWindowEnd: '14:30' }), /lebih pendek/);
  assert.throws(() => assertBreakWindow({ ...hours, breakLimitMins: 60, breakWindowStart: '07:00', breakWindowEnd: '10:00' }), /di luar jam kerja/);
  // Jam kerja lewat tengah malam: istirahat 23:00-00:00 tidak boleh (selesai sebelum mulai), 22:00-23:00 boleh
  const night = { ...hours, weekdayWorkStart: '16:00', weekdayWorkEnd: '02:00', weekendWorkStart: '16:00', weekendWorkEnd: '02:00', holidayWorkStart: '16:00', holidayWorkEnd: '02:00' };
  assert.doesNotThrow(() => assertBreakWindow({ ...night, breakLimitMins: 60, breakWindowStart: '22:00', breakWindowEnd: '23:00' }));
});

test('sesi manual: urut jam mulai, kapasitas dipenuhi, sisa ke sesi tersepi', () => {
  const o = {
    breakLimitMins: 60,
    breakWindowStart: '14:00',
    breakWindowEnd: '17:30',
    breakSessions: [
      { start: '15:00', end: '16:30', capacity: 1 },
      { start: '14:00', end: '15:00', capacity: 2 },
      { start: '16:30', end: '17:30', capacity: 1 },
    ],
  };
  const slots = slotsOf(o);
  assert.deepEqual(slots.map((s) => s.start), ['14:00', '15:00', '16:30']);
  const placed = assignWithCapacity(['a', 'b', 'c', 'd', 'e'], slots, '2000-01-01');
  const counts = [0, 1, 2].map((i) => placed.filter((p) => p.slot === i).length);
  // 4 tempat untuk 5 orang: semua sesi penuh, kelebihan 1 orang masuk sesi tersepi (bukan sesi 14:00 yang sudah 2)
  assert.equal(counts.reduce((a, b) => a + b), 5);
  assert.ok(counts[0] === 2 && counts[1] + counts[2] === 3 && Math.max(counts[1], counts[2]) === 2);
  assert.throws(() => assertBreakWindow({ ...o, breakSessions: [{ start: '15:00', end: '14:00', capacity: 1 }] }), /Sesi 1/);
  // Tanpa sesi manual: tetap dari jendela + durasi
  assert.deepEqual(slotsOf({ ...o, breakSessions: null }).map((s) => s.start), ['14:00', '15:00', '16:00']);
});
