// Uji tanggal mulai hitung absensi otomatis + isian manual harian
// (docs/superpowers/specs/2026-12-14-attendance-start-manual-design.md). Jalankan lewat deploy/check.sh.
import assert from 'node:assert/strict';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

const positionId = sql(`select id from "Position" limit 1`);
const wib = (days = 0) => new Date(Date.now() + 7 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
let seq = 0;

async function person(admin, outlet, role = 'EMPLOYEE') {
  const tag = `${Date.now().toString(36)}q${seq++}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username: `mq.${tag}`, password: 'mq-pass-1234', role, nik: `Q${tag}`, fullName: `Kru ${tag}`, phone: '0800', outletId: outlet.id, positionId, joinDate: '2025-01-01' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username: `mq.${tag}`, password: 'mq-pass-1234' } });
  return { id: r.body.id, token: login.body.accessToken };
}

const checks = [];

checks.push(['isian manual: hanya sebelum tanggal mulai, dihitung di Kehadiran dan Dashboard, hak akses', async ({ admin }) => {
  const outlet = await createOutlet(admin);
  const other = await createOutlet(admin);
  const a = await person(admin, outlet);
  const sm = await person(admin, outlet, 'STORE_MANAGER');
  const stranger = await person(admin, other);
  const start = wib(-1);
  const [d1, d2, d3, d4] = [wib(-5), wib(-4), wib(-3), wib(-2)];
  // Data otomatis lama sebelum tanggal mulai harus diabaikan: jadwal tanpa absen (bukan alpa) dan absen telat
  sql(`insert into "ShiftSchedule"(id,"employeeId",date) values (gen_random_uuid(),'${a.id}','${d1}'),(gen_random_uuid(),'${a.id}','${d4}')`);
  sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime","lateMinutes",status) values (gen_random_uuid(),'${a.id}','${outlet.id}','${d4}', now() - interval '2 days', 40, 'LATE')`);

  const put = (token, entries) => http('PUT', '/attendance-manual', { token, body: { outletId: outlet.id, entries } });
  assert.equal((await put(admin, [{ employeeId: a.id, date: d1, kind: 'HADIR' }])).status, 400, 'tanpa tanggal mulai wajib beralasan');
  assert.equal((await http('PUT', '/attendance-manual/start', { token: sm.token, body: { date: start } })).status, 403);
  const set = await http('PUT', '/attendance-manual/start', { token: admin, body: { date: start } });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  try {
    assert.equal((await http('GET', '/attendance-manual/start', { token: sm.token })).body.autoStart, start);
    const entries = [
      { employeeId: a.id, date: d1, kind: 'HADIR' },
      { employeeId: a.id, date: d2, kind: 'TELAT', lateMinutes: 15 },
      { employeeId: a.id, date: d3, kind: 'ALPA' },
    ];
    assert.equal((await put(sm.token, entries)).status, 403, 'kepala cabang hanya melihat');
    assert.equal((await put(admin, [{ employeeId: a.id, date: start, kind: 'HADIR' }])).status, 400, 'sejak tanggal mulai wajib beralasan');
    assert.equal((await put(admin, [{ employeeId: a.id, date: wib(), kind: 'HADIR', reason: 'ADMIN' }])).status, 400, 'hari ini belum bisa diisi');
    assert.equal((await put(admin, [{ employeeId: a.id, date: start, kind: 'HADIR', reason: 'LAIN' }])).status, 400, 'alasan tidak dikenal');
    assert.equal((await put(admin, [{ employeeId: a.id, date: d2, kind: 'TELAT' }])).status, 400, 'telat tanpa menit');
    assert.equal((await put(admin, [{ employeeId: stranger.id, date: d1, kind: 'HADIR' }])).status, 400, 'karyawan cabang lain');
    const ok = await put(admin, entries);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));

    const grid = await http('GET', `/attendance-manual?outletId=${outlet.id}&month=${d1.slice(0, 7)}`, { token: sm.token });
    assert.equal(grid.status, 200, JSON.stringify(grid.body));
    assert.ok(grid.body.days.every((d) => d < start));
    assert.ok(grid.body.entries.some((x) => x.employeeId === a.id && x.date === d2 && x.kind === 'TELAT' && x.lateMinutes === 15) || d2.slice(0, 7) !== d1.slice(0, 7));
    assert.equal((await http('GET', `/attendance-manual?outletId=${outlet.id}`, { token: a.token })).status, 403);

    const kindOf = async (date) => {
      const r = await http('GET', `/attendance/admin/monthly?outletId=${outlet.id}&month=${date.slice(0, 7)}`, { token: admin });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      return r.body.employees.find((e) => e.id === a.id).days[date].kind;
    };
    assert.deepEqual([await kindOf(d1), await kindOf(d2), await kindOf(d3), await kindOf(d4)], ['HADIR', 'TELAT', 'MANGKIR', null]);

    const dash = await http('GET', `/dashboard?from=${d1}&to=${d4}&outletId=${outlet.id}`, { token: admin });
    assert.equal(dash.status, 200, JSON.stringify(dash.body));
    const day = (d) => dash.body.daily.find((x) => x.date === d);
    assert.deepEqual([day(d1).present, day(d2).late, day(d3).absent, day(d4).present + day(d4).late + day(d4).absent], [1, 1, 1, 0]);

    // Jam istirahat: berpasangan, hanya Hadir/Telat; tersimpan dan ikut di grid
    assert.equal((await put(admin, [{ employeeId: a.id, date: d1, kind: 'HADIR', breakStart: '14:00' }])).status, 400, 'jam selesai kosong');
    assert.equal((await put(admin, [{ employeeId: a.id, date: d1, kind: 'HADIR', breakStart: '14:00', breakEnd: '14:00' }])).status, 400, 'jam sama');
    assert.equal((await put(admin, [{ employeeId: a.id, date: d3, kind: 'ALPA', breakStart: '14:00', breakEnd: '15:00' }])).status, 400, 'alpa tanpa istirahat');
    assert.equal((await put(admin, [{ employeeId: a.id, date: d1, kind: 'HADIR', breakStart: '25:00', breakEnd: '15:00' }])).status, 400, 'jam tidak valid');
    const withBreak = await put(admin, [{ employeeId: a.id, date: d1, kind: 'HADIR', breakStart: '23:30', breakEnd: '00:45' }]);
    assert.equal(withBreak.status, 200, JSON.stringify(withBreak.body));
    const g2 = await http('GET', `/attendance-manual?outletId=${outlet.id}&month=${d1.slice(0, 7)}`, { token: admin });
    const e1 = g2.body.entries.find((x) => x.employeeId === a.id && x.date === d1);
    assert.deepEqual([e1.breakStart, e1.breakEnd], ['23:30', '00:45']);

    // Rekap gaji berjalan: draf dibuat otomatis saat dibuka; Supervisor hanya melihat; denda stok bertahan
    const [y, m] = wib().split('-').map(Number);
    const q = `outletId=${outlet.id}&year=${y}&month=${m}`;
    assert.equal((await http('GET', `/payroll?${q}`, { token: sm.token })).status, 403, 'kepala cabang tidak melihat gaji');
    const list = await http('GET', `/payroll?${q}`, { token: admin });
    assert.equal(list.status, 200, JSON.stringify(list.body));
    const mine = list.body.rows.find((r) => r.employee.id === a.id);
    assert.ok(mine && mine.status === 'DRAFT', 'draf berjalan dibuat otomatis');
    assert.ok(mine.breakdown && 'mealDays' in mine.breakdown && 'dailyRate' in mine.breakdown, 'rincian gaji harian dan uang makan');
    const spv = await person(admin, outlet, 'AREA_MANAGER');
    assert.equal((await http('GET', `/payroll?${q}`, { token: spv.token })).status, 200, 'supervisor melihat');
    const adjBody = { serviceCharge: 0, otherEarning: 0, sanctionDeduction: 0, bpjsKesehatan: 0, bpjsKetenagakerjaan: 0, otherDeduction: 0, stockFineDeduction: 15000, adjustmentNote: 'stok ayam kurang' };
    assert.equal((await http('PUT', `/payroll/${mine.id}/adjustments`, { token: spv.token, body: adjBody })).status, 403, 'supervisor tidak mengubah');
    assert.equal((await http('POST', '/payroll/generate', { token: spv.token, body: { outletId: outlet.id, year: y, month: m } })).status, 403);
    const adj = await http('PUT', `/payroll/${mine.id}/adjustments`, { token: admin, body: adjBody });
    assert.equal(adj.status, 200, JSON.stringify(adj.body));
    const regen = await http('POST', '/payroll/generate', { token: admin, body: { outletId: outlet.id, year: y, month: m } });
    assert.equal(regen.status, 201, JSON.stringify(regen.body));
    assert.equal(Number(regen.body.rows.find((r) => r.employee.id === a.id).stockFineDeduction), 15000, 'denda stok bertahan saat dihitung ulang');
    const mineLogin = await http('GET', '/payroll/my/current', { token: a.token });
    assert.equal(mineLogin.status, 200, JSON.stringify(mineLogin.body));
    assert.equal(Number(mineLogin.body.payslip.stockFineDeduction), 15000, 'kru melihat denda stok di gaji berjalan');
    sql(`delete from "Payroll" where "outletId"='${outlet.id}'`);

    // Isian beralasan menggantikan absen otomatis (telat, istirahat 5 jam) sesudah tanggal mulai, lalu dikembalikan
    sql(`insert into "ShiftSchedule"(id,"employeeId",date) values (gen_random_uuid(),'${a.id}','${start}')`);
    sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime","clockOutTime","lateMinutes",status) values ('${a.id}','${a.id}','${outlet.id}','${start}', '${start} 05:00', '${start} 14:00', 40, 'LATE')`);
    sql(`insert into "AttendanceBreak"(id,"attendanceId","startBreak","endBreak") values (gen_random_uuid(),'${a.id}','${start} 06:00','${start} 11:00')`);
    assert.equal(await kindOf(start), 'TELAT');
    const [py, pm] = start.split('-').map(Number);
    const breaks = async () =>
      (await http('GET', `/break-recap?outletId=${outlet.id}&year=${py}&month=${pm}`, { token: admin })).body.rows.filter((r) => r.date === start).map((r) => [r.manual, r.minutes]);
    assert.deepEqual(await breaks(), [[false, 300]]);
    const fix = await put(admin, [{ employeeId: a.id, date: start, kind: 'HADIR', clockIn: '09:55', clockOut: '18:00', breakStart: '13:00', breakEnd: '13:30', reason: 'APLIKASI_BELUM_UPDATE' }]);
    assert.equal(fix.status, 200, JSON.stringify(fix.body));
    assert.equal(await kindOf(start), 'HADIR');
    assert.deepEqual(await breaks(), [[true, 30]], 'istirahat otomatis diganti');
    const dayView = (await http('GET', `/attendance-manual/day?date=${start}&outletId=${outlet.id}`, { token: admin })).body.entries[0];
    assert.deepEqual([dayView.reason, dayView.clockIn, dayView.breakDay.breaks.length], ['APLIKASI_BELUM_UPDATE', '09:55', 1]);
    assert.equal((await put(admin, [{ employeeId: a.id, date: start, kind: null }])).status, 200);
    assert.equal(await kindOf(start), 'TELAT', 'kembali ke absen');

    // Kosongkan sel
    assert.equal((await put(admin, [{ employeeId: a.id, date: d3, kind: null }])).status, 200);
    assert.equal(await kindOf(d3), null);
  } finally {
    assert.equal((await http('PUT', '/attendance-manual/start', { token: admin, body: { date: null } })).status, 200);
  }
}]);

checks.push(['hari ini: HR mengubah jam masuk, istirahat, pulang; yang tidak diubah tetap; data yang baru berubah tidak tertimpa', async ({ admin }) => {
  // Jam uji mundur sampai 50 menit dari sekarang; sesaat setelah tengah malam belum ada jam yang bisa dipakai
  const clock = (min) => new Date(Date.now() + 7 * 3_600_000 - min * 60_000).toISOString().slice(11, 16);
  if (clock(0) < '01:00') return;
  const outlet = await createOutlet(admin);
  const a = await person(admin, outlet);
  const fresh = await person(admin, outlet);
  const sm = await person(admin, outlet, 'STORE_MANAGER');
  sql(`update "Outlet" set ${['weekday', 'weekend', 'holiday'].map((d) => `"${d}WorkStart"='00:00', "${d}WorkEnd"='23:59'`).join(', ')} where id='${outlet.id}'`);
  sql(`insert into "ShiftSchedule"(id,"employeeId",date) values (gen_random_uuid(),'${a.id}','${wib()}')`);
  sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime",notes) values ('${a.id}','${a.id}','${outlet.id}','${wib()}','${new Date(Date.now() - 20 * 60_000).toISOString()}','catatan lama')`);
  const row = async (e) => (await http('GET', `/attendance/admin/daily-report?date=${wib()}&outletId=${outlet.id}`, { token: admin })).body.find((r) => r.employeeId === e.id);
  const put = (e, body, token = admin) => http('PUT', '/attendance-manual/today', { token, body: { employeeId: e.id, date: wib(), breaks: [], reason: 'dicek CCTV', ...body } });

  assert.equal((await put(a, { clockIn: clock(50) }, sm.token)).status, 403, 'kepala cabang tidak mengubah');
  assert.equal((await put(a, { clockIn: clock(50), date: wib(-1) })).status, 400, 'hanya hari ini');
  assert.equal((await put(a, { clockIn: clock(50), clockOut: clock(51) })).status, 400, 'pulang sebelum masuk');
  assert.equal((await put(a, { clockIn: clock(50), reason: ' ' })).status, 400, 'wajib beralasan');
  if (clock(-5) > clock(0)) assert.equal((await put(a, { clockIn: clock(-5) })).status, 400, 'jam belum lewat');

  const before = await row(a);
  const first = await put(a, { clockIn: clock(50), breaks: [{ start: clock(40), end: clock(30) }] });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  let r = await row(a);
  assert.ok(new Date(r.clockInTime) < new Date(before.clockInTime));
  assert.ok(r.lateMinutes > 0 && r.lateMinutes !== before.lateMinutes, 'telat dihitung ulang');
  assert.equal(r.clockOutTime, null, 'belum pulang tetap belum pulang');
  assert.ok(r.notes.startsWith('catatan lama | Koreksi presensi oleh '), r.notes);
  assert.deepEqual([r.breaks.length, r.breaks[0].totalMinutes], [1, 10]);

  const [oldIn, oldStart] = [r.clockInTime, r.breaks[0].startBreak];
  const same = { id: r.breaks[0].id, start: new Date(Date.parse(oldStart) + 7 * 3_600_000).toISOString().slice(11, 16), end: new Date(Date.parse(r.breaks[0].endBreak) + 7 * 3_600_000).toISOString().slice(11, 16) };
  const inAt = new Date(Date.parse(oldIn) + 7 * 3_600_000).toISOString().slice(11, 16);
  assert.equal((await put(a, { clockIn: inAt })).status, 409, 'istirahat yang tidak ikut dikirim tidak hilang');
  assert.equal((await put(a, { clockIn: inAt, breaks: [{ ...same, end: null }] })).status, 409, 'jam kembali tidak terhapus');
  assert.equal((await put(a, { clockIn: inAt, breaks: [same, { start: clock(35), end: clock(25) }] })).status, 400, 'istirahat bertumpuk');
  assert.equal((await put(a, { clockIn: inAt, clockOut: clock(5), breaks: [same, { start: clock(20) }] })).status, 400, 'pulang saat masih istirahat');
  const out = await put(a, { clockIn: inAt, clockOut: clock(5), breaks: [same, { start: clock(20), end: clock(10) }] });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  r = await row(a);
  assert.deepEqual([r.clockInTime, r.breaks.length], [oldIn, 2]);
  assert.ok(r.clockOutTime);
  assert.equal((await put(a, { clockIn: inAt, breaks: r.breaks.map((b, i) => (i ? { id: b.id, start: clock(20), end: clock(10) } : same)) })).status, 409, 'jam pulang tidak terhapus');

  // Belum absen sama sekali: dibuatkan
  assert.equal((await put(fresh, { clockIn: clock(30) })).status, 200);
  assert.ok((await row(fresh)).clockInTime);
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
