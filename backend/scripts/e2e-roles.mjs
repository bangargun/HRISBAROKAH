// Uji peran Asisten SPV Produksi / Pelayanan: sidak semua cabang, tidak bisa membuka data lain.
// Jalankan lewat deploy/check.sh (E2E_API, E2E_ADMIN_USER, E2E_ADMIN_PASS, E2E_DATABASE_URL).
import assert from 'node:assert/strict';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

const positionId = sql(`select id from "Position" limit 1`);
const positionTitle = sql(`select title from "Position" where id='${positionId}'`);
const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
let seq = 0;

async function person(admin, outlet, role) {
  const tag = `${Date.now().toString(36)}r${seq++}`;
  const username = `rl.${tag}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username, password: 'rl-pass-1234', role, nik: `R${tag}`, fullName: `Asisten ${tag}`, phone: '0800', outletId: outlet.id, positionId, joinDate: '2025-01-01' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username, password: 'rl-pass-1234' } });
  return { id: r.body.id, token: login.body.accessToken };
}

const checks = [];

checks.push(['Asisten SPV: sidak di cabang mana pun, data lain tertutup', async ({ admin, outlet, outlet2 }) => {
  for (const role of ['ASST_SPV_PRODUCTION', 'ASST_SPV_SERVICE']) {
    const a = await person(admin, outlet, role);
    const outlets = await http('GET', '/outlets', { token: a.token });
    assert.equal(outlets.status, 200);
    assert.ok(outlets.body.some((o) => o.id === outlet2.id), 'semua cabang, bukan hanya cabang asal');

    const s = await http('POST', '/inspections', { token: a.token, body: { outletId: outlet2.id, type: 'SURPRISE', scheduledDate: today } });
    assert.equal(s.status, 201, JSON.stringify(s.body));
    const done = await http('POST', `/inspections/${s.body.id}/result`, { token: a.token, body: { passedItems: [] } });
    assert.equal(done.status, 201, JSON.stringify(done.body));
    const list = await http('GET', `/inspections?outletId=${outlet2.id}`, { token: a.token });
    assert.ok(list.body.some((i) => i.id === s.body.id));

    for (const path of ['/employees', '/payroll/settings', '/requests/admin', `/break-roster/${outlet.id}`, '/attendance-review']) {
      assert.equal((await http('GET', path, { token: a.token })).status, 403, `${role} ${path}`);
    }
    assert.equal((await http('PUT', `/outlets/${outlet.id}`, { token: a.token, body: { name: 'x' } })).status, 403);
    // Pelayanan melihat aktivitas kru di cabang mana pun; Produksi tidak
    const sees = role === 'ASST_SPV_SERVICE' ? 200 : 403;
    const o = `outletId=${outlet2.id}`;
    for (const path of [
      `/dashboard?from=${today}&to=${today}`, `/attendance/admin/roster?${o}`, `/attendance/admin/daily-report?${o}`, `/attendance/admin/monthly?${o}&by=period`,
      `/attendance-manual?${o}&by=period`, `/break-recap?${o}&year=${today.slice(0, 4)}&month=${Number(today.slice(5, 7))}`, `/schedules?from=${today}&to=${today}&${o}`,
      `/tasks/board?audience=CREW&${o}&date=${today}`, `/tasks/plans?audience=HEAD&${o}`, `/worship?${o}`, `/daily-reports?date=${today}`,
    ]) {
      const r = await http('GET', path, { token: a.token });
      assert.equal(r.status, sees, `${role} ${path} ${JSON.stringify(r.body).slice(0, 200)}`);
      assert.ok(!JSON.stringify(r.body).includes('bankAccountNumber'), `${path} memuat rekening`);
    }
    // Melihat saja
    for (const [method, path] of [['PUT', '/attendance-manual'], ['POST', '/attendance-corrections'], ['PUT', '/schedules'], ['POST', '/tasks/plans'], ['POST', '/tasks/types'], ['PUT', `/worship/targets/${a.id}`], ['PUT', `/daily-reports/${today}/x`], ['POST', '/break-recap'], ['POST', '/holidays'], ['POST', '/requests/admin/leave']]) {
      assert.equal((await http(method, path, { token: a.token, body: {} })).status, 403, `${role} ${method} ${path}`);
    }
    // Tetap kru biasa di aplikasi HP
    assert.equal((await http('GET', '/attendance/today', { token: a.token })).status, 200);
  }
}]);

checks.push(['Excel: label "Asisten SPV Produksi" dan "Asisten SPV Pelayanan" dikenali', async ({ admin, outlet }) => {
  const rows = ['Asisten SPV Produksi', 'asisten spv pelayanan'].map((role, i) => ({
    nik: `RX${Date.now().toString(36)}${i}`, fullName: `Impor Asisten ${i}`, phone: '0811', outlet: outlet.code, position: positionTitle,
    joinDate: '2026-02-01', role, excelRow: i + 2,
  }));
  const r = await http('POST', '/employees/import', { token: admin, body: { rows, dryRun: false } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const roles = sql(`select string_agg(u.role::text, ',' order by p."fullName") from "EmployeeProfile" p join "User" u on u.id=p."userId" where p."fullName" like 'Impor Asisten %'`);
  assert.equal(roles, 'ASST_SPV_PRODUCTION,ASST_SPV_SERVICE');
}]);

const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
assert.equal(login.status, 201);
const ctx = { admin: login.body.accessToken };
const suffix = Date.now().toString(36).toUpperCase();
ctx.outlet = await createOutlet(ctx.admin, `${suffix}RA`);
ctx.outlet2 = await createOutlet(ctx.admin, `${suffix}RB`);
let failed = 0;
for (const [name, fn] of checks) {
  try {
    await fn(ctx);
    console.log(`PASS ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name} :: ${String(e.message).split('\n')[0]} ${e.actual !== undefined ? `(actual=${JSON.stringify(e.actual)} expected=${JSON.stringify(e.expected)})` : ''}`);
  }
}
process.exit(failed ? 1 : 0);
