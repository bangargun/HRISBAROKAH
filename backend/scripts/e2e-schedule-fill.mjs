// Uji jadwal otomatis (semua kru resto dianggap masuk sampai akhir periode gaji, kecuali ada
// pengajuan disetujui) dan off hanya lewat pengajuan. Jalankan lewat deploy/check.sh.
import assert from 'node:assert/strict';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

const positionId = sql(`select id from "Position" limit 1`);
const DAY = 86_400_000;
const wib = (ms = 0) => new Date(Date.now() + 7 * 3_600_000 + ms).toISOString().slice(0, 10);
const today = wib();
let seq = 0;

async function person(admin, outlet) {
  const tag = `${Date.now().toString(36)}f${seq++}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username: `sf.${tag}`, password: 'sf-pass-1234', role: 'EMPLOYEE', nik: `F${tag}`, fullName: `Kru ${tag}`, phone: '0800', outletId: outlet.id, positionId, joinDate: '2025-01-01' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { id: r.body.id };
}
const days = (id) => sql(`select string_agg(date::text, ',' order by date) from "ShiftSchedule" where "employeeId"='${id}'`).split(',').filter(Boolean);

const checks = [];

checks.push(['jadwal otomatis: kru resto masuk tiap hari s.d. akhir periode, kecuali pengajuan disetujui; off hanya lewat pengajuan', async ({ admin }) => {
  const outlet = await createOutlet(admin);
  const office = await createOutlet(admin);
  sql(`update "Outlet" set kind='KANTOR' where id='${office.id}'`);
  // Tanggal tutup buku 10 hari lagi (dibatasi 28) agar periode pasti melewati lusa
  const cutoff = Math.min(28, Number(wib(10 * DAY).slice(8)));
  sql(`update "Outlet" set "payrollCutoffDay"=${cutoff} where id='${outlet.id}'`);
  const a = await person(admin, outlet);
  const b = await person(admin, outlet);
  const c = await person(admin, office);
  const tomorrow = wib(DAY);
  const later = wib(2 * DAY);
  sql(`insert into "EmployeeRequest"(id,"employeeId",type,status,"startDate","endDate",reason,"updatedAt") values (gen_random_uuid(),'${b.id}','OFF','APPROVED','${later}T00:00:00+07:00','${later}T00:00:00+07:00','off',now())`);

  const fill = await http('POST', '/schedules/fill', { token: admin, body: { outletId: outlet.id } });
  assert.equal(fill.status, 201, JSON.stringify(fill.body));
  assert.ok(fill.body.created > 0);
  const aDays = days(a.id);
  assert.equal(aDays[0], tomorrow, 'mulai besok, tidak mundur');
  assert.ok(aDays.includes(later));
  assert.equal(aDays.length, new Set(aDays).size);
  assert.ok(days(b.id).includes(tomorrow));
  assert.ok(!days(b.id).includes(later), 'off disetujui tidak dijadwalkan');
  assert.deepEqual(days(c.id), [], 'cabang kantor tidak diisi');
  assert.equal((await http('POST', '/schedules/fill', { token: admin, body: { outletId: office.id } })).body.created, 0);
  assert.equal((await http('POST', '/schedules/fill', { token: admin, body: { outletId: outlet.id } })).body.created, 0, 'aman diulang');

  const off = await http('PUT', '/schedules', { token: admin, body: { entries: [{ employeeId: a.id, date: tomorrow, working: false }] } });
  assert.equal(off.status, 400, JSON.stringify(off.body));
  assert.ok(days(a.id).includes(tomorrow));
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
