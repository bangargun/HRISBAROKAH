// Uji formulir data karyawan lewat link publik: kode link, isian, antrean HR, terima / tolak.
// Jalankan seperti e2e-kiosk.mjs (E2E_API, E2E_ADMIN_USER, E2E_ADMIN_PASS, E2E_DATABASE_URL).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createOutlet, freshIp, http, sql } from './e2e-kiosk.mjs';

const API = process.env.E2E_API;
const FACE = readFileSync(new URL('../test/fixtures/face-a.jpg', import.meta.url)).toString('base64');
const [POS1, POS2] = sql(`select id from "Position" order by title`).split('\n');
assert.ok(POS1 && POS2, 'butuh minimal 2 jabatan dari seed');

let seq = 0;
// NIK 16 digit unik per jalan uji
const nik16 = () => `${Date.now()}${String(seq++).padStart(3, '0')}`.slice(-16).padStart(16, '3');
const form = (code, outletId, over = {}) => ({
  code,
  fullName: 'Siti Formulir',
  nik: nik16(),
  birthPlace: 'Bekasi',
  birthDate: '1998-03-12',
  gender: 'Perempuan',
  religion: 'Islam',
  maritalStatus: 'Belum menikah',
  dependents: 0,
  phone: '0812-3456-7890',
  email: null,
  address: 'Jl. Kenanga No. 5, Bekasi',
  domicileAddress: 'Jl. Kenanga No. 5, Bekasi',
  emergencyName: 'Ibu Siti',
  emergencyRelation: 'Orang tua',
  emergencyPhone: '081298765432',
  outletId,
  positionId: POS1,
  joinDate: '2026-11-01',
  bankName: 'BRI',
  bankAccountNumber: '0123 4567 8901',
  bankAccountHolder: 'Siti Formulir',
  selfie: `data:image/jpeg;base64,${FACE}`,
  consent: true,
  ...over,
});
const submit = (body, ip = freshIp()) => http('POST', '/registration', { body, headers: ip });
const pendingOf = async (admin, nik) =>
  (await http('GET', '/registrations?status=PENDING', { token: admin })).body.filter((r) => r.nik === nik);

const checks = [];

checks.push(['link: kode sama untuk semua HR, kode salah ditolak, ganti link mematikan yang lama', async (ctx) => {
  const a = await http('GET', '/registrations/link', { token: ctx.admin });
  const b = await http('GET', '/registrations/link', { token: ctx.admin });
  assert.equal(a.status, 200);
  assert.match(a.body.code, /^[A-Za-z0-9]{24}$/);
  assert.equal(a.body.code, b.body.code);
  const bad = await http('GET', '/registration/form?k=xxxxxxxxxxxxxxxxxxxxxxxx');
  assert.equal(bad.status, 404);
  assert.equal((await http('GET', '/registration/form')).status, 404);
  const ok = await http('GET', `/registration/form?k=${a.body.code}`);
  assert.equal(ok.status, 200);
  assert.ok(ok.body.outlets.some((o) => o.id === ctx.outlet.id));
  assert.deepEqual(Object.keys(ok.body.outlets[0]).sort(), ['id', 'name'], 'hanya nama cabang');
  assert.ok(ok.body.positions.length >= 2);

  const rotated = await http('POST', '/registrations/link/rotate', { token: ctx.admin });
  assert.notEqual(rotated.body.code, a.body.code);
  assert.equal((await http('GET', `/registration/form?k=${a.body.code}`)).status, 404, 'link lama mati');
  assert.equal((await submit(form(a.body.code, ctx.outlet.id))).status, 404);
  ctx.code = rotated.body.code;
}]);

checks.push(['isian: wajib dan format diperiksa, field tak dikenal ditolak', async ({ code, outlet }) => {
  const bad = async (over, pattern) => {
    const r = await submit(form(code, outlet.id, over));
    assert.equal(r.status, 400, JSON.stringify(over));
    assert.match(JSON.stringify(r.body.message), pattern);
  };
  await bad({ nik: '123' }, /NIK harus 16 digit/);
  await bad({ consent: false }, /persetujuan/);
  await bad({ selfie: '' }, /foto wajah/i);
  await bad({ selfie: Buffer.from('bukan gambar').toString('base64') }, /JPEG atau PNG/);
  await bad({ phone: '12345' }, /Nomor HP tidak valid/);
  await bad({ religion: 'Bebas' }, /agama/i);
  await bad({ birthDate: '2020-01-01' }, /Tanggal lahir tidak masuk akal/);
  await bad({ bankAccountNumber: '12ab' }, /Nomor rekening/);
  await bad({ outletId: '00000000-0000-4000-8000-000000000000' }, /Pilih cabang/);
  await bad({ role: 'SUPER_ADMIN' }, /should not exist/);
}]);

checks.push(['NIK baru: masuk antrean, HR menerima → karyawan + akun Kru dibuat dengan foto', async (ctx) => {
  const body = form(ctx.code, ctx.outlet.id, { email: `siti.${Date.now()}@contoh.id` });
  const r = await submit(body);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body, { ok: true });

  const [row] = await pendingOf(ctx.admin, body.nik);
  assert.ok(row, 'ada di antrean');
  assert.equal(row.registered, false);
  const count = await http('GET', '/registrations/pending-count', { token: ctx.admin });
  assert.ok(count.body.count >= 1);
  const detail = await http('GET', `/registrations/${row.id}`, { token: ctx.admin });
  assert.deepEqual([detail.body.current, detail.body.changes, detail.body.phone, detail.body.bankAccountNumber], [null, [], '081234567890', '012345678901']);
  assert.equal(detail.body.selfiePath, undefined, 'path berkas tidak dikirim');
  const selfie = await fetch(`${API}/registrations/${row.id}/selfie`, { headers: { Authorization: `Bearer ${ctx.admin}` } });
  assert.equal(selfie.status, 200);
  assert.equal(selfie.headers.get('content-type'), 'image/jpeg');

  const acc = await http('POST', `/registrations/${row.id}/accept`, { token: ctx.admin, body: { status: 'CONTRACT' } });
  assert.equal(acc.status, 201, JSON.stringify(acc.body));
  assert.deepEqual([acc.body.created, acc.body.username, acc.body.emailSkipped], [true, body.nik, false]);
  assert.match(acc.body.generatedPassword, /^[A-Za-z0-9]{10}$/);
  assert.equal((await http('POST', `/registrations/${row.id}/accept`, { token: ctx.admin, body: {} })).status, 409);

  const login = await http('POST', '/auth/login', { body: { username: body.nik, password: acc.body.generatedPassword } });
  assert.equal(login.status, 201, 'kru bisa masuk');
  const e = (await http('GET', `/employees/${acc.body.employeeId}`, { token: ctx.admin })).body;
  assert.deepEqual(
    [e.user.role, e.status, e.outletId, e.positionId, e.religion, e.emergencyPhone, e.domicileAddress, e.bankAccountNumber, e.joinDate.slice(0, 10), e.user.email],
    ['EMPLOYEE', 'CONTRACT', ctx.outlet.id, POS1, 'Islam', '081298765432', body.domicileAddress, '012345678901', '2026-11-01', body.email],
  );
  const photo = await fetch(`${API}/employees/${e.id}/photo`, { headers: { Authorization: `Bearer ${ctx.admin}` } });
  assert.equal(photo.status, 200);
  ctx.crewToken = login.body.accessToken;
  ctx.crewNik = body.nik;
}]);

checks.push(['NIK terdaftar: jawaban publik sama, HR melihat selisih, terima memperbarui data', async (ctx) => {
  const body = form(ctx.code, ctx.outlet2.id, {
    nik: ctx.crewNik,
    address: 'Jl. Anggrek No. 9, Bekasi',
    bankName: 'BCA',
    bankAccountNumber: '9988776655',
    positionId: POS2,
  });
  const r = await submit(body);
  assert.deepEqual([r.status, r.body], [200, { ok: true }], 'tidak membocorkan bahwa NIK sudah terdaftar');
  const [row] = await pendingOf(ctx.admin, ctx.crewNik);
  assert.equal(row.registered, true);
  const detail = (await http('GET', `/registrations/${row.id}`, { token: ctx.admin })).body;
  assert.equal(detail.current.username, ctx.crewNik);
  assert.deepEqual(detail.changes.map((c) => c.label).sort(), ['Alamat KTP', 'Nama bank', 'Nomor rekening'].sort());
  assert.deepEqual(detail.changes.find((c) => c.key === 'bankAccountNumber'), { key: 'bankAccountNumber', label: 'Nomor rekening', from: '012345678901', to: '9988776655' });

  // Cabang dari formulir tidak dipakai; HR memindahkan cabang lewat layar terima
  const acc = await http('POST', `/registrations/${row.id}/accept`, { token: ctx.admin, body: { outletId: ctx.outlet2.id } });
  assert.equal(acc.status, 201, JSON.stringify(acc.body));
  assert.deepEqual([acc.body.created, acc.body.generatedPassword], [false, null]);
  const e = (await http('GET', `/employees/${acc.body.employeeId}`, { token: ctx.admin })).body;
  assert.deepEqual([e.address, e.bankName, e.bankAccountNumber, e.outletId, e.positionId, e.status], ['Jl. Anggrek No. 9, Bekasi', 'BCA', '9988776655', ctx.outlet2.id, POS1, 'CONTRACT']);
}]);

checks.push(['kirim ulang menggantikan yang menunggu; tolak dengan alasan', async (ctx) => {
  const nik = nik16();
  await submit(form(ctx.code, ctx.outlet.id, { nik, fullName: 'Andi Pertama' }));
  await submit(form(ctx.code, ctx.outlet.id, { nik, fullName: 'Andi Kedua' }));
  const rows = await pendingOf(ctx.admin, nik);
  assert.deepEqual(rows.map((r) => r.fullName), ['Andi Kedua']);
  assert.equal(sql(`select count(*) from "EmployeeRegistration" where nik = '${nik}'`), '1');
  assert.equal((await http('POST', `/registrations/${rows[0].id}/reject`, { token: ctx.admin, body: { note: 'x' } })).status, 400);
  assert.equal((await http('POST', `/registrations/${rows[0].id}/reject`, { token: ctx.admin, body: { note: 'Foto wajah tidak jelas' } })).status, 201);
  assert.equal((await http('POST', `/registrations/${rows[0].id}/accept`, { token: ctx.admin, body: {} })).status, 409);
  const done = (await http('GET', '/registrations', { token: ctx.admin })).body.find((r) => r.id === rows[0].id);
  assert.deepEqual([done.status, done.note, done.reviewedBy.username], ['REJECTED', 'Foto wajah tidak jelas', process.env.E2E_ADMIN_USER]);
  // Setelah ditolak, kiriman baru membuat isian baru
  await submit(form(ctx.code, ctx.outlet.id, { nik, fullName: 'Andi Ketiga' }));
  assert.deepEqual((await pendingOf(ctx.admin, nik)).map((r) => r.fullName), ['Andi Ketiga']);
}]);

checks.push(['hanya HR / Super Admin; batas kiriman per jaringan', async (ctx) => {
  assert.equal((await http('GET', '/registrations', { token: ctx.crewToken })).status, 403);
  assert.equal((await http('GET', '/registrations/link', { token: ctx.crewToken })).status, 403);
  assert.equal((await http('GET', '/registrations')).status, 401);
  const ip = freshIp();
  // Tanggal lahir tidak masuk akal: tetap memakai jatah, tanpa menyimpan apa pun
  const statuses = [];
  for (let i = 0; i < 21; i++) statuses.push((await submit(form(ctx.code, ctx.outlet.id, { birthDate: '1900-01-01' }), ip)).status);
  assert.deepEqual([statuses.slice(0, 20).every((s) => s === 400), statuses[20]], [true, 429]);
  assert.equal((await submit(form(ctx.code, ctx.outlet.id, { birthDate: '1900-01-01' }))).status, 400, 'jaringan lain tidak terkena');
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
