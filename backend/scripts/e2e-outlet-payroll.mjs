// Uji pengaturan gaji per cabang dan ringkasan "Hari ini" aplikasi kru.
// Jalankan seperti e2e-kiosk.mjs (E2E_API, E2E_ADMIN_USER, E2E_ADMIN_PASS, E2E_DATABASE_URL).
import assert from 'node:assert/strict';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

const positionId = sql(`select id from "Position" limit 1`);
let seq = 0;
const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

async function person(admin, outlet, role = 'EMPLOYEE') {
  const tag = `${Date.now().toString(36)}o${seq++}`;
  const username = `op.${tag}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username, password: 'op-pass-1234', role, nik: `O${tag}`, fullName: `Kru ${tag}`, phone: '0800', outletId: outlet.id, positionId, joinDate: '2025-01-01' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username, password: 'op-pass-1234' } });
  return { id: r.body.id, token: login.body.accessToken };
}

const checks = [];

checks.push(['gaji per cabang: cabang khusus memakai angkanya sendiri, cabang lain tetap Standar, bisa dikembalikan', async ({ admin, outlet, outlet2 }) => {
  const standard = (await http('GET', '/payroll/settings', { token: admin })).body;
  let a = (await http('GET', `/payroll/settings/outlets/${outlet.id}`, { token: admin })).body;
  assert.equal(a.custom, false);
  assert.equal(a.settings.basicSalaryRegular, standard.basicSalaryRegular);

  const crewA = await person(admin, outlet);
  const crewB = await person(admin, outlet2);
  const put = await http('PUT', `/payroll/settings/outlets/${outlet.id}`, { token: admin, body: { basicSalaryRegular: 2_000_000, kasbonMaxPercent: 40 } });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.deepEqual([put.body.custom, put.body.settings.basicSalaryRegular, put.body.settings.kasbonMaxPercent, put.body.settings.mealAllowancePerDay],
    [true, 2_000_000, 40, standard.mealAllowancePerDay], 'angka lain disalin dari Standar');

  assert.deepEqual((await http('GET', '/requests/kasbon/limit', { token: crewA.token })).body,
    { basicSalary: 2_000_000, percent: 40, maxAmount: 800_000 });
  assert.equal((await http('GET', '/requests/kasbon/limit', { token: crewB.token })).body.basicSalary, standard.basicSalaryRegular);
  const curA = (await http('GET', '/payroll/my/current', { token: crewA.token })).body;
  const curB = (await http('GET', '/payroll/my/current', { token: crewB.token })).body;
  assert.equal(curA.payslip.basicSalary, 2_000_000);
  assert.equal(curB.payslip.basicSalary, standard.basicSalaryRegular);

  // Standar berubah: cabang khusus tidak ikut, cabang standar ikut
  await http('PUT', '/payroll/settings', { token: admin, body: { mealAllowancePerDay: standard.mealAllowancePerDay + 5000 } });
  const ov = (await http('GET', '/payroll/settings/outlets', { token: admin })).body;
  const rowA = ov.outlets.find((o) => o.outletId === outlet.id);
  const rowB = ov.outlets.find((o) => o.outletId === outlet2.id);
  assert.deepEqual([rowA.custom, rowA.settings.mealAllowancePerDay, rowB.custom, rowB.settings.mealAllowancePerDay],
    [true, standard.mealAllowancePerDay, false, standard.mealAllowancePerDay + 5000]);
  await http('PUT', '/payroll/settings', { token: admin, body: { mealAllowancePerDay: standard.mealAllowancePerDay } });

  a = (await http('DELETE', `/payroll/settings/outlets/${outlet.id}`, { token: admin })).body;
  assert.deepEqual([a.custom, a.settings.basicSalaryRegular], [false, standard.basicSalaryRegular]);
  assert.equal((await http('GET', '/requests/kasbon/limit', { token: crewA.token })).body.percent, standard.kasbonMaxPercent);

  const sm = await person(admin, outlet, 'STORE_MANAGER');
  assert.equal((await http('GET', `/payroll/settings/outlets/${outlet.id}`, { token: sm.token })).status, 403);
  assert.equal((await http('PUT', `/payroll/settings/outlets/${outlet.id}`, { token: crewA.token, body: { kasbonMaxPercent: 100 } })).status, 403);
}]);

checks.push(['hari ini: jadwal (belum dibuat / libur / masuk), terlambat, istirahat berjalan', async ({ admin }) => {
  const outlet = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}HI`);
  const a = await person(admin, outlet);
  const b = await person(admin, outlet);
  let t = (await http('GET', '/attendance/today', { token: a.token })).body;
  assert.equal(t.schedule.scheduled, null, 'cabang belum menyusun jadwal hari ini');
  assert.match(t.schedule.workStart, /^\d{2}:\d{2}$/);
  assert.ok(['WEEKDAY', 'WEEKEND', 'HOLIDAY'].includes(t.schedule.dayType));
  assert.equal(t.schedule.breakLimitMins, 60);

  sql(`insert into "ShiftSchedule"(id,"employeeId",date) values (gen_random_uuid(),'${b.id}','${today}')`);
  t = (await http('GET', '/attendance/today', { token: a.token })).body;
  assert.equal(t.schedule.scheduled, false, 'rekan dijadwalkan, kru ini tidak: libur');
  t = (await http('GET', '/attendance/today', { token: b.token })).body;
  assert.equal(t.schedule.scheduled, true);
  assert.equal(new Date(t.schedule.workStartAt).getTime(), Date.parse(`${today}T${t.schedule.workStart}:00+07:00`));

  const attId = sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime",status,"lateMinutes",source) values (gen_random_uuid(),'${b.id}','${outlet.id}','${today}', now() - interval '3 hours','LATE',14,'TABLET') returning id`).split('\n')[0];
  sql(`insert into "AttendanceBreak"(id,"attendanceId","startBreak") values (gen_random_uuid(),'${attId}', now() - interval '20 minutes')`);
  t = (await http('GET', '/attendance/today', { token: b.token })).body;
  assert.deepEqual([t.attendance.lateMinutes, t.attendance.status, t.isOnBreak, t.attendance.breaks.length], [14, 'LATE', true, 1]);
}]);

checks.push(['tunjangan keluarga: Menikah mulai gajian kedua, masuk draf gaji dan gaji bersih', async ({ admin }) => {
  const outlet = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}TK`);
  const married = await person(admin, outlet);
  const single = await person(admin, outlet);
  const newcomer = await person(admin, outlet);
  sql(`update "EmployeeProfile" set "maritalStatus"='Menikah' where id in ('${married.id}','${newcomer.id}')`);
  sql(`update "EmployeeProfile" set "maritalStatus"='Belum menikah' where id='${single.id}'`);
  // Pendatang baru masuk hari ini: gajian pertama
  sql(`update "EmployeeProfile" set "joinDate"='${today}' where id='${newcomer.id}'`);
  const settings = (await http('GET', `/payroll/settings/outlets/${outlet.id}`, { token: admin })).body.settings;
  assert.equal(settings.familyAllowance, 200_000);

  const [year, month] = today.split('-').map(Number);
  const cur = (await http('GET', '/payroll/my/current', { token: married.token })).body;
  const g = await http('POST', '/payroll/generate', { token: admin, body: { outletId: outlet.id, year: cur.periodYear ?? year, month: cur.periodMonth ?? month } });
  assert.equal(g.status, 201, JSON.stringify(g.body));
  const by = Object.fromEntries(g.body.rows.map((r) => [r.employeeId, r]));
  assert.deepEqual([married, single, newcomer].map((p) => Number(by[p.id].familyAllowance)), [200_000, 0, 0]);
  const m = by[married.id];
  const parts = ['basicSalary', 'mealAllowance', 'tenureAllowance', 'familyAllowance', 'bonusIncentive'].reduce((n, k) => n + Number(m[k]), 0)
    - ['unpaidDeduction', 'latePenalty', 'kasbonDeduction'].reduce((n, k) => n + Number(m[k]), 0);
  assert.equal(Number(m.netSalary), Math.max(0, parts));

  // Nominal khusus cabang
  await http('PUT', `/payroll/settings/outlets/${outlet.id}`, { token: admin, body: { familyAllowance: 250_000 } });
  assert.equal((await http('GET', '/payroll/my/current', { token: married.token })).body.payslip.familyAllowance, 250_000);
  assert.equal((await http('GET', '/payroll/my/current', { token: single.token })).body.payslip.familyAllowance, 0);
}]);

const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
assert.equal(login.status, 201);
const ctx = { admin: login.body.accessToken };
const suffix = Date.now().toString(36).toUpperCase();
ctx.outlet = await createOutlet(ctx.admin, `${suffix}GA`);
ctx.outlet2 = await createOutlet(ctx.admin, `${suffix}GB`);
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
