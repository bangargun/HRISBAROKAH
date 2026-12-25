const test = require('node:test');
const assert = require('node:assert/strict');
const { targetTimes } = require('../dist/modules/daily-reports/daily-report.checklist');
const { guestWindow } = require('../dist/common/utils/work-hours.util');

const outlet = { weekdayOpen: '10:00', weekdayClose: '22:00', weekendOpen: null, weekendClose: '23:30', holidayOpen: '00:15', holidayClose: null };

test('batas foto laporan harian mengikuti jam buka-tutup outlet', () => {
  const biasa = targetTimes(guestWindow(outlet, 'WEEKDAY'));
  assert.equal(biasa.ayam_bebek_rebus, 'Sebelum 09:30 WIB');
  assert.equal(biasa.stelling_display, 'Sebelum 09:45 WIB');
  assert.equal(biasa.dining_area, 'Sebelum 09:50 WIB');
  assert.equal(biasa.closing_kasir_rekap, 'Selesai 22:30 WIB');
  assert.equal(biasa.closing_pintu_gembok, 'Selesai 22:45 WIB');
  assert.equal(biasa.toilet_bersih, 'Cek Berkala Tiap 2 Jam');
});

test('lewat tengah malam, dan jam kosong memakai jam hari biasa', () => {
  const pekan = targetTimes(guestWindow(outlet, 'WEEKEND'));
  assert.equal(pekan.ayam_bebek_rebus, 'Sebelum 09:30 WIB');
  assert.equal(pekan.closing_dapur_kompor, 'Selesai 00:00 WIB');
  const libur = targetTimes(guestWindow(outlet, 'HOLIDAY'));
  assert.equal(libur.ayam_bebek_rebus, 'Sebelum 23:45 WIB');
  assert.equal(libur.closing_dapur_kompor, 'Selesai 22:30 WIB');
});

test('jam outlet belum diisi: tampilkan aturan SOP, bukan jam karangan', () => {
  const t = targetTimes({ open: null, close: null });
  assert.equal(t.ayam_bebek_rebus, '30 menit sebelum buka');
  assert.equal(t.closing_pintu_gembok, '45 menit setelah tutup');
});
