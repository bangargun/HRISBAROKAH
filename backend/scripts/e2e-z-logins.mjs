// Uji nomor induk (BKN + tahun bergabung + urut), login dengan nomor induk, dan reset login massal Super Admin.
// Nama berawalan "z" agar jalan paling akhir: reset massal mengganti password semua akun selain Super Admin.
import assert from 'node:assert/strict';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

const positionId = sql(`select id from "Position" limit 1`);
let seq = 0;
async function person(admin, outlet, joinDate, role = 'EMPLOYEE') {
  const tag = `${Date.now().toString(36)}n${seq++}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username: `ni.${tag}`, password: 'ni-pass-1234', role, nik: `N${tag}`, fullName: `Kru ${tag}`, phone: '0800', outletId: outlet.id, positionId, joinDate },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { id: r.body.id, username: `ni.${tag}`, employeeNo: sql(`select "employeeNo" from "EmployeeProfile" where id='${r.body.id}'`) };
}
const login = (username, password) => http('POST', '/auth/login', { body: { username, password } });

const checks = [];

checks.push(['nomor induk: otomatis per tahun bergabung, login dengan nomor induk; reset massal hanya Super Admin, semua akun lain jadi 123456 dan keluar', async ({ admin }) => {
  const outlet = await createOutlet(admin);
  // Tahun 2019 tidak dipakai uji lain: urutan bisa diperiksa pasti
  sql(`update "EmployeeProfile" set "employeeNo"=null where "employeeNo" like 'BKN19%'`);
  const a = await person(admin, outlet, '2019-03-01');
  const b = await person(admin, outlet, '2019-01-01');
  assert.deepEqual([a.employeeNo, b.employeeNo], ['BKN19001', 'BKN19002'], 'urut sesuai waktu didaftarkan');
  const byNo = await login('bkn19001', 'ni-pass-1234');
  assert.equal(byNo.status, 201, 'login dengan nomor induk (huruf kecil juga)');
  assert.equal((await login(a.username, 'ni-pass-1234')).status, 201, 'username lama tetap bisa');

  const hr = await person(admin, outlet, '2019-05-01', 'HR_ADMIN');
  const hrToken = (await login(hr.username, 'ni-pass-1234')).body.accessToken;
  assert.equal((await http('POST', '/employees/issue-logins', { token: hrToken, body: { newPassword: '123456' } })).status, 403, 'HR tidak boleh');

  // Karyawan lama tanpa nomor induk mendapat nomor saat reset, urut tanggal bergabung
  sql(`update "EmployeeProfile" set "employeeNo"=null where id in ('${a.id}','${b.id}')`);
  sql(`update "EmployeeProfile" set "employeeNo"=null where id='${hr.id}'`);
  // Token yang terbit di detik yang sama dengan reset tetap berlaku (jwt.strategy): beri jeda
  await new Promise((res) => setTimeout(res, 1100));
  const r = await http('POST', '/employees/issue-logins', { token: admin, body: { newPassword: '123456' } });
  assert.equal(r.status, 200, JSON.stringify(r.body).slice(0, 300));
  const no = (id) => sql(`select "employeeNo" from "EmployeeProfile" where id='${id}'`);
  assert.deepEqual([no(b.id), no(a.id), no(hr.id)], ['BKN19001', 'BKN19002', 'BKN19003'], 'diisi urut tanggal bergabung');
  const row = r.body.find((x) => x.employeeNo === 'BKN19001');
  assert.equal(row.outlet, sql(`select name from "Outlet" where id='${outlet.id}'`));
  assert.equal(row.username, b.username);
  assert.ok(r.body.every((x) => /^BKN\d{5}$/.test(x.employeeNo)), 'semua baris punya nomor induk');

  // Password awal: tidak ada sesi sebelum password baru dibuat
  const initial = (newPassword) => http('POST', '/auth/login', { body: { username: 'BKN19001', password: '123456', newPassword } });
  const asked = await initial();
  assert.deepEqual([asked.status, asked.body.mustChangePassword, asked.body.accessToken], [403, true, undefined]);
  assert.equal((await initial('123456')).status, 400, 'password awal tidak boleh dipakai lagi');
  assert.equal((await initial('abc')).status, 400, 'terlalu pendek');
  const changed = await initial('baru-pass-77');
  assert.equal(changed.status, 201, JSON.stringify(changed.body));
  assert.equal((await http('GET', '/auth/me', { token: changed.body.accessToken })).status, 200, 'langsung masuk');
  assert.equal((await login('BKN19001', '123456')).status, 401, 'password awal tidak berlaku lagi');
  assert.equal((await login('BKN19001', 'baru-pass-77')).status, 201);
  assert.equal((await http('POST', '/auth/change-password', { token: changed.body.accessToken, body: { oldPassword: 'baru-pass-77', newPassword: '123456' } })).status, 400);
  assert.equal((await login(a.username, 'ni-pass-1234')).status, 401, 'password lama tidak berlaku');
  assert.equal((await http('GET', '/auth/me', { token: byNo.body.accessToken })).status, 401, 'sesi lama keluar');
  assert.equal((await login(process.env.E2E_ADMIN_USER, process.env.E2E_ADMIN_PASS)).status, 201, 'Super Admin tidak direset');
}]);

checks.push(['login: 10 kali salah untuk satu akun ditahan sementara, lewat username atau nomor induk; akun lain tetap bisa', async ({ admin }) => {
  const outlet = await createOutlet(admin);
  const a = await person(admin, outlet, '2018-01-01');
  const b = await person(admin, outlet, '2018-01-01');
  // Yang benar tidak menghabiskan jatah
  for (let i = 0; i < 12; i++) assert.equal((await login(b.username, 'ni-pass-1234')).status, 201);
  for (let i = 0; i < 10; i++) assert.equal((await login(i % 2 ? a.username : a.employeeNo, 'salah-1234')).status, 401);
  const blocked = await login(a.username, 'ni-pass-1234');
  assert.equal(blocked.status, 429, 'password benar pun ditahan');
  assert.match(blocked.body.message, /Terlalu banyak/);
  assert.equal((await login(b.username, 'ni-pass-1234')).status, 201);
  // Nama yang tidak ada ditahan dengan cara sama, agar tidak membocorkan nama mana yang terdaftar
  for (let i = 0; i < 10; i++) assert.equal((await login('tidak.ada', 'salah-1234')).status, 401);
  assert.equal((await login('tidak.ada', 'salah-1234')).status, 429);
}]);

const first = await login(process.env.E2E_ADMIN_USER, process.env.E2E_ADMIN_PASS);
assert.equal(first.status, 201);
const ctx = { admin: first.body.accessToken };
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
