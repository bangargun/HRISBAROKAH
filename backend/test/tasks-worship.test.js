// Aturan tugas berfoto, Al-Qur'an, shalat, dan KPI kru baru.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { taskState, dueAtFor, nextInRotation, tallyTasks } = require('../dist/modules/tasks/task.rules');
const { duePrayers, prayerWindows, targetJuzFor, shareOf } = require('../dist/modules/worship/worship.rules');
const { PAGES, AYAH_COUNTS, juzOfPage, juzPages, pageParts } = require('../dist/modules/worship/mushaf');
const { crewScore, surveyPart, quizPart, DEFAULT_CREW_WEIGHTS } = require('../dist/modules/crew-kpi/crew-kpi.rules');
const { calculatePayroll } = require('../dist/modules/payroll/payroll.calculator');

const at = (hhmm, d = '2027-01-15') => new Date(`${d}T${hhmm}:00+07:00`);
const task = (x) => ({ dueAt: at('11:00'), submittedAt: null, score: null, retakeDueAt: null, retakeDoneAt: null, cancelledAt: null, graceMins: 0, ...x });

test('status tugas: terbuka, terlambat dalam kelonggaran, tidak dilaporkan, foto ulang', () => {
  assert.equal(taskState(task(), at('10:59')), 'OPEN');
  assert.equal(taskState(task(), at('11:01')), 'MISSED');
  assert.equal(taskState(task({ graceMins: 180 }), at('13:59')), 'OPEN');
  const sent = task({ submittedAt: at('10:00'), retakeDueAt: at('12:00') });
  assert.equal(taskState(sent, at('11:30')), 'RETAKE');
  assert.equal(taskState(sent, at('12:01')), 'WAITING', 'tidak difoto ulang: foto pertama yang dinilai');
  assert.equal(taskState({ ...sent, retakeDoneAt: at('11:40') }, at('11:50')), 'WAITING');
  assert.equal(taskState(task({ submittedAt: at('10:00'), score: 4 }), at('12:00')), 'RATED');
});

test('batas waktu: jam buka, 90 menit setelah tutup, lewat tengah malam, jam kosong', () => {
  const h = { open: '10:00', close: '23:00' };
  assert.equal(+dueAtFor('OPEN', null, h, '2027-01-15'), +at('10:00'));
  assert.equal(+dueAtFor('CLOSE', null, h, '2027-01-15'), +at('00:30', '2027-01-16'));
  assert.equal(+dueAtFor('CLOSE', null, { ...h, close: '01:00' }, '2027-01-15'), +at('02:30', '2027-01-16'));
  assert.equal(+dueAtFor('TIME', '00:30', h, '2027-01-15'), +at('00:30', '2027-01-16'));
  assert.equal(dueAtFor('OPEN', null, { open: null, close: null }, '2027-01-15'), null);
});

test('bergantian melewati yang tidak masuk', () => {
  const ids = ['a', 'b', 'c'];
  assert.equal(nextInRotation(ids, null, () => true), 'a');
  assert.equal(nextInRotation(ids, 'c', () => true), 'a');
  assert.equal(nextInRotation(ids, 'a', (x) => x !== 'b'), 'c');
  assert.equal(nextInRotation(ids, 'a', () => false), null);
});

test('nilai tugas: tidak dilaporkan = 0, belum dinilai dan yang tidak hadir tidak dihitung', () => {
  const r = tallyTasks([
    { state: 'RATED', score: 5, present: true }, { state: 'RATED', score: 4, present: true },
    { state: 'MISSED', score: null, present: true }, { state: 'MISSED', score: null, present: false },
    { state: 'WAITING', score: null, present: true }, { state: 'OPEN', score: null, present: true },
  ]);
  assert.deepEqual(r, { rated: 2, missed: 1, waiting: 1, counted: 3, average: 4.5, value: 60 });
  assert.equal(tallyTasks([]).value, null);
});

test('mushaf: 604 halaman memuat setiap ayat tepat sekali; juz berurutan', () => {
  let n = 0;
  const seen = new Set();
  for (let p = 1; p <= PAGES; p++) for (const x of pageParts(p)) for (let a = x.from; a <= x.to; a++) { seen.add(`${x.surah}:${a}`); n++; }
  assert.equal(PAGES, 604);
  assert.equal(n, 6236);
  assert.equal(seen.size, 6236);
  assert.equal(AYAH_COUNTS.length, 114);
  assert.deepEqual([juzOfPage(1), juzOfPage(21), juzOfPage(22), juzOfPage(604)], [1, 1, 2, 30]);
  assert.deepEqual(juzPages(30), { first: 582, last: 604 });
  assert.deepEqual(pageParts(604).map((x) => x.surah), [112, 113, 114]);
});

const windows = prayerWindows({ date: '2027-01-15', times: Object.entries({ subuh: '04:50', terbit: '06:10', dzuhur: '12:20', ashar: '15:40', maghrib: '18:30', isya: '19:45' }).map(([key, t]) => ({ key, at: at(t).toISOString() })) });
test('shalat di jam kerja: tidak termasuk saat istirahat, sebelum masuk, atau menjelang pulang', () => {
  const work = { in: at('10:00'), out: at('22:00'), breaks: [{ start: at('15:00'), end: at('16:00') }] };
  assert.deepEqual(duePrayers(windows, work, at('23:59')), ['dzuhur', 'maghrib', 'isya']);
  assert.deepEqual(duePrayers(windows, { ...work, breaks: [] }, at('16:00')), ['dzuhur'], 'waktu yang belum habis belum dihitung');
  assert.deepEqual(duePrayers(windows, { ...work, in: at('13:00'), out: at('18:35') }, at('23:59')), []);
});

test('target juz sebanding hari yang dihitung; tercapai lebih tetap 100', () => {
  assert.equal(targetJuzFor(30, 30, 30), 30);
  assert.equal(targetJuzFor(30, 23, 30), 23);
  assert.equal(targetJuzFor(5, 27, 30), 4);
  assert.equal(shareOf(12, 30), 40);
  assert.equal(shareOf(31, 30), 100);
  assert.equal(shareOf(0, 0), null);
});

test('survei: rekan 75% kepala 25%, ekstrem dibuang mulai 5 rekan, minimal 3 rekan', () => {
  assert.equal(surveyPart([5, 5], [5]).value, null);
  assert.equal(surveyPart([4, 4, 4], [2]).value, 70);
  assert.equal(surveyPart([1, 4, 4, 4, 5], []).value, 80);
});

test('kuis: tidak ikut = 0; tanpa kuis tidak dihitung', () => {
  assert.equal(quizPart([70, 80, 70, null]).value, 55);
  assert.match(quizPart([70, 80, 70, null]).detail, /1 tidak ikut \(0\)/);
  assert.equal(quizPart([]).value, null);
});

const part = (value) => ({ value, detail: '' });
test('KPI kru: bobot yang kosong dibagi ulang, nilai huruf butuh 70% bobot', () => {
  assert.equal(Object.values(DEFAULT_CREW_WEIGHTS).reduce((a, b) => a + b, 0), 100);
  const all = { tasks: part(92), survey: part(90), disciplineIn: part(96), disciplineBreak: part(100), quiz: part(85), quran: part(100), prayer: part(94), training: part(100) };
  assert.equal(crewScore(all, DEFAULT_CREW_WEIGHTS).score, 93.2);
  const noWorship = crewScore({ ...all, quran: part(null), prayer: part(null) }, DEFAULT_CREW_WEIGHTS);
  assert.deepEqual([noWorship.filled, noWorship.complete], [90, true]);
  assert.equal(crewScore({ ...all, tasks: part(null), training: part(null) }, DEFAULT_CREW_WEIGHTS).complete, false);
});

test('masa percobaan: nilai baru tampil, insentif masih rumus lama; sesudahnya ikut rumus baru', () => {
  const rules = new Proxy({ basicSalaryRegular: 1_200_000, basicSalaryProbation: 1_000_000, kpiIncentiveGradeA: 100_000, offQuota: 31 }, { get: (t, k) => t[k] ?? 0 });
  const dates = Array.from({ length: 10 }, (_, i) => `2026-11-${String(i + 2).padStart(2, '0')}`);
  const input = {
    joinDate: '2025-01-10', period: { start: '2026-11-01', end: '2026-11-30' }, today: '2026-12-05', scheduledDates: dates, approvedLeaves: [], kasbons: [], surveyAverage: 5,
    attendance: dates.map((date) => ({ date, lateMinutes: 0, late: false })), breakDays: dates.map((date) => ({ date, overLimit: false })),
  };
  const parts = { tasks: part(50), survey: part(60), quiz: part(0), quran: part(null), prayer: part(null), training: part(null) };
  const run = (pays) => calculatePayroll(rules, { ...input, crewKpi: { parts, weights: DEFAULT_CREW_WEIGHTS, pays } });
  assert.equal(calculatePayroll(rules, input).kpi.crew, null);
  const trial = run(false);
  assert.deepEqual([trial.kpi.grade, trial.kpiIncentive, trial.kpi.crew.grade], ['A', 100_000, 'D']);
  const live = run(true);
  assert.deepEqual([live.kpi.grade, live.kpiIncentive, live.kpi.score], ['D', 0, live.kpi.crew.score]);
});
