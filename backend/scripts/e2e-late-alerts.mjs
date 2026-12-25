// Uji pengingat terlambat: siapa yang masuk daftar, atasan mana yang melihatnya, tingkat pemberitahuan, dan catatan menghubungi.
import assert from 'node:assert/strict';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

const [P1] = sql(`select id from "Position" order by title`).split('\n');
const wib = (min) => new Date(Date.now() + 7 * 3_600_000 - min * 60_000);
const ymd = wib(0).toISOString().slice(0, 10);
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
// Jam masuk dibuat beberapa menit sebelum sekarang; tepat lewat tengah malam hal itu tidak mungkin
if (wib(40).toISOString().slice(0, 10) !== ymd) {
  console.log('Lewati: terlalu dekat dengan tengah malam WIB');
  process.exit(0);
}
let seq = 0;
async function person(admin, outlet, role = 'EMPLOYEE') {
  const tag = `${Date.now().toString(36)}t${seq++}`;
  const body = { username: `lt.${tag}`, password: 'lt-pass-1234', role, nik: `T${tag}`, fullName: `${role} ${tag}`, phone: '081234567890', outletId: outlet.id, positionId: P1, joinDate: '2025-01-01' };
  const r = await http('POST', '/employees', { token: admin, body });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username: body.username, password: body.password } });
  return { id: r.body.id, name: body.fullName, token: login.body.accessToken };
}
const startedAgo = (outlet, min) =>
  sql(`update "Outlet" set ${['weekday', 'weekend', 'holiday'].map((d) => `"${d}WorkStart"='${wib(min).toISOString().slice(11, 16)}', "${d}WorkEnd"='23:59'`).join(', ')} where id='${outlet.id}'`);
const schedule = (e) => sql(`insert into "ShiftSchedule"(id,"employeeId",date) values (gen_random_uuid(),'${e.id}','${ymd}')`);

const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
const admin = login.body.accessToken;
const a = await createOutlet(admin);
const b = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}LT`);
const c = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}LC`);
startedAgo(a, 8);
startedAgo(b, 20);
startedAgo(c, 40);
sql(`update "Outlet" set "breakLimitMins"=1 where id='${c.id}'`);
const [head, asst, spv, owner, finance] = [await person(admin, a, 'STORE_MANAGER'), await person(admin, a, 'ASST_SPV_SERVICE'), await person(admin, a, 'AREA_MANAGER'), await person(admin, a, 'OWNER'), await person(admin, a, 'FINANCE_ADMIN')];
const absentA = await person(admin, a);
const resting = await person(admin, c);
const absentB = await person(admin, b);
for (const e of [absentA, resting, absentB]) schedule(e);
const row = sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime",source) values (gen_random_uuid(),'${resting.id}','${c.id}','${ymd}','${ago(39)}','TABLET') returning id`).split('\n')[0];
const brk = sql(`insert into "AttendanceBreak"(id,"attendanceId","startBreak") values (gen_random_uuid(),'${row}','${ago(36)}') returning id`).split('\n')[0];

const mine = [absentA, resting, absentB].map((e) => e.id);
const list = async (u) => {
  const r = await http('GET', '/live-attendance/late', { token: u.token ?? u });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.filter((i) => mine.includes(i.employeeId));
};
const ids = async (u) => (await list(u)).map((i) => i.employeeId).sort();
const sorted = (...e) => e.map((x) => x.id).sort();
assert.deepEqual(await ids(admin), sorted(absentA, resting, absentB));
assert.deepEqual(await ids(owner), sorted(absentA, resting, absentB));
assert.deepEqual(await ids(head), sorted(absentA));
assert.deepEqual(await ids(asst), sorted(resting, absentB));
assert.deepEqual(await ids(spv), sorted(resting));
for (const u of [finance, absentA]) assert.equal((await http('GET', '/live-attendance/late', { token: u.token })).status, 403);
console.log('PASS terlambat: tiap atasan melihat sesuai tingkat dan cabangnya');

const levels = () => Object.fromEntries(sql(`select key||'='||level from "LateAlert" where ${mine.map((id) => `key like '%${id}%'`).join(' or ')}`).split('\n').filter(Boolean).map((l) => [mine.find((id) => l.includes(id)), Number(l.split('=')[1])]));
let got = {};
for (let i = 0; i < 50 && Object.keys(got).length < 3; i++) {
  await new Promise((r) => setTimeout(r, 200));
  got = levels();
}
assert.deepEqual(got, { [absentA.id]: 1, [resting.id]: 3, [absentB.id]: 2 });
console.log('PASS terlambat: tingkat pemberitahuan mengikuti menit');

const item = (await list(head)).find((i) => i.employeeId === absentA.id);
assert.equal(item.contacted, null);
assert.equal(item.phone, '081234567890');
const contact = (u, key) => http('POST', '/live-attendance/late/contact', { token: u.token, body: { key } });
assert.equal((await contact(owner, item.key)).status, 403);
// Belum 15 menit: belum ada di daftar Asisten SPV
assert.equal((await contact(asst, item.key)).status, 404);
assert.equal((await contact(head, item.key)).status, 201);
const after = (await list(admin)).find((i) => i.employeeId === absentA.id).contacted;
assert.deepEqual([after.by, after.role], [head.name, 'STORE_MANAGER']);
assert.equal(levels()[absentA.id], 1);
console.log('PASS terlambat: yang menghubungi tercatat, Pemilik hanya melihat');

sql(`update "AttendanceBreak" set "endBreak"='${ago(0)}' where id='${brk}'`);
sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime",source) values (gen_random_uuid(),'${absentA.id}','${a.id}','${ymd}','${ago(0)}','TABLET')`);
assert.deepEqual(await ids(admin), sorted(absentB));
console.log('PASS terlambat: hilang dari daftar setelah absen masuk atau kembali');

const push = (method, body) => http(method, '/me/push', { token: head.token, body });
const key = await push('GET');
assert.match(key.body.publicKey, /^[\w-]{87}$/);
assert.equal((await push('GET')).body.publicKey, key.body.publicKey);
const keys = { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) };
for (const endpoint of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://evil.test/fcm.googleapis.com/x', 'https://fcm.googleapis.com@evil.test/x']) assert.equal((await push('POST', { endpoint, ...keys })).status, 400, endpoint);
const endpoint = `https://fcm.googleapis.com/fcm/send/uji-${Date.now()}`;
assert.equal((await push('POST', { endpoint, ...keys })).status, 201);
assert.equal((await http('DELETE', '/me/push', { token: asst.token, body: { endpoint } })).status, 200);
const count = () => sql(`select count(*) from "PushSubscription" where endpoint='${endpoint}'`);
assert.equal(count(), '1');
await push('DELETE', { endpoint });
assert.equal(count(), '0');
assert.equal((await http('GET', '/me/push')).status, 401);
console.log('PASS pemberitahuan HP: hanya layanan browser, dan hanya milik sendiri yang bisa dimatikan');
