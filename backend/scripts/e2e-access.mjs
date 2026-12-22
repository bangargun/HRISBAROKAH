// Uji Hak Akses: Super Admin mengatur akses per peran (Lihat / Ubah) dan mengganti peran akun.
// Jalankan seperti e2e-kiosk.mjs (E2E_API, E2E_ADMIN_USER, E2E_ADMIN_PASS, E2E_DATABASE_URL).
import assert from 'node:assert/strict';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

const positionId = sql(`select id from "Position" limit 1`);
let seq = 0;

async function person(admin, outletId, role) {
  const tag = `${Date.now().toString(36)}a${seq++}`;
  const username = `ac.${tag}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username, password: 'ac-pass-1234', role, nik: `A${tag}`, fullName: `Akses ${tag}`, phone: '0800', outletId, positionId, joinDate: '2025-01-01' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username, password: 'ac-pass-1234' } });
  assert.equal(login.status, 201, JSON.stringify(login.body));
  return { id: r.body.id, token: login.body.accessToken };
}

const setRole = (token, role, items) => http('PUT', `/access/roles/${role}`, { token, body: { items } });
const holiday = (n) => ({ date: `2031-0${1 + (n % 9)}-1${n % 10}`, name: `Uji akses ${n}` });

const checks = [];

checks.push(['Super Admin mencabut Lihat dan menambah Ubah satu fitur; server dan menu mengikuti; bawaan bisa dikembalikan', async ({ admin, finance }) => {
  assert.equal((await http('GET', '/holidays?year=2031', { token: finance.token })).status, 200);
  assert.equal((await http('POST', '/holidays', { token: finance.token, body: holiday(1) })).status, 403);

  const r = await setRole(admin, 'FINANCE_ADMIN', [
    { module: 'holidays', write: false, allowed: false },
    { module: 'holidays', write: true, allowed: true },
  ]);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.overrides.filter((o) => o.role === 'FINANCE_ADMIN').length, 2);
  assert.equal((await http('GET', '/holidays?year=2031', { token: finance.token })).status, 403);
  assert.equal((await http('POST', '/holidays', { token: finance.token, body: holiday(2) })).status, 201);
  const me = await http('GET', '/access/me', { token: finance.token });
  assert.equal(me.status, 200, JSON.stringify(me.body));
  assert.ok(me.body.hidden.includes('holidays'));
  assert.ok(me.body.denied.includes('attendance') && !me.body.denied.includes('payroll'), 'Keuangan: gaji ya, presensi tidak');

  { const z = await setRole(admin, 'FINANCE_ADMIN', []); assert.equal(z.status, 200, JSON.stringify(z.body)); }
  assert.equal((await http('GET', '/holidays?year=2031', { token: finance.token })).status, 200);
  assert.equal((await http('POST', '/holidays', { token: finance.token, body: holiday(3) })).status, 403);
  assert.deepEqual((await http('GET', '/access/me', { token: finance.token })).body.hidden, []);
}]);

checks.push(['hanya Super Admin yang mengatur akses; Super Admin, Kru dan fitur Hak akses tidak bisa diatur', async ({ admin, hr }) => {
  assert.equal((await setRole(hr.token, 'HR_ADMIN', [{ module: 'payroll', write: true, allowed: true }])).status, 403);
  assert.equal((await setRole(admin, 'SUPER_ADMIN', [])).status, 400);
  assert.equal((await setRole(admin, 'EMPLOYEE', [])).status, 400);
  assert.equal((await setRole(admin, 'NOPE', [])).status, 400);
  assert.equal((await setRole(admin, 'HR_ADMIN', [{ module: 'access', write: true, allowed: true }])).status, 400);
  assert.equal((await setRole(admin, 'HR_ADMIN', [{ module: 'tidak-ada', write: false, allowed: true }])).status, 400);
  // Hak akses dibaca HR tetap jalan, dan pengaturan lama tidak tersentuh oleh permintaan yang ditolak
  const m = await http('GET', '/access/matrix', { token: hr.token });
  assert.equal(m.status, 200);
  assert.equal(m.body.overrides.filter((o) => o.role === 'HR_ADMIN').length, 0);
}]);

checks.push(['ubah peran dari Penugasan Peran: HR boleh antar peran non-admin, peran admin hanya Super Admin, bukan akun sendiri', async ({ admin, hr, outlet }) => {
  const crew = await person(admin, outlet.id, 'EMPLOYEE');
  const patch = (token, id, role) => http('PATCH', `/employees/${id}/role`, { token, body: { role } });
  const r = await patch(hr.token, crew.id, 'STORE_MANAGER');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.user.role, 'STORE_MANAGER');
  assert.equal((await patch(hr.token, crew.id, 'FINANCE_ADMIN')).status, 403);
  assert.equal((await patch(hr.token, hr.id, 'STORE_MANAGER')).status, 403);
  assert.equal((await patch(hr.token, crew.id, 'BOS')).status, 400);
  assert.equal((await patch(admin, crew.id, 'FINANCE_ADMIN')).status, 200);
  const holders = await http('GET', '/access/role-holders', { token: admin });
  const fin = holders.body.find((h) => h.role === 'FINANCE_ADMIN');
  assert.ok(fin.users.some((u) => u.employeeId === crew.id));
}]);

checks.push(['admin dibatasi ke satu cabang hanya melihat dan mengurus cabang itu', async ({ admin }) => {
  const a = await createOutlet(admin, `SA${Date.now().toString(36).toUpperCase()}`);
  const b = await createOutlet(admin, `SB${Date.now().toString(36).toUpperCase()}`);
  const hr = await person(admin, a.id, 'HR_ADMIN');
  const inA = await person(admin, a.id, 'EMPLOYEE');
  const inB = await person(admin, b.id, 'EMPLOYEE');
  const scope = (token, outletIds) => http('PUT', `/employees/${hr.id}/outlet-scope`, { token, body: { outletIds } });
  assert.equal((await scope(hr.token, [a.id])).status, 403, 'HR tidak bisa mengatur cabangnya sendiri');
  assert.equal((await scope(admin, ['00000000-0000-4000-8000-000000000000'])).status, 400);
  assert.equal((await scope(admin, [a.id])).status, 200);

  const list = await http('GET', '/employees', { token: hr.token });
  assert.equal(list.status, 200);
  assert.ok(list.body.some((e) => e.id === inA.id));
  assert.ok(!list.body.some((e) => e.id === inB.id), 'karyawan cabang lain tidak terlihat');
  assert.equal((await http('GET', `/employees?outletId=${b.id}`, { token: hr.token })).status, 403);
  assert.equal((await http('GET', `/employees/${inB.id}`, { token: hr.token })).status, 403);
  assert.equal((await http('GET', `/employees/${inA.id}`, { token: hr.token })).status, 200);
  assert.equal((await http('PATCH', `/employees/${inB.id}/role`, { token: hr.token, body: { role: 'STORE_MANAGER' } })).status, 403);
  const outlets = await http('GET', '/outlets', { token: hr.token });
  assert.deepEqual(outlets.body.map((o) => o.id), [a.id]);
  assert.equal((await http('GET', `/outlets/${b.id}`, { token: hr.token })).status, 403);
  assert.equal((await http('POST', '/outlets', { token: hr.token, body: { code: 'X', name: 'X' } })).status, 403);
  const jkt = new Date(Date.now() + 7 * 3_600_000);
  const period = `year=${jkt.getUTCFullYear()}&month=${jkt.getUTCMonth() + 1}`;
  assert.equal((await http('GET', `/payroll?outletId=${b.id}&${period}`, { token: hr.token })).status, 403);
  const ov = await http('GET', `/payroll/overview?${period}`, { token: hr.token });
  assert.equal(ov.status, 200, JSON.stringify(ov.body));
  assert.ok(!JSON.stringify(ov.body).includes(b.id), 'ringkasan gaji tanpa cabang lain');

  assert.equal((await scope(admin, [])).status, 200);
  assert.equal((await http('GET', `/employees?outletId=${b.id}`, { token: hr.token })).status, 200);
}]);

// ---------- runner ----------
const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
const ctx = { admin: login.body.accessToken };
ctx.outlet = await createOutlet(ctx.admin);
ctx.finance = await person(ctx.admin, ctx.outlet.id, 'FINANCE_ADMIN');
ctx.hr = await person(ctx.admin, ctx.outlet.id, 'HR_ADMIN');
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
// Pengaturan uji tidak boleh bocor ke uji lain di DB yang sama
await setRole(ctx.admin, 'FINANCE_ADMIN', []);
process.exit(failed ? 1 : 0);
