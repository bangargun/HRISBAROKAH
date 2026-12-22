// Uji Kehadiran bulanan: status per hari mengikuti aturan gaji, koreksi kepala cabang menunggu HR,
// koreksi HR langsung berlaku. Jalankan lewat deploy/check.sh (E2E_API, E2E_ADMIN_USER, E2E_ADMIN_PASS).
import assert from 'node:assert/strict';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

const positionId = sql(`select id from "Position" limit 1`);
const wib = (ms = 0) => new Date(Date.now() + 7 * 3_600_000 + ms).toISOString().slice(0, 10);
const today = wib();
const yesterday = wib(-86_400_000);
let seq = 0;

async function person(admin, outlet, role = 'EMPLOYEE') {
  const tag = `${Date.now().toString(36)}m${seq++}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username: `am.${tag}`, password: 'am-pass-1234', role, nik: `M${tag}`, fullName: `Kru ${tag}`, phone: '0800', outletId: outlet.id, positionId, joinDate: '2025-01-01' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username: `am.${tag}`, password: 'am-pass-1234' } });
  return { id: r.body.id, token: login.body.accessToken };
}
const schedule = (employeeId, date) => sql(`insert into "ShiftSchedule"(id,"employeeId",date) values (gen_random_uuid(),'${employeeId}','${date}')`);

const checks = [];

checks.push(['kehadiran bulanan: status per hari, koreksi kepala cabang menunggu, koreksi HR langsung berlaku', async ({ admin }) => {
  const outlet = await createOutlet(admin);
  const a = await person(admin, outlet);
  const b = await person(admin, outlet);
  const sm = await person(admin, outlet, 'STORE_MANAGER');
  schedule(a.id, yesterday);
  schedule(a.id, today);
  sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime","lateMinutes") values (gen_random_uuid(),'${b.id}','${outlet.id}','${yesterday}', (now() at time zone 'utc') - interval '30 hours', 5)`);

  const month = (m) => http('GET', `/attendance/admin/monthly?outletId=${outlet.id}&month=${m}`, { token: admin });
  const cell = async (emp, date) => (await month(date.slice(0, 7))).body.employees.find((e) => e.id === emp.id).days[date];
  let res = await month(yesterday.slice(0, 7));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(res.body.days.includes(yesterday));
  assert.equal((await cell(a, yesterday)).kind, 'MANGKIR');
  if (today.slice(0, 7) === yesterday.slice(0, 7)) assert.equal((await cell(a, today)).kind, 'BELUM');
  const bCell = await cell(b, yesterday);
  assert.equal(bCell.kind, 'TELAT');
  assert.ok(bCell.attendance?.clockInTime);
  assert.equal((await month('2026-13')).status, 400);

  // Per periode gaji: tutup buku kemarin, jadi hari ini masuk periode berikutnya; tanpa bulan = periode berjalan
  sql(`update "Outlet" set "payrollCutoffDay"=${Math.min(28, Number(yesterday.slice(8)))} where id='${outlet.id}'`);
  const period = (path, m = '') => http('GET', `${path}?outletId=${outlet.id}&by=period${m}`, { token: admin });
  const running = (await period('/attendance/admin/monthly')).body;
  assert.ok(running.days.includes(today), 'periode berjalan memuat hari ini');
  assert.ok(running.days.length >= 28 && running.days.length <= 31);
  const same = (await period('/attendance/admin/monthly', `&month=${running.month}`)).body;
  assert.deepEqual(same.days, running.days);
  assert.equal((await period('/attendance/admin/monthly', '&month=2026-13')).status, 400);
  assert.equal((await period('/attendance-manual')).status, 200);

  // Kepala cabang: menunggu HR, sel tetap alpa dengan koreksi menunggu
  const smFix = await http('POST', '/attendance-corrections', { token: sm.token, body: { employeeId: a.id, date: yesterday, type: 'BOTH', clockIn: '08:00', clockOut: '16:00', reason: 'lupa absen' } });
  assert.equal(smFix.status, 201, JSON.stringify(smFix.body));
  assert.equal(smFix.body.status, 'PENDING');
  let aCell = await cell(a, yesterday);
  assert.deepEqual([aCell.kind, aCell.correction?.status], ['MANGKIR', 'PENDING']);
  const smView = await http('GET', `/attendance/admin/monthly?month=${yesterday.slice(0, 7)}`, { token: sm.token });
  assert.equal(smView.status, 200, 'kepala cabang melihat cabangnya sendiri');
  assert.ok(smView.body.employees.some((e) => e.id === a.id));
  assert.equal((await http('GET', `/attendance/admin/monthly?month=${yesterday.slice(0, 7)}`, { token: a.token })).status, 403);

  const ok = await http('POST', `/attendance-corrections/${smFix.body.id}/decision`, { token: admin, body: { decision: 'APPROVED' } });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  aCell = await cell(a, yesterday);
  assert.ok(['HADIR', 'TELAT'].includes(aCell.kind), aCell.kind);
  assert.equal(aCell.correction.status, 'APPROVED');

  // HR: langsung berlaku
  const hrFix = await http('POST', '/attendance-corrections', { token: admin, body: { employeeId: b.id, date: yesterday, type: 'CLOCK_OUT', clockOut: '17:00', reason: 'lupa absen pulang' } });
  assert.equal(hrFix.status, 201, JSON.stringify(hrFix.body));
  assert.equal(hrFix.body.status, 'APPROVED');
  assert.ok((await cell(b, yesterday)).attendance.clockOutTime, 'jam pulang langsung tercatat');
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
