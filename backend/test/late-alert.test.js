const test = require('node:test');
const assert = require('node:assert/strict');
const { lateItems, levelOf } = require('../dist/modules/attendance/late-alert.util');

const t = (hhmm, day = 25) => new Date(`2026-12-${day}T${hhmm}:00+07:00`);
const crew = (over) => ({ employeeId: 'a', fullName: 'Contoh', position: 'Pelayan', status: 'ABSENT', breaks: [], ...over });
const outlet = (people, over = {}) => ({ id: 'o', name: 'Outlet', breakLimitMins: 60, workStart: '09:00', startAt: t('09:00'), endAt: t('22:00'), crew: people, ...over });
const at = (now, o, min) => lateItems([o], now, '2026-12-25', min).map((i) => [i.kind, i.minutes]);

test('tingkat atasan naik di menit 5, 15 dan 30', () => {
  assert.deepEqual([4, 5, 14, 15, 29, 30, 500].map(levelOf), [0, 1, 1, 2, 2, 3, 3]);
});

test('belum absen masuk mulai menit ke-5 sampai jam kerja selesai', () => {
  const o = outlet([crew(), crew({ employeeId: 'b', status: 'OFF' }), crew({ employeeId: 'c', status: 'LEAVE' }), crew({ employeeId: 'd', status: 'WORKING' })]);
  assert.deepEqual(at(t('09:04'), o), []);
  assert.deepEqual(at(t('09:05'), o), [['CLOCK_IN', 5]]);
  assert.deepEqual(at(t('09:14'), o, 15), []);
  assert.deepEqual(at(t('22:00'), o), []);
});

test('istirahat dihitung dari yang sedang berjalan saja', () => {
  const o = outlet([crew({ status: 'BREAK', breaks: [{ start: t('11:00'), end: t('12:00') }, { start: t('14:00'), end: null }] })]);
  assert.deepEqual(at(t('15:04'), o), []);
  assert.deepEqual(at(t('15:05'), o), [['BREAK', 5]]);
  assert.deepEqual(at(t('22:30'), o), []);
});

test('istirahat shift kemarin yang lewat tengah malam berhenti saat shift itu selesai', () => {
  const o = outlet([crew({ status: 'BREAK', breaks: [{ start: t('23:30', 24), end: null }] })], { startAt: t('10:00'), endAt: t('02:00', 26) });
  assert.deepEqual(at(t('00:40'), o), [['BREAK', 10]]);
  assert.deepEqual(at(t('02:00'), o), []);
});
