// Uji mutasi karyawan antar cabang (langsung, terjadwal, batal, SK Mutasi). Jalankan lewat deploy/check.sh.
import assert from 'node:assert/strict';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

const positionId = sql(`select id from "Position" limit 1`);
const wib = (days = 0) => new Date(Date.now() + 7 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
let seq = 0;

async function person(admin, outlet, role = 'EMPLOYEE') {
  const tag = `${Date.now().toString(36)}t${seq++}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username: `mt.${tag}`, password: 'mt-pass-1234', role, nik: `T${tag}`, fullName: `Kru ${tag}`, phone: '0800', outletId: outlet.id, positionId, joinDate: '2025-01-01' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username: `mt.${tag}`, password: 'mt-pass-1234' } });
  return { id: r.body.id, token: login.body.accessToken };
}

const checks = [];

checks.push(['mutasi: terjadwal + SK lalu batal, langsung hari ini memindah cabang, jadwal dan kepala cabang, riwayat', async ({ admin }) => {
  const from = await createOutlet(admin);
  const to = await createOutlet(admin);
  const a = await person(admin, from);
  const sm = await person(admin, from, 'STORE_MANAGER');
  const url = `/employee-transfers/employee/${a.id}`;
  const post = (token, body) => http('POST', url, { token, body: { toOutletId: to.id, reason: 'Penguatan tim', ...body } });

  assert.equal((await post(sm.token, { effectiveDate: wib(1) })).status, 403, 'kepala cabang tidak boleh memutasi');
  assert.equal((await post(admin, { effectiveDate: wib(-1) })).status, 400, 'tanggal lampau');
  assert.equal((await post(admin, { effectiveDate: wib(1), toOutletId: from.id })).status, 400, 'cabang sama');
  assert.equal((await post(admin, { effectiveDate: wib(1), createDoc: true })).status, 400, 'SK tanpa penanda tangan');

  // Terjadwal besok dengan SK: belum pindah, SK tidak bisa diterapkan manual
  const later = await post(admin, { effectiveDate: wib(1), createDoc: true, signatoryName: 'Bang Uji', signatoryRole: 'Direktur' });
  assert.equal(later.status, 201, JSON.stringify(later.body));
  assert.equal(later.body.status, 'PENDING');
  assert.match(later.body.legalDoc.docNumber, /SK-MUT/);
  assert.equal(sql(`select "outletId" from "EmployeeProfile" where id='${a.id}'`), from.id);
  assert.equal((await post(admin, { effectiveDate: wib(2) })).status, 409, 'satu mutasi menunggu per karyawan');
  assert.equal((await http('POST', `/legal-docs/${later.body.legalDoc.id}/apply`, { token: admin })).status, 400);
  assert.equal((await http('DELETE', `/legal-docs/${later.body.legalDoc.id}`, { token: admin })).status, 400, 'SK mutasi yang menunggu tidak bisa dihapus');
  const cancel = await http('POST', `/employee-transfers/${later.body.id}/cancel`, { token: admin });
  assert.equal(cancel.status, 201, JSON.stringify(cancel.body));
  assert.equal(cancel.body.status, 'CANCELLED');
  assert.equal(sql(`select status from "LegalDocument" where id='${later.body.legalDoc.id}'`), 'CANCELLED');

  // Langsung hari ini: jadwal cabang lama tanpa absen dihapus, yang sudah ada absennya tetap; kepala cabang dilepas
  sql(`update "Outlet" set "managerId"='${a.id}' where id='${from.id}'`);
  const today = wib(0);
  const keep = sql(`insert into "ShiftSchedule"(id,"employeeId",date,"outletId") values (gen_random_uuid(),'${a.id}','${today}','${from.id}') returning id`).split('\n')[0];
  sql(`insert into "Attendance"(id,"employeeId","outletId","scheduleId",date,"clockInTime",status) values (gen_random_uuid(),'${a.id}','${from.id}','${keep}','${today}', now(), 'PRESENT')`);
  sql(`insert into "ShiftSchedule"(id,"employeeId",date,"outletId") values (gen_random_uuid(),'${a.id}','${wib(2)}','${from.id}')`);
  const now = await post(admin, { effectiveDate: today });
  assert.equal(now.status, 201, JSON.stringify(now.body));
  assert.equal(now.body.status, 'DONE');
  assert.equal(sql(`select "outletId" from "EmployeeProfile" where id='${a.id}'`), to.id);
  assert.equal(sql(`select coalesce("managerId",'') from "Outlet" where id='${from.id}'`), '');
  assert.equal(sql(`select count(*) from "ShiftSchedule" where "employeeId"='${a.id}' and "outletId"='${from.id}'`), '1', 'hanya jadwal yang sudah ada absennya tersisa');

  const hist = await http('GET', url, { token: admin });
  assert.equal(hist.status, 200, JSON.stringify(hist.body));
  assert.deepEqual(hist.body.map((t) => t.status), ['DONE', 'CANCELLED']);
  assert.equal(hist.body[0].fromOutlet.id, from.id);
  assert.equal((await http('GET', url, { token: a.token })).status, 403);
  assert.equal((await http('POST', `/employee-transfers/${now.body.id}/cancel`, { token: admin })).status, 400, 'yang sudah diterapkan tidak bisa dibatalkan');
}]);

const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
assert.equal(login.status, 201);
const ctx = { admin: login.body.accessToken };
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
