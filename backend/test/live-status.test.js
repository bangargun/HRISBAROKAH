const test = require('node:test');
const assert = require('node:assert/strict');
const { liveArea, liveStatus } = require('../dist/modules/attendance/live-status.util');

const t = (hhmm) => new Date(`2026-12-25T${hhmm}:00+07:00`);
const at = (now, over = {}) => liveStatus({ now: t(now), attendance: null, leaveType: null, scheduled: true, workStart: t('09:00'), ...over });
const shift = (clockOut, breaks = []) => ({ clockIn: t('09:00'), clockOut: clockOut && t(clockOut), breaks: breaks.map(([a, b]) => ({ start: t(a), end: b && t(b) })) });

test('belum datang menjadi tidak hadir tepat saat jam masuk', () => {
  assert.equal(at('08:59'), 'NOT_YET');
  assert.equal(at('09:00'), 'ABSENT');
  assert.equal(at('12:00', { scheduled: false }), 'OFF');
  assert.equal(at('12:00', { leaveType: 'SAKIT' }), 'LEAVE');
  assert.equal(at('12:00', { leaveType: 'OFF' }), 'OFF');
});

test('absen menang atas cuti; istirahat dan pulang mengikuti jam sekarang', () => {
  assert.equal(at('12:00', { attendance: shift(null), leaveType: 'IZIN' }), 'WORKING');
  assert.equal(at('12:00', { attendance: shift(null, [['11:50', null]]) }), 'BREAK');
  assert.equal(at('13:00', { attendance: shift(null, [['11:50', '12:50']]) }), 'WORKING');
  assert.equal(at('12:00', { attendance: shift('17:00', [['12:30', '13:30']]) }), 'WORKING');
  assert.equal(at('13:00', { attendance: shift('17:00', [['12:30', '13:30']]) }), 'BREAK');
  assert.equal(at('17:00', { attendance: shift('17:00') }), 'DONE');
});

test('bagian restoran dari jabatan', () => {
  assert.equal(liveArea('Kasir / Head Cashier', 'Service (FOH)'), 'CASHIER');
  assert.equal(liveArea('Cook Station 1', 'Kitchen (BOH)'), 'KITCHEN');
  assert.equal(liveArea('Helper', 'Dapur'), 'KITCHEN');
  assert.equal(liveArea('Kepala Cabang Resto', 'Kitchen (BOH)'), 'SERVICE');
  assert.equal(liveArea('Senior Waiter', 'Service (FOH)'), 'SERVICE');
});
