// Uji KPI admin kantor: kunjungan resto lewat HP, laporan dari MRIS tiruan, dan pengaturannya.
// Jalankan seperti e2e-kiosk.mjs (E2E_API, E2E_ADMIN_USER, E2E_ADMIN_PASS, E2E_DATABASE_URL); backend memakai MRIS_API_URL=http://127.0.0.1:3197.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

const FACE = readFileSync(new URL('../test/fixtures/face-a.jpg', import.meta.url)).toString('base64');
const positionId = sql(`select id from "Position" limit 1`);
const tag = Date.now().toString(36);
const ymd = (n = 0) => new Date(Date.now() + 7 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const AT = { latitude: -6.2001, longitude: 106.8001 };
const weights = { visits: 25, reports: 25, opname: 15, attendance: 15, clock: 5, kasbon: 5, quran: 5, prayer: 5 };
let down = false;
let days = [];
let names = [];
const mris = createServer((req, res) => {
  const ok = !down && req.headers['x-hris-token'] === 'e2e-mris-key' && req.url.startsWith('/api/hris/reports?');
  res.writeHead(ok ? 200 : 503, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(ok ? { today: ymd(), outlets: names, days } : {}));
});

let seq = 0;
async function person(admin, outletId, role = 'EMPLOYEE') {
  const username = `ok.${tag}${seq++}`;
  const r = await http('POST', '/employees', { token: admin, body: { username, password: 'ok-pass-1234', role, nik: username, fullName: `Uji ${username}`, phone: '0800', outletId, positionId, joinDate: '2025-01-01' } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username, password: 'ok-pass-1234' } });
  return { id: r.body.id, token: login.body.accessToken };
}

const checks = [];
checks.push(['pengaturan: bobot harus 100, Asisten SPV Pelayanan dan kru resto tidak bisa dinilai, kru tidak bisa membuka', async (x) => {
  const body = { weights, minVisitMins: 60, visitRadiusM: 150, startDate: ymd(-40), admins: [{ employeeId: x.me.id, outletIds: [x.a.id, x.b.id] }] };
  const put = (b, token = x.admin) => http('PUT', '/office-kpi/settings', { token, body: { ...body, ...b } });
  assert.equal((await put({ weights: { ...weights, visits: 20 } })).status, 400);
  for (const p of [x.spv, x.crew]) assert.equal((await put({ admins: [{ employeeId: p.id, outletIds: [x.a.id] }] })).status, 400);
  assert.equal((await put({ admins: [{ employeeId: x.me.id, outletIds: [x.office.id] }] })).status, 400, 'kantor bukan resto yang dikunjungi');
  assert.equal((await put({}, x.me.token)).status, 403);
  assert.equal((await http('GET', '/office-kpi', { token: x.me.token })).status, 403);
  assert.equal((await http('GET', '/my-office-kpi', { token: x.me.token })).body.applies, false);
  const saved = await put({});
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.ok(!saved.body.staff.some((s) => s.id === x.spv.id));
  assert.equal(saved.body.staff.find((s) => s.id === x.me.id).outletIds.length, 2);
}]);

checks.push(['kunjungan: jauh ditolak, dua resto sekaligus ditolak, pulang mencatat lamanya, resto lain ditolak', async (x) => {
  const go = (step, outletId, at = AT, token = x.me.token) => http('POST', `/my-office-kpi/visit/${step}`, { token, body: { outletId, ...at, photoBase64: FACE } });
  const far = await go('start', x.a.id, { latitude: -6.22, longitude: 106.8 });
  assert.equal(far.status, 400);
  assert.match(far.body.message, /km dari/);
  assert.equal((await http('POST', '/my-office-kpi/visit/start', { token: x.me.token, body: { outletId: x.a.id, photoBase64: FACE } })).status, 400, 'tanpa lokasi');
  assert.equal((await go('start', x.a.id, AT, x.crew.token)).status, 403);
  const both = await Promise.all([go('start', x.a.id), go('start', x.a.id)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 400], JSON.stringify(both.map((r) => r.body)));
  const busy = await go('start', x.b.id);
  assert.match(busy.body.message, /masih berjalan/);
  assert.equal((await go('end', x.b.id)).status, 400);
  sql(`update "OfficeVisit" set "startAt"="startAt" - interval '61 minutes' where "employeeId"='${x.me.id}'`);
  const done = await go('end', x.a.id);
  assert.equal(done.body.minutes, 61, JSON.stringify(done.body));
  const mine = await http('GET', '/my-office-kpi', { token: x.me.token });
  assert.equal(mine.body.outlets.find((o) => o.id === x.a.id).visits[0].minutes, 61);
}]);

checks.push(['nilai: laporan dari MRIS, catatan kunjungan HR, kasbon, dan MRIS mati', async (x) => {
  // Penugasan dimundurkan supaya ada hari yang sudah lewat
  names = [x.a.name, x.b.name];
  const q = '/office-kpi?year=YY&month=MM';
  const list = async () => {
    const now = await http('GET', '/office-kpi', { token: x.admin });
    assert.equal(now.status, 200, JSON.stringify(now.body));
    const run = now.body.running;
    // Periode sebelumnya sudah lengkap berapa pun tanggal hari ini
    const [y, m] = run.month === 1 ? [run.year - 1, 12] : [run.year, run.month - 1];
    const r = await http('GET', q.replace('YY', y).replace('MM', m), { token: x.admin });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body;
  };
  sql(`update "OfficeKpiOutlet" set "fromDate"='${ymd(-75)}' where "employeeId"='${x.me.id}'`);
  sql(`update "OfficeKpiSetting" set "startDate"='${ymd(-75)}'`);
  let row = (await list()).rows.find((r) => r.employee.id === x.me.id);
  const day = row.outlets[0].days.find((d) => d.visit.state === 'none' && d.date > row.outlets[0].days[2].date);
  const late = row.outlets[0].days[1].date;
  const outlet = row.outlets[0];
  days = [
    { outlet: outlet.name, date: day.date, closing: { at: `${day.date}T10:00:00.000Z` }, opname: { at: null } },
    { outlet: outlet.name, date: late, closing: { at: `${ymd()}T00:00:00.000Z` }, opname: null },
  ];
  // Rentang lain supaya tidak memakai simpanan jawaban MRIS (20 detik)
  sql(`update "OfficeKpiSetting" set "startDate"='${late}'`);
  sql(`update "OfficeKpiOutlet" set "fromDate"='${late}' where "employeeId"='${x.me.id}'`);
  const body = { employeeId: x.me.id, outletId: outlet.id, date: day.date, start: '10:00', end: '11:00', note: 'Lupa absen pulang' };
  assert.equal((await http('POST', '/office-kpi/visits', { token: x.me.token, body })).status, 403);
  assert.equal((await http('POST', '/office-kpi/visits', { token: x.admin, body: { ...body, end: '09:00' } })).status, 400);
  const made = await http('POST', '/office-kpi/visits', { token: x.admin, body });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  row = (await list()).rows.find((r) => r.employee.id === x.me.id);
  const part = (k) => row.parts.find((p) => p.key === k);
  const seen = row.outlets.find((o) => o.id === outlet.id).days;
  assert.equal(seen.find((d) => d.date === day.date).visit.state, 'ok');
  assert.equal(seen.find((d) => d.date === late).report.state, 'late');
  assert.equal(part('reports').value, 50, JSON.stringify(row.parts));
  assert.equal(part('opname').value, 50);
  assert.equal(part('kasbon').value, 100);
  assert.equal(part('attendance').value, 0, 'tidak pernah absen');
  assert.equal(row.manualVisits.length, 1);
  assert.equal((await http('DELETE', `/office-kpi/visits/${made.body.id}`, { token: x.admin })).status, 200);
  const phone = sql(`select id from "OfficeVisit" where "employeeId"='${x.me.id}' and "enteredByName" is null limit 1`);
  assert.equal((await http('DELETE', `/office-kpi/visits/${phone}`, { token: x.admin })).status, 400, 'absen HP tidak bisa dihapus');

  down = true;
  sql(`update "OfficeKpiSetting" set "startDate"='${day.date}'`);
  const off = await list();
  assert.match(off.mrisError, /MRIS/);
  assert.equal(off.rows.find((r) => r.employee.id === x.me.id).parts.find((p) => p.key === 'reports').value, null);
}]);

checks.push(['melepas resto menyimpan riwayat; shalat di HP hanya untuk staf kantor', async (x) => {
  const r = await http('PUT', '/office-kpi/settings', { token: x.admin, body: { weights, minVisitMins: 60, visitRadiusM: 150, startDate: ymd(-75), admins: [{ employeeId: x.me.id, outletIds: [x.a.id] }] } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(sql(`select count(*) from "OfficeKpiOutlet" where "employeeId"='${x.me.id}' and "toDate"='${ymd(-1)}'`), '1');
  assert.equal((await http('GET', '/my-office-kpi', { token: x.me.token })).body.outlets.length, 1);
  assert.equal((await http('POST', '/my-worship/prayer', { token: x.crew.token })).status, 403);
  const p = await http('POST', '/my-worship/prayer', { token: x.me.token });
  assert.equal(p.status, 400);
  assert.match(p.body.message, /Agama belum diisi/);
}]);

await new Promise((r) => mris.listen(3197, '127.0.0.1', r));
const admin = (await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } })).body.accessToken;
const outlet = (code) => createOutlet(admin, `${code}${tag}`.toUpperCase());
const [a, b, office] = [await outlet('OA'), await outlet('OB'), await outlet('OK')];
assert.equal((await http('PUT', `/outlets/${office.id}`, { token: admin, body: { kind: 'KANTOR' } })).status, 200);
const ctx = { admin, a, b, office, me: await person(admin, office.id), spv: await person(admin, office.id, 'ASST_SPV_SERVICE'), crew: await person(admin, a.id) };
let failed = 0;
for (const [name, run] of checks) {
  try {
    await run(ctx);
    console.log(`PASS ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name} :: ${String(e.message).split('\n').slice(0, 6).join(' ')}`);
  }
}
mris.close();
sql(`update "User" set "isActive"=false where username like 'ok.${tag}%'`);
process.exit(failed ? 1 : 0);
