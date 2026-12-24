// Uji tugas berfoto, Al-Qur'an, shalat, dan pengaturan KPI kru. Jalankan seperti e2e-kiosk.mjs.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import bcrypt from 'bcrypt';
import { createOutlet, freshIp, http, pairDevice, sql } from './e2e-kiosk.mjs';

const API = process.env.E2E_API;
const PHOTO = readFileSync(new URL('../test/fixtures/face-a.jpg', import.meta.url)).toString('base64');
const positionId = sql(`select id from "Position" limit 1`);
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

// equran.id palsu
const quran = createServer((req, res) => {
  const head = (n) => ({ nomor: n, nama: `سورة ${n}`, namaLatin: `Surah ${n}`, jumlahAyat: n === 1 ? 7 : 3, tempatTurun: 'Mekah', arti: `Arti ${n}` });
  const m = req.url.match(/^\/surat\/(\d+)$/);
  const data = m
    ? { ...head(Number(m[1])), ayat: Array.from({ length: head(Number(m[1])).jumlahAyat }, (_, i) => ({ nomorAyat: i + 1, teksArab: 'ٱلْحَمْدُ', teksLatin: 'x', teksIndonesia: `Ayat ${i + 1}` })) }
    : Array.from({ length: 114 }, (_, i) => head(i + 1));
  res.end(JSON.stringify({ data }));
});
await new Promise((r) => quran.listen(3198, '127.0.0.1', r));

let seq = 0;
async function person(admin, outletId, role = 'EMPLOYEE', religion = 'Islam', gender = 'Laki-laki') {
  const tag = `${Date.now().toString(36)}w${seq++}`;
  const username = `tw.${tag}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username, password: 'tw-pass-1234', role, nik: `W${tag}`, fullName: `${role} ${tag}`, phone: '0800', outletId, positionId, joinDate: '2026-01-01' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  sql(`update "EmployeeProfile" set religion=${religion ? `'${religion}'` : 'null'}, gender='${gender}' where id='${r.body.id}'`);
  const login = await http('POST', '/auth/login', { body: { username, password: 'tw-pass-1234' } });
  return { id: r.body.id, token: login.body.accessToken };
}
const present = (c, outletId) =>
  sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime") select gen_random_uuid(),'${c.id}','${outletId}','${today}',(now() at time zone 'utc')-interval '30 minutes' where not exists(select 1 from "Attendance" where "employeeId"='${c.id}' and date='${today}')`);

const checks = [];
const types = async (token, audience = 'CREW') => (await http('GET', `/tasks/types?audience=${audience}`, { token })).body;
// 23:59 hari ini; kru yang ditambah lewat tengah malam tidak terpengaruh
const planBody = (outletId, typeId, employeeIds, extra = {}) => ({ audience: 'CREW', outletId, typeId, employeeIds, due: 'TIME', dueTime: '23:59', startDate: today, once: true, ...extra });
const give = async (token, body) => {
  const r = await http('POST', '/tasks/plans', { token, body });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const mine = async (c) => (await http('GET', '/my-tasks', { token: c.token })).body;

checks.push(['tugas: diberi, difoto, dinilai 1-5; kiriman kedua ditolak; milik orang lain tidak terlihat', async ({ admin, outlet }) => {
  const head = await person(admin, outlet.id, 'STORE_MANAGER');
  const [a, b] = [await person(admin, outlet.id), await person(admin, outlet.id)];
  const [toilet] = await types(head.token);
  assert.equal(toilet.name, 'Kebersihan toilet');
  assert.equal((await give(head.token, planBody(outlet.id, toilet.id, [a.id]))).createdToday, 1);
  const t = (await mine(a)).tasks[0];
  assert.deepEqual([t.state, t.title, t.type.score5.length > 0], ['OPEN', 'Kebersihan toilet', true]);
  assert.equal((await mine(b)).tasks.length, 0);
  assert.equal((await http('POST', `/my-tasks/${t.id}/submit`, { token: b.token, body: { photoBase64: PHOTO } })).status, 404);
  assert.equal((await http('POST', `/tasks/${t.id}/rate`, { token: head.token, body: { score: 4 } })).status, 400, 'belum dilaporkan');
  const sent = await Promise.all([1, 2].map(() => http('POST', `/my-tasks/${t.id}/submit`, { token: a.token, body: { photoBase64: PHOTO, latitude: -6.3, longitude: 106.8 } })));
  assert.equal(sent.filter((r) => r.status === 200).length, 1, 'hanya satu kiriman diterima');
  const board = (await http('GET', `/tasks/board?audience=CREW&outletId=${outlet.id}`, { token: head.token })).body;
  const w = board.waiting.find((x) => x.id === t.id);
  assert.equal(w.outsideOutlet, true, 'foto 11 km dari cabang ditandai');
  const photoAt = (url) => fetch(API.replace('/api/v1', '') + url).then((r) => r.status);
  assert.equal(await photoAt(w.photoUrl), 200);
  assert.equal(await photoAt(w.photoUrl.split('?')[0]), 403, 'foto tanpa tanda tangan ditolak');
  assert.equal(await photoAt(w.photoUrl.replace(/e=\d+/, 'e=9999999999')), 403, 'masa berlaku tidak bisa diubah')
  assert.equal((await http('POST', `/tasks/${t.id}/rate`, { token: head.token, body: { score: 6 } })).status, 400);
  assert.equal((await http('POST', `/tasks/${t.id}/rate`, { token: a.token, body: { score: 5 } })).status, 403);
  assert.equal((await http('POST', `/tasks/${t.id}/rate`, { token: head.token, body: { score: 4, note: 'Tisu habis' } })).status, 200);
  const after = await mine(a);
  assert.deepEqual([after.tasks[0].state, after.tasks[0].score, after.summary.average], ['RATED', 4, 4]);
}]);

checks.push(['tugas: foto ulang sekali, batal hanya yang terbuka, lewat batas = tidak dilaporkan', async ({ admin, outlet }) => {
  const c = await person(admin, outlet.id);
  const [, lantai, chiller] = await types(admin);
  await give(admin, planBody(outlet.id, lantai.id, [c.id]));
  await give(admin, planBody(outlet.id, chiller.id, [c.id]));
  const [t, u] = (await mine(c)).tasks;
  await http('POST', `/my-tasks/${t.id}/submit`, { token: c.token, body: { photoBase64: PHOTO } });
  assert.equal((await http('POST', `/tasks/${t.id}/retake`, { token: admin, body: { note: '' } })).status, 400);
  assert.equal((await http('POST', `/tasks/${t.id}/retake`, { token: admin, body: { note: 'Buram' } })).status, 200);
  assert.equal((await mine(c)).tasks.find((x) => x.id === t.id).state, 'RETAKE');
  assert.equal((await http('POST', `/my-tasks/${t.id}/submit`, { token: c.token, body: { photoBase64: PHOTO } })).status, 200);
  assert.equal((await http('POST', `/tasks/${t.id}/retake`, { token: admin, body: { note: 'lagi' } })).status, 409);
  assert.equal((await http('DELETE', `/tasks/${t.id}`, { token: admin })).status, 400);
  sql(`update "Task" set "dueAt"=(now() at time zone 'utc')-interval '1 minute' where id='${u.id}'`);
  assert.equal((await http('POST', `/my-tasks/${u.id}/submit`, { token: c.token, body: { photoBase64: PHOTO } })).status, 400);
  assert.equal((await http('DELETE', `/tasks/${u.id}`, { token: admin })).status, 400, 'yang lewat batas tidak bisa dibatalkan');
  assert.equal((await mine(c)).summary.missed, 0, 'tidak absen masuk: tidak dihitung 0');
  present(c, outlet.id);
  const s = (await mine(c)).summary;
  assert.deepEqual([s.missed, s.waiting], [1, 1]);
}]);

checks.push(['tugas kepala cabang hanya dari SPV ke atas; kepala cabang lain ditolak; tugas sendiri wajib petunjuk foto', async ({ admin }) => {
  const o = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}HT`);
  const other = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}HU`);
  sql(`update "Outlet" set "weekdayOpen"='10:00',"weekdayClose"='22:00' where id='${o.id}'`);
  const [head, foreign, crew] = [await person(admin, o.id, 'STORE_MANAGER'), await person(admin, other.id, 'STORE_MANAGER'), await person(admin, o.id)];
  const ht = await types(admin, 'HEAD');
  assert.deepEqual(ht.map((t) => t.defaultDue), ['OPEN', 'OPEN', 'REPORT', 'CLOSE', 'TIME']);
  const body = { audience: 'HEAD', outletId: o.id, typeId: ht[4].id, due: 'TIME', dueTime: '23:59', startDate: today, once: true };
  assert.equal((await http('POST', '/tasks/plans', { token: head.token, body })).status, 403);
  await give(admin, body);
  const t = (await mine(head)).tasks[0];
  assert.equal((await http('POST', `/my-tasks/${t.id}/submit`, { token: head.token, body: { photoBase64: PHOTO } })).status, 400, 'foto sebelum wajib');
  assert.equal((await http('POST', `/my-tasks/${t.id}/submit`, { token: head.token, body: { photoBase64: PHOTO, beforeBase64: PHOTO } })).status, 200);
  assert.equal((await http('POST', `/tasks/${t.id}/rate`, { token: head.token, body: { score: 5 } })).status, 403, 'tidak menilai diri sendiri');
  assert.equal((await http('POST', `/tasks/${t.id}/rate`, { token: admin, body: { score: 3 } })).status, 200);
  const own = { audience: 'CREW', outletId: o.id, title: 'Lap jendela', employeeIds: [crew.id], due: 'TIME', dueTime: '23:59', startDate: today, once: true };
  assert.equal((await http('POST', '/tasks/plans', { token: head.token, body: own })).status, 400);
  assert.equal((await http('POST', '/tasks/plans', { token: foreign.token, body: { ...own, photoGuide: 'Jendela' } })).status, 403);
  await give(head.token, { ...own, photoGuide: 'Jendela' });
  const [y, m] = today.split('-').map(Number);
  // Pemasangan baru langsung memakai "Tugas dari SPV"
  const sheet = (await http('GET', `/kpi-scorecards/sheet?scorecard=OUTLET_HEAD&scopeId=${o.id}&year=${y}&month=${m}`, { token: admin })).body;
  const row = sheet.rows.find((r) => r.name === 'Tugas dari SPV');
  assert.deepEqual([row.weight, row.actual], [20, 60]);
}]);

checks.push(['scorecard lama: tugas SPV menggantikan empat indikator mulai bulan depan, bulan ini tetap', async ({ admin, outlet }) => {
  const names = ['Kebersihan outlet', 'Produktivitas tim', 'Penyelesaian keluhan', 'Ketepatan laporan'];
  const saved = sql(`select id from "KpiIndicator" where "autoKey"='HEAD_TASKS'`);
  sql(`update "KpiIndicator" set scorecard='UJI' where id='${saved}'`);
  sql(`insert into "KpiIndicator"(id,scorecard,area,name,definition,pic,unit,direction,weight,source,"sortOrder","updatedAt") values ${names.map((n, i) => `('e2e-old-${i}','OUTLET_HEAD','X','${n}','','','PERCENT','HIGHER',5,'MANUAL',${20 + i},now())`).join(',')}`);
  try {
    const [y, m] = today.split('-').map(Number);
    const rows = async (yy, mm) => (await http('GET', `/kpi-scorecards/sheet?scorecard=OUTLET_HEAD&scopeId=${outlet.id}&year=${yy}&month=${mm}`, { token: admin })).body.rows;
    const now = await rows(y, m);
    const next = m === 12 ? await rows(y + 1, 1) : await rows(y, m + 1);
    assert.deepEqual([now.length, now.some((r) => r.autoKey === 'HEAD_TASKS')], [14, false]);
    assert.deepEqual([next.length, next.some((r) => r.autoKey === 'HEAD_TASKS')], [11, true]);
    for (const r of [now, next]) assert.equal(r.reduce((n, x) => n + x.weight, 0), 100);
    const ind = (await http('GET', '/kpi-scorecards/indicators?scorecard=OUTLET_HEAD', { token: admin })).body;
    assert.equal(ind.scorecards.find((s) => s.id === 'OUTLET_HEAD').totalWeight, 100);
  } finally {
    sql(`delete from "KpiIndicator" where id like 'e2e-old-%' or (scorecard='OUTLET_HEAD' and "autoKey"='HEAD_TASKS')`);
    sql(`update "KpiIndicator" set scorecard='OUTLET_HEAD' where id='${saved}'`);
  }
}]);

checks.push(["Al-Qur'an: halaman berurutan dan minimal 45 detik; juz dihitung setelah direkam; kepala bisa membatalkan", async ({ admin, outlet }) => {
  const c = await person(admin, outlet.id);
  const head = await person(admin, outlet.id, 'STORE_MANAGER');
  const call = (m, p, body) => http(m, `/my-worship${p}`, { token: c.token, body });
  const page = await call('GET', '/pages/1');
  assert.deepEqual([page.status, page.body.parts[0].ayahs.length, page.body.isNext], [200, 7, true]);
  assert.equal((await call('POST', '/pages/1/finish')).status, 400, 'terlalu cepat');
  assert.equal((await call('POST', '/pages/2/finish')).status, 400, 'melompat');
  const open = (p) => sql(`update "QuranReader" set "nextPage"=${p}, "openedAt"=(now() at time zone 'utc')-interval '50 seconds' where "employeeId"='${c.id}'`);
  open(1);
  assert.deepEqual((await call('POST', '/pages/1/finish')).body, { nextPage: 2, juzDone: null });
  open(21);
  const twice = await Promise.all([1, 2].map(() => call('POST', '/pages/21/finish')));
  assert.deepEqual(twice.map((r) => r.status).sort(), [200, 400]);
  let me = (await call('GET', '')).body;
  assert.deepEqual([me.reading.nextPage, me.reading.juz, me.checks.length, me.quran.done], [22, 2, 1, 0]);
  const id = me.checks[0].id;
  assert.equal((await call('POST', `/juz/${id}/recording`, { audioBase64: Buffer.alloc(3000, 65).toString('base64') })).status, 400, 'bukan rekaman');
  const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(9000)]).toString('base64');
  assert.equal((await call('POST', `/juz/${id}/recording`, { audioBase64: webm })).status, 200);
  assert.equal((await call('GET', '')).body.quran.done, 1);
  const list = (await http('GET', `/worship?outletId=${outlet.id}`, { token: head.token })).body;
  assert.ok(list.recordings.some((r) => r.id === id));
  assert.ok(!/berhalang|excuse/i.test(JSON.stringify(list)));
  const audio = await fetch(`${API}/worship/recordings/${id}/audio`, { headers: { Authorization: `Bearer ${head.token}` } });
  assert.deepEqual([audio.status, audio.headers.get('content-type')], [200, 'audio/webm']);
  assert.equal((await fetch(`${API}/worship/recordings/${id}/audio`, { headers: { Authorization: `Bearer ${c.token}` } })).status, 403);
  assert.equal((await http('POST', `/worship/recordings/${id}/review`, { token: head.token, body: { ok: false } })).status, 200);
  assert.equal((await call('GET', '')).body.quran.done, 0);
  assert.equal((await http('PUT', `/worship/targets/${c.id}`, { token: head.token, body: { targetJuz: 5 } })).status, 200);
  assert.equal((await call('GET', '')).body.quran.targetFull, 5);
}]);

checks.push(['berhalangan: hanya perempuan, paling banyak 10 hari; non-Muslim tidak dihitung', async ({ admin, outlet }) => {
  const [man, woman, other, empty] = [
    await person(admin, outlet.id), await person(admin, outlet.id, 'EMPLOYEE', 'Islam', 'Perempuan'),
    await person(admin, outlet.id, 'EMPLOYEE', 'Kristen'), await person(admin, outlet.id, 'EMPLOYEE', null),
  ];
  const excuse = (c, on = true) => http('POST', '/my-worship/excuse', { token: c.token, body: { on } });
  assert.equal((await excuse(man)).status, 400);
  assert.equal((await excuse(woman)).status, 200);
  assert.deepEqual((await http('GET', '/my-worship', { token: woman.token })).body.excuse, { today: true, used: 1, max: 10 });
  assert.equal((await excuse(woman, false)).status, 200);
  assert.deepEqual((await http('GET', '/my-worship', { token: other.token })).body, { applies: false, religionMissing: false });
  assert.deepEqual((await http('GET', '/my-worship', { token: empty.token })).body, { applies: false, religionMissing: true });
  assert.ok((await http('GET', `/worship?outletId=${outlet.id}`, { token: admin })).body.religionMissing.some((e) => e.id === empty.id));
}]);

checks.push(['shalat di tablet: wajib absen masuk, mulai lalu kembali, sekali per waktu', async ({ admin, outlet }) => {
  const c = await person(admin, outlet.id);
  sql(`update "EmployeeProfile" set "attendancePinHash"='${bcrypt.hashSync('135790', 10)}' where id='${c.id}'`);
  const dev = await pairDevice(admin, outlet.id);
  const tap = () => http('POST', '/kiosk/prayer', { token: dev.token, headers: freshIp(), body: { employeeId: c.id, method: 'PIN', pin: '135790' } });
  assert.match((await tap()).body.message, /Absen masuk dulu/);
  present(c, outlet.id);
  let r = await tap();
  // Antara matahari terbit dan dzuhur memang tidak ada waktu shalat
  if (r.status === 400) {
    assert.match(r.body.message, /belum masuk waktu/);
    sql(`insert into "PrayerLog"(id,"employeeId","outletId",date,prayer,"startedAt","limitMins") values (gen_random_uuid(),'${c.id}','${outlet.id}','${today}','dzuhur',now() at time zone 'utc',15)`);
    r = await tap();
  }
  assert.deepEqual([r.status, r.body.state], [200, 'STARTED']);
  assert.equal((await tap()).body.state, 'STARTED', 'tertekan dua kali');
  sql(`update "PrayerLog" set "startedAt"=(now() at time zone 'utc')-interval '20 minutes' where "employeeId"='${c.id}'`);
  const back = await tap();
  assert.deepEqual([back.body.state, back.body.minutes], ['RETURNED', 20]);
  assert.equal((await tap()).status, 400);
  const me = (await http('GET', '/my-worship', { token: c.token })).body;
  assert.deepEqual([me.prayer.recorded, me.prayer.value], [1, 100]);
  const boot = (await http('GET', '/kiosk/bootstrap', { token: dev.token })).body;
  assert.equal(boot.roster.find((x) => x.employeeId === c.id).prayer, true);
}]);

checks.push(['pengaturan KPI kru: bobot harus 100, percobaan menampilkan nilai baru tanpa mengubah insentif', async ({ admin, outlet }) => {
  const c = await person(admin, outlet.id);
  const get = await http('GET', '/crew-kpi-settings', { token: admin });
  assert.equal(get.status, 200);
  const { weights, minTasks, prayerMinutes, fridayMinutes, excuseMaxDays } = get.body;
  assert.equal(get.body.trialFrom, null);
  const base = { weights, minTasks, prayerMinutes, fridayMinutes, excuseMaxDays };
  const put = (body, token = admin) => http('PUT', '/crew-kpi-settings', { token, body: { ...base, ...body } });
  assert.equal((await put({ weights: { ...weights, tasks: 31 } })).status, 400);
  assert.equal((await put({ trialFrom: 202702, payFrom: 202701 })).status, 400);
  assert.equal((await put({ trialFrom: 202713 })).status, 400);
  assert.equal((await put({}, c.token)).status, 403);
  const [y, m] = today.split('-').map(Number);
  const kpi = async () => (await http('GET', `/kpi?outletId=${outlet.id}&year=${y}&month=${m}`, { token: admin })).body.rows.find((r) => r.employee.id === c.id).kpi;
  assert.equal((await kpi()).crew, null);
  try {
    assert.equal((await put({ trialFrom: y * 100 + m })).status, 200);
    const trial = await kpi();
    assert.deepEqual([trial.crew.parts.length, trial.crew.pays], [8, false]);
    assert.equal((await put({ trialFrom: y * 100 + m, payFrom: y * 100 + m })).status, 200);
    const live = await kpi();
    assert.deepEqual([live.crew.pays, live.score], [true, live.crew.score]);
  } finally {
    await put({});
  }
}]);

const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
assert.equal(login.status, 201);
const ctx = { admin: login.body.accessToken };
ctx.outlet = await createOutlet(ctx.admin, `${Date.now().toString(36).toUpperCase()}TW`);
let failed = 0;
for (const [name, fn] of checks) {
  try {
    await fn(ctx);
    console.log(`PASS ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name} :: ${String(e.stack).split('\n').slice(0, 1)} ${e.actual !== undefined ? `(actual=${JSON.stringify(e.actual)} expected=${JSON.stringify(e.expected)})` : ''} ${String(e.stack).match(/e2e-tasks-worship.mjs:\d+/g)?.[0] ?? ''}`);
  }
}
process.exit(failed ? 1 : 0);
