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
  assert.equal((await put(admin, [{ employeeId: a.id, date: d1, kind: 'HADIR' }])).status, 400, 'tanggal mulai belum diatur');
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
    assert.equal((await put(admin, [{ employeeId: a.id, date: start, kind: 'HADIR' }])).status, 400, 'tanggal mulai sudah otomatis');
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

    // Perkiraan gaji berjalan: hanya HR/Keuangan/Super Admin, tidak menyimpan draf
    const [y, m] = wib().split('-').map(Number);
    assert.equal((await http('GET', `/payroll/estimate?outletId=${outlet.id}&year=${y}&month=${m}`, { token: sm.token })).status, 403);
    const est = await http('GET', `/payroll/estimate?outletId=${outlet.id}&year=${y}&month=${m}`, { token: admin });
    assert.equal(est.status, 200, JSON.stringify(est.body));
    assert.equal(est.body.office, false);
    assert.ok(est.body.rows.some((r) => r.employeeId === a.id && r.net >= 0), 'kru cabang ada di perkiraan');
    assert.equal(Number(sql(`select count(*) from "Payroll" where "outletId"='${outlet.id}'`)), 0, 'perkiraan tidak menyimpan');

    // Kosongkan sel
    assert.equal((await put(admin, [{ employeeId: a.id, date: d3, kind: null }])).status, 200);
    assert.equal(await kindOf(d3), null);
  } finally {
    assert.equal((await http('PUT', '/attendance-manual/start', { token: admin, body: { date: null } })).status, 200);
  }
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
