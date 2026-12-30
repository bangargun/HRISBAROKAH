// Uji aturan istirahat: giliran (Supervisor dan kru off tidak dapat), tukar giliran antar kru,
// pengajuan off H-3, rekap istirahat yang bisa diubah HR, potongan terlambat istirahat di gaji.
// Jalankan lewat deploy/check.sh (E2E_API, E2E_ADMIN_USER, E2E_ADMIN_PASS, E2E_DATABASE_URL).
import assert from 'node:assert/strict';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

const positionId = sql(`select id from "Position" limit 1`);
const DAY = 86_400_000;
const wib = (ms = 0) => new Date(Date.now() + 7 * 3_600_000 + ms).toISOString().slice(0, 10);
const today = wib();
const tomorrow = wib(DAY);
let seq = 0;

async function person(admin, outlet, role = 'EMPLOYEE', name) {
  const tag = `${Date.now().toString(36)}b${seq++}`;
  const username = `br.${tag}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username, password: 'br-pass-1234', role, nik: `B${tag}`, fullName: name ?? `Kru ${tag}`, phone: '0800', outletId: outlet.id, positionId, joinDate: '2025-01-01' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username, password: 'br-pass-1234' } });
  return { id: r.body.id, token: login.body.accessToken };
}

async function rosterOutlet(admin, tag) {
  const outlet = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}${tag}`);
  const put = await http('PUT', `/outlets/${outlet.id}`, {
    token: admin,
    body: { breakWindowStart: '13:00', breakWindowEnd: '15:00', breakLimitMins: 60, breakRosterEnabled: true },
  });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  return outlet;
}
const schedule = (employeeId, date) => sql(`insert into "ShiftSchedule"(id,"employeeId",date) values (gen_random_uuid(),'${employeeId}','${date}')`);
const crewIn = (view) => view.slots.flatMap((s) => s.crew.map((c) => c.employeeId));

const checks = [];

checks.push(['giliran: Supervisor dan kru yang off/cuti disetujui tidak dapat giliran', async ({ admin }) => {
  const outlet = await rosterOutlet(admin, 'GA');
  const a = await person(admin, outlet);
  const b = await person(admin, outlet);
  const spv = await person(admin, outlet, 'AREA_MANAGER');
  const asst = await person(admin, outlet, 'ASST_SPV_SERVICE');
  for (const p of [a, b, spv, asst]) schedule(p.id, tomorrow);
  sql(`insert into "EmployeeRequest"(id,"employeeId",type,status,"startDate","endDate","totalDays",reason,"updatedAt") values (gen_random_uuid(),'${b.id}','OFF','APPROVED','${tomorrow}','${tomorrow}',1,'off',now())`);
  const v = (await http('GET', `/break-roster/${outlet.id}?date=${tomorrow}`, { token: admin })).body;
  const ids = crewIn(v);
  assert.ok(ids.includes(a.id) && ids.includes(asst.id), 'kru dan Asisten SPV dapat giliran');
  assert.ok(!ids.includes(spv.id), 'Supervisor tidak dapat giliran');
  assert.ok(!ids.includes(b.id), 'kru off tidak dapat giliran');
}]);

checks.push(['pengajuan off: H-1/H-2 ditolak, H-3 diterima; disetujui mengosongkan jadwal', async ({ admin }) => {
  const outlet = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}OF`);
  const a = await person(admin, outlet);
  const ask = (date) => http('POST', '/requests/general', { token: a.token, body: { type: 'OFF', startDate: date, endDate: date, reason: 'acara keluarga' } });
  for (const n of [1, 2]) {
    const r = await ask(wib(n * DAY));
    assert.equal(r.status, 400, `H-${n} ditolak`);
    assert.match(r.body.message, /H-3/);
  }
  const d3 = wib(3 * DAY);
  schedule(a.id, d3);
  const ok = await ask(d3);
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal((await http('PATCH', `/requests/${ok.body.id}/store-manager-review`, { token: admin, body: { action: 'APPROVE' } })).status, 200);
  assert.equal((await http('PATCH', `/requests/${ok.body.id}/hr-review`, { token: admin, body: { action: 'APPROVE' } })).status, 200);
  assert.equal(sql(`select count(*) from "ShiftSchedule" where "employeeId"='${a.id}' and date='${d3}'`), '0', 'jadwal hari off dikosongkan');
}]);

checks.push(['libur dari admin: langsung disetujui, tolak bentrok/hadir/gaji final, bisa dibatalkan', async ({ admin }) => {
  const outlet = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}LA`);
  const a = await person(admin, outlet);
  const add = (body, token = admin) => http('POST', '/requests/admin/leave', { token, body: { employeeId: a.id, reason: 'disepakati lewat telepon', ...body } });
  const balance = () => Number(sql(`select "leaveBalance" from "EmployeeProfile" where id='${a.id}'`));
  const scheduled = (d) => sql(`select count(*) from "ShiftSchedule" where "employeeId"='${a.id}' and date='${d}'`);
  for (const d of [today, tomorrow]) schedule(a.id, d);
  assert.equal((await add({ type: 'OFF', startDate: today }, a.token)).status, 403, 'kru ditolak');
  assert.equal((await add({ type: 'LEMBUR', startDate: today })).status, 400);
  assert.equal((await add({ type: 'SAKIT', startDate: today })).status, 400, 'jenis sakit wajib');
  const off = await add({ type: 'OFF', startDate: today, endDate: tomorrow });
  assert.equal(off.status, 201, JSON.stringify(off.body));
  assert.deepEqual([off.body.status, off.body.totalDays, scheduled(today), scheduled(tomorrow)], ['APPROVED', 2, '0', '0']);
  assert.equal((await add({ type: 'IZIN', startDate: tomorrow })).status, 409, 'bentrok dengan libur yang ada');

  const cancel = (id) => http('PATCH', `/requests/${id}/cancel-leave`, { token: admin });
  assert.equal((await cancel(off.body.id)).body.status, 'CANCELLED');
  assert.equal(scheduled(today), '1', 'hari ini dijadwalkan masuk lagi');
  assert.equal((await cancel(off.body.id)).status, 409, 'tidak bisa dibatalkan dua kali');

  sql(`update "EmployeeProfile" set "leaveBalance"=5 where id='${a.id}'`);
  assert.equal((await add({ type: 'CUTI_TAHUNAN', startDate: tomorrow, endDate: wib(9 * DAY) })).status, 400, 'kuota kurang');
  const cuti = await add({ type: 'CUTI_TAHUNAN', startDate: tomorrow, endDate: wib(2 * DAY) });
  assert.deepEqual([cuti.status, balance()], [201, 3]);
  assert.deepEqual([(await cancel(cuti.body.id)).status, balance()], [200, 5]);

  const past = wib(-2 * DAY);
  sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime",status,source) values (gen_random_uuid(),'${a.id}','${outlet.id}','${past}','${past}T01:00:00Z','PRESENT','TABLET')`);
  const worked = await add({ type: 'IZIN', startDate: wib(-3 * DAY), endDate: past });
  assert.equal(worked.status, 400);
  assert.match(worked.body.message, /tercatat hadir/);
}]);

checks.push(['tukar giliran antar kru: diajak, disetujui rekan, sesi bertukar', async ({ admin }) => {
  const outlet = await rosterOutlet(admin, 'TK');
  const a = await person(admin, outlet);
  const b = await person(admin, outlet);
  schedule(a.id, tomorrow);
  schedule(b.id, tomorrow);
  let v = (await http('GET', `/break-roster/${outlet.id}?date=${tomorrow}`, { token: admin })).body;
  const slotOf = (view, id) => view.slots.find((s) => s.crew.some((c) => c.employeeId === id))?.start;
  const [sa, sb] = [slotOf(v, a.id), slotOf(v, b.id)];
  assert.notEqual(sa, sb, 'dua kru dibagi ke dua sesi');

  const opts = (await http('GET', '/break-swaps', { token: a.token })).body;
  assert.ok(opts.days.find((d) => d.date === tomorrow).colleagues.some((c) => c.employeeId === b.id));
  const req = await http('POST', '/break-swaps', { token: a.token, body: { date: tomorrow, targetEmployeeId: b.id } });
  assert.equal(req.status, 201, JSON.stringify(req.body));
  assert.equal((await http('POST', '/break-swaps', { token: a.token, body: { date: tomorrow, targetEmployeeId: b.id } })).status, 409, 'satu ajakan menunggu per hari');
  const incoming = (await http('GET', '/break-swaps', { token: b.token })).body.incoming;
  assert.equal(incoming.length, 1);
  const res = await http('POST', `/break-swaps/${incoming[0].id}/respond`, { token: b.token, body: { accept: true } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  v = (await http('GET', `/break-roster/${outlet.id}?date=${tomorrow}`, { token: admin })).body;
  assert.deepEqual([slotOf(v, a.id), slotOf(v, b.id)], [sb, sa]);
  assert.equal((await http('POST', `/break-swaps/${incoming[0].id}/respond`, { token: b.token, body: { accept: true } })).status, 409, 'tidak bisa dijawab dua kali');
}]);

checks.push(['rekap istirahat: terlambat, toleransi, HR mengubah; potongan masuk gaji; Supervisor bebas potongan masuk', async ({ admin }) => {
  const outlet = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}RK`);
  sql(`update "Outlet" set "breakLimitMins"=60 where id='${outlet.id}'`);
  const a = await person(admin, outlet);
  const spv = await person(admin, outlet, 'ASST_SPV_PRODUCTION');
  const cur = (await http('GET', '/payroll/my/current', { token: a.token })).body;
  const { start } = cur.period;
  // Dua hari lalu dalam periode: masuk 08:00 WIB, istirahat 12:00 -> 13:12 (72 menit, telat 12 = 5 ditoleransi + 7 dipotong)
  const day = start > wib(-2 * DAY) ? start : wib(-2 * DAY);
  const attA = sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime","clockOutTime",status,"lateMinutes",source) values (gen_random_uuid(),'${a.id}','${outlet.id}','${day}','${day}T01:00:00Z','${day}T09:00:00Z','LATE',20,'TABLET') returning id`).split('\n')[0];
  const brk = sql(`insert into "AttendanceBreak"(id,"attendanceId","startBreak","endBreak","totalMinutes") values (gen_random_uuid(),'${attA}','${day}T05:00:00Z','${day}T06:12:00Z',72) returning id`).split('\n')[0];
  sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime","clockOutTime",status,"lateMinutes",source) values (gen_random_uuid(),'${spv.id}','${outlet.id}','${day}','${day}T01:00:00Z','${day}T09:00:00Z','LATE',20,'TABLET')`);
  sql(`update "PayrollSetting" set "latePenaltyPerMinute"=20000 where id='default'`); // per hari telat

  const q = `/break-recap?outletId=${outlet.id}&year=${cur.periodYear}&month=${cur.periodMonth}`;
  let recap = (await http('GET', q, { token: admin })).body;
  let row = recap.rows.find((r) => r.breakId === brk);
  assert.deepEqual([row.lateMinutes, row.tolerated, row.charged], [12, 5, 7]);
  assert.equal(recap.summary.find((s) => s.employeeId === a.id).penalty, 7000);
  // Ketepatan dan sisa toleransi periode
  const sa = recap.summary.find((s) => s.employeeId === a.id);
  assert.deepEqual([sa.breaks, sa.onTime, sa.avgMinutes, sa.toleranceLeft], [1, 0, 72, recap.rules.monthlyTolerance - 5]);

  let list = (await http('POST', '/payroll/generate', { token: admin, body: { outletId: outlet.id, year: cur.periodYear, month: cur.periodMonth } })).body;
  const rowOf = (p) => list.rows.find((r) => r.employeeId === p.id);
  assert.deepEqual([rowOf(a).breakLateMinutes, rowOf(a).breakLateCharged, Number(rowOf(a).breakLatePenalty)], [12, 7, 7000]);
  // Rincian istirahat per hari (Presensi Harian web dan riwayat HP) sama dengan gaji
  const expectDay = [12, 7, 7000, { start: '12:00', end: '13:12', minutes: 72 }];
  const dayOf = (bd) => [bd.lateMinutes, bd.charged, bd.penalty, bd.breaks[0]];
  const daily = (await http('GET', `/attendance/admin/daily-report?date=${day}&outletId=${outlet.id}`, { token: admin })).body;
  assert.deepEqual(dayOf(daily.find((r) => r.employeeId === a.id).breakDay), expectDay);
  const hist = (await http('GET', `/attendance/history?year=${day.slice(0, 4)}&month=${Number(day.slice(5, 7))}`, { token: a.token })).body;
  assert.deepEqual(dayOf(hist.find((r) => r.date.slice(0, 10) === day).breakDay), expectDay);
  // Telat masuk tanpa denda (cukup tanpa uang makan); Asisten SPV tetap dapat uang makan
  assert.deepEqual([Number(rowOf(a).latePenalty), Number(rowOf(spv).latePenalty), rowOf(spv).lateMinutes], [0, 0, 20], 'telat masuk tanpa denda');
  assert.deepEqual([rowOf(a).breakdown.mealDays, rowOf(spv).breakdown.mealDays], [rowOf(a).daysPresent - 1, rowOf(spv).daysPresent], 'hari telat tanpa uang makan, Asisten SPV tetap');

  // HR mengubah: kembali 09:03 (telat 3, ditoleransi) -> gaji mengikuti setelah hitung ulang
  const sm = await person(admin, outlet, 'STORE_MANAGER');
  assert.equal((await http('PUT', `/break-recap/${brk}`, { token: sm.token, body: { start: '12:00', end: '13:03', note: 'cek cctv' } })).status, 403, 'Kepala Cabang hanya melihat');
  assert.equal((await http('GET', q, { token: sm.token })).status, 200);
  assert.equal((await http('PUT', `/break-recap/${brk}`, { token: admin, body: { start: '12:00', end: '13:03', note: '' } })).status, 400, 'catatan wajib');
  const ed = await http('PUT', `/break-recap/${brk}`, { token: admin, body: { start: '12:00', end: '13:03', note: 'kembali 13:03, cek cctv' } });
  assert.equal(ed.status, 200, JSON.stringify(ed.body));
  recap = (await http('GET', q, { token: admin })).body;
  row = recap.rows.find((r) => r.breakId === brk);
  assert.deepEqual([row.start, row.end, row.lateMinutes, row.charged, row.edited.note], ['12:00', '13:03', 3, 0, 'kembali 13:03, cek cctv']);
  list = (await http('POST', '/payroll/generate', { token: admin, body: { outletId: outlet.id, year: cur.periodYear, month: cur.periodMonth } })).body;
  assert.equal(Number(rowOf(a).breakLatePenalty), 0);

  // Tambah istirahat yang lupa ditekan selesai: dihitung sampai pulang (16:00 WIB) -> 240 menit, telat 180
  const add = await http('POST', '/break-recap', { token: admin, body: { attendanceId: attA, start: '12:00', note: 'lupa tekan selesai' } });
  assert.equal(add.status, 201, JSON.stringify(add.body));
  recap = (await http('GET', q, { token: admin })).body;
  const open = recap.rows.find((r) => r.employeeId === a.id && r.end === null);
  assert.deepEqual([open.countedUntil, open.lateMinutes], ['16:00', 180]);
  assert.equal((await http('POST', '/break-recap', { token: admin, body: { attendanceId: attA, start: '14:00', note: 'dobel' } })).status, 400, 'masih ada istirahat terbuka');
  // PDF tab Istirahat: semua karyawan atau satu; hanya yang boleh melihat cabangnya
  const pdf = async (token, extra = '') => {
    const res = await fetch(`${process.env.E2E_API}${q.replace('?', '/recap.pdf?')}${extra}`, { headers: { Authorization: `Bearer ${token}` } });
    return [res.status, Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString()];
  };
  assert.deepEqual(await pdf(admin), [200, '%PDF-']);
  assert.deepEqual(await pdf(sm.token, `&employeeId=${a.id}`), [200, '%PDF-']);
  assert.equal((await pdf(admin, `&employeeId=${sm.id}`))[0], 404, 'belum punya istirahat');
  assert.equal((await pdf(a.token))[0], 403, 'kru tidak membuka rekap cabang');
  const stranger = await person(admin, await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}RL`), 'STORE_MANAGER');
  assert.equal((await pdf(stranger.token))[0], 403, 'kepala cabang lain');
  sql(`update "PayrollSetting" set "latePenaltyPerMinute"=0 where id='default'`);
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
