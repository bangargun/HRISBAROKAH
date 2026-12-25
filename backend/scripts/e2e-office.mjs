// Uji absensi dan gaji cabang Kantor (staf absen lewat HP, gaji diisi manual).
// Jalankan seperti e2e-kiosk.mjs (E2E_API, E2E_ADMIN_USER, E2E_ADMIN_PASS, E2E_DATABASE_URL).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

const FIXTURES = new URL('../test/fixtures/', import.meta.url);
const FACE_A = readFileSync(new URL('face-a.jpg', FIXTURES)).toString('base64');
// Foto bintik acak: tidak ada wajah (cukup besar agar lolos batas ukuran foto)
const BLANK = (await sharp({ create: { width: 480, height: 480, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 30 } } }).jpeg({ quality: 70 }).toBuffer()).toString('base64');
const positionId = sql(`select id from "Position" limit 1`);
// Kantor uji di -6.2, 106.8 (createOutlet); 0.01 derajat ≈ 1,1 km
const AT_OFFICE = { latitude: -6.2001, longitude: 106.8001 };
const FAR = { latitude: -6.21, longitude: 106.8 };
const jkt = new Date(Date.now() + 7 * 3_600_000);
const year = jkt.getUTCFullYear();
const month = jkt.getUTCMonth() + 1;
let seq = 0;

async function person(admin, outletId, role = 'EMPLOYEE', extra = {}) {
  const tag = `${Date.now().toString(36)}k${seq++}`;
  const username = `of.${tag}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username, password: 'of-pass-1234', role, nik: `K${tag}`, fullName: `Kantor ${tag}`, phone: '0800', outletId, positionId, joinDate: '2025-01-01', ...extra },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username, password: 'of-pass-1234' } });
  assert.equal(login.status, 201, JSON.stringify(login.body));
  return { id: r.body.id, userId: login.body.user.id, token: login.body.accessToken };
}

async function officeOutlet(admin) {
  const o = await createOutlet(admin, `KT${Date.now().toString(36).toUpperCase()}`);
  const r = await http('PUT', `/outlets/${o.id}`, { token: admin, body: { kind: 'KANTOR', breakRosterEnabled: true } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.kind, 'KANTOR');
  assert.equal(r.body.breakRosterEnabled, false, 'kantor tidak memakai giliran istirahat');
  return r.body;
}

// Wajah face-a dipakai banyak kru di uji lain; singkirkan dari DB uji agar staf kantor bisa memakainya
const clearOtherFaces = (keepId) => sql(`delete from "FaceEnrollment" where "employeeId" <> '${keepId}'`);

const checks = [];

checks.push(['kru resto tetap ditolak absen HP (410); kantor tidak bisa dipasangi tablet', async ({ admin, resto }) => {
  const crew = await person(admin, resto.id);
  const r = await http('POST', '/attendance/clock-in', { token: crew.token, body: { ...AT_OFFICE, photoBase64: FACE_A } });
  assert.equal(r.status, 410, JSON.stringify(r.body));
  const today = await http('GET', '/attendance/today', { token: crew.token });
  assert.equal(today.body.office.isOffice, false);

  const office = await officeOutlet(admin);
  const p = await http('POST', `/outlets/${office.id}/devices/pairing`, { token: admin, body: { deviceName: 'Tablet' } });
  assert.equal(p.status, 400, JSON.stringify(p.body));
}]);

checks.push(['staf kantor: foto tanpa wajah ditolak, absen tanpa lokasi dan tanpa pencocokan wajah, masuk & pulang tercatat MOBILE', async ({ admin }) => {
  const office = await officeOutlet(admin);
  const staff = await person(admin, office.id, 'EMPLOYEE', { officeWorkStart: '00:00', officeWorkEnd: '23:59' });

  let today = (await http('GET', '/attendance/today', { token: staff.token })).body;
  assert.equal(today.office.isOffice, true);
  assert.equal(today.office.workStart, '00:00');
  assert.equal(today.office.faceEnrolled, false);

  // Wajah tidak dicocokkan: foto tanpa wajah ditolak, tanpa daftar wajah pun boleh absen (dicek di bawah)
  const noFace = await http('POST', '/attendance/clock-in', { token: staff.token, body: { photoBase64: BLANK } });
  assert.equal(noFace.status, 400, JSON.stringify(noFace.body));
  assert.match(noFace.body.message, /Wajah tidak terdeteksi/);

  clearOtherFaces(staff.id);
  const enroll = await http('POST', '/face/me', { token: staff.token, body: { photosBase64: [FACE_A, FACE_A, FACE_A], consentConfirmed: true } });
  assert.equal(enroll.status, 201, JSON.stringify(enroll.body));
  const again = await http('POST', '/face/me', { token: staff.token, body: { photosBase64: [FACE_A, FACE_A, FACE_A], consentConfirmed: true } });
  assert.equal(again.status, 409, 'daftar ulang lewat HR');

  // Staf kantor lain dengan wajah yang sama ditolak
  const twin = await person(admin, office.id);
  const dup = await http('POST', '/face/me', { token: twin.token, body: { photosBase64: [FACE_A, FACE_A, FACE_A], consentConfirmed: true } });
  assert.equal(dup.status, 409, JSON.stringify(dup.body));

  const noPhoto = await http('POST', '/attendance/clock-in', { token: staff.token, body: {} });
  assert.equal(noPhoto.status, 400);
  assert.match(noPhoto.body.message, /selfie/);

  // Lokasi tidak diperiksa: tanpa lokasi pun tercatat
  // Tombol tertekan dua kali bersamaan: tetap satu absen
  const both = await Promise.all([1, 2].map(() => http('POST', '/attendance/clock-in', { token: staff.token, body: { photoBase64: FACE_A } })));
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 400], JSON.stringify(both.map((r) => r.body)));
  assert.equal(sql(`select count(*) from "Attendance" where "employeeId"='${staff.id}'`), '1');
  const twice = await http('POST', '/attendance/clock-in', { token: staff.token, body: { ...AT_OFFICE, photoBase64: FACE_A } });
  assert.equal(twice.status, 400, 'tidak bisa absen masuk dua kali');
  const cout = await http('POST', '/attendance/clock-out', { token: staff.token, body: { ...FAR, photoBase64: FACE_A } });
  assert.equal(cout.status, 201, JSON.stringify(cout.body));

  const row = sql(`select source||'|'||("clockOutTime" is not null)||'|'||status from "Attendance" where "employeeId"='${staff.id}'`).split('|');
  assert.equal(row[0], 'MOBILE');
  assert.equal(row[1], 'true');
  if (today.office.workday) assert.equal(row[2], 'LATE', 'masuk setelah 00:00 tercatat terlambat');

  // Istirahat tidak ada untuk kantor
  assert.equal((await http('POST', '/attendance/break/start', { token: staff.token })).status, 410);
}]);

checks.push(['absen HP kru resto: tertutup sampai cabang menyalakannya, lalu masuk-istirahat-pulang lewat aturan tablet', async ({ admin }) => {
  const resto = await createOutlet(admin, `HP${Date.now().toString(36).toUpperCase()}`);
  const crew = await person(admin, resto.id);
  const phone = (type, photoBase64 = FACE_A) => http('POST', '/attendance/phone', { token: crew.token, body: { type, photoBase64 } });

  assert.equal((await phone('CLOCK_IN')).status, 410, 'mati = hanya tablet');
  assert.equal((await http('GET', '/attendance/today', { token: crew.token })).body.phoneAttendance, false);

  // Buka 00:00 dan batas telat 23:59: uji memakai jam nyata, jadi harus lulus kapan pun dijalankan
  const hours = { weekdayWorkStart: '00:00', weekendWorkStart: '00:00', holidayWorkStart: '00:00', severeLateAfter: '23:59' };
  const on = await http('PUT', `/outlets/${resto.id}`, { token: admin, body: { phoneAttendance: true, ...hours } });
  assert.equal(on.status, 200, JSON.stringify(on.body));
  assert.equal((await http('GET', '/attendance/today', { token: crew.token })).body.phoneAttendance, true);

  const early = await phone('BREAK_START');
  assert.equal(early.status, 400, JSON.stringify(early.body));
  assert.match(early.body.message, /Belum absen masuk/);
  assert.equal((await phone('CLOCK_IN', BLANK)).status, 400, 'foto tanpa wajah ditolak');
  assert.equal(sql(`select count(*) from "AttendanceEvent" where "employeeId"='${crew.id}'`), '0', 'yang ditolak tidak disimpan');

  for (const type of ['CLOCK_IN', 'BREAK_START', 'BREAK_END', 'CLOCK_OUT']) {
    const r = await phone(type);
    assert.equal(r.status, 201, `${type}: ${JSON.stringify(r.body)}`);
    assert.equal(r.body.status, 'APPLIED', type);
  }
  assert.equal((await phone('CLOCK_OUT')).status, 400, 'tidak bisa pulang dua kali');

  const row = sql(`select a.source||'|'||(a."clockOutTime" is not null)||'|'||(select count(*) from "AttendanceBreak" b where b."attendanceId"=a.id and b."endBreak" is not null) from "Attendance" a where a."employeeId"='${crew.id}'`);
  assert.equal(row, 'MOBILE|true|1');
  assert.equal(sql(`select count(*) from "AttendanceEvent" where "employeeId"='${crew.id}' and "deviceId" is null and applied`), '4');
}]);

checks.push(['telat lewat batas jam cabang: istirahat ditolak, masuk daftar Perlu teguran sampai surat dibuat', async ({ admin }) => {
  const resto = await createOutlet(admin, `TB${Date.now().toString(36).toUpperCase()}`);
  const crew = await person(admin, resto.id);
  assert.equal((await http('PUT', `/outlets/${resto.id}`, { token: admin, body: { severeLateAfter: '25:00' } })).status, 400, 'jam tidak sah');
  // Batas 00:00: siapa pun yang telat hari ini termasuk telat berat
  const put = await http('PUT', `/outlets/${resto.id}`, { token: admin, body: { phoneAttendance: true, severeLateAfter: '00:00' } });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  const today = sql(`select to_char((now() at time zone 'Asia/Jakarta')::date,'YYYY-MM-DD')`);
  sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime",status,"lateMinutes",source) values (gen_random_uuid(),'${crew.id}','${resto.id}','${today}',(now() at time zone 'UTC') - interval '1 minute','LATE',30,'MOBILE')`);

  const brk = await http('POST', '/attendance/phone', { token: crew.token, body: { type: 'BREAK_START', photoBase64: FACE_A } });
  assert.equal(brk.status, 400, JSON.stringify(brk.body));
  assert.match(brk.body.message, /tidak dapat jatah istirahat/);

  const mine = (list) => list.filter((r) => r.employeeId === crew.id);
  let pending = await http('GET', '/sanctions/needs-warning', { token: admin });
  assert.equal(pending.status, 200, JSON.stringify(pending.body));
  assert.deepEqual(mine(pending.body).map((r) => [r.date, r.cutoff]), [[today, '00:00']]);
  assert.equal((await http('GET', '/sanctions/needs-warning', { token: crew.token })).status, 403);

  const sp = await http('POST', '/sanctions', {
    token: admin,
    body: { employeeId: crew.id, type: 'TEGURAN_LISAN', incidentDate: today, validUntil: sql(`select to_char((now() at time zone 'Asia/Jakarta')::date + 30,'YYYY-MM-DD')`), violationDesc: 'Telat lewat batas jam' },
  });
  assert.equal(sp.status, 201, JSON.stringify(sp.body));
  pending = await http('GET', '/sanctions/needs-warning', { token: admin });
  assert.equal(mine(pending.body).length, 0, 'sudah ada surat pada tanggal itu');
}]);

checks.push(['pengajuan staf kantor: Off ditolak, tanpa kepala cabang langsung ke HR', async ({ admin }) => {
  const office = await officeOutlet(admin);
  const staff = await person(admin, office.id);
  const d = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  const off = await http('POST', '/requests/general', { token: staff.token, body: { type: 'OFF', startDate: d, endDate: d, reason: 'Uji' } });
  assert.equal(off.status, 400, JSON.stringify(off.body));
  const izin = await http('POST', '/requests/general', { token: staff.token, body: { type: 'IZIN', startDate: d, endDate: d, reason: 'Urusan keluarga' } });
  assert.equal(izin.status, 201, JSON.stringify(izin.body));
  assert.equal(izin.body.status, 'PENDING_HR');
}]);

checks.push(['gaji kantor: komponen manual tersimpan saat hitung ulang dan jadi templat bulan berikutnya', async ({ admin }) => {
  const office = await officeOutlet(admin);
  const staff = await person(admin, office.id, 'EMPLOYEE', { officeWorkStart: '08:00', officeWorkEnd: '16:00' });
  const gen = (y, m) => http('POST', '/payroll/generate', { token: admin, body: { outletId: office.id, year: y, month: m } });

  const [py, pm] = month === 1 ? [year - 1, 12] : [year, month - 1];
  let list = await gen(py, pm);
  assert.equal(list.status, 201, JSON.stringify(list.body));
  let row = list.body.rows.find((r) => r.employee.id === staff.id);
  assert.equal(row.isOffice, true);
  assert.equal(Number(row.mealAllowance), 0);
  assert.equal(Number(row.attendanceAllowance), 0);
  assert.equal(Number(row.officeAbsentDeduction), row.absentDays * 50000);
  assert.ok(row.absentDays > 0, 'bulan lalu tanpa absen = alpa');

  const manual = { basicSalary: 3000000, tenureAllowance: 200000, transportAllowance: 300000, bonusIncentive: 150000, kasbonDeduction: 100000, adjustmentNote: 'Uji' };
  const put = await http('PUT', `/payroll/${row.id}/office`, { token: admin, body: manual });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  row = put.body.rows.find((r) => r.employee.id === staff.id);
  assert.equal(Number(row.netSalary), Math.max(0, 3550000 - Number(row.officeAbsentDeduction)));
  assert.equal((await http('PUT', `/payroll/${row.id}/adjustments`, { token: admin, body: {} })).status, 400, 'isian resto tidak berlaku');

  list = await gen(py, pm);
  row = list.body.rows.find((r) => r.employee.id === staff.id);
  assert.equal(Number(row.transportAllowance), 300000, 'hitung ulang mempertahankan isian manual');
  assert.equal(Number(row.kasbonDeduction), 100000);

  const next = await gen(year, month);
  assert.equal(next.status, 201, JSON.stringify(next.body));
  const nrow = next.body.rows.find((r) => r.employee.id === staff.id);
  assert.equal(Number(nrow.basicSalary), 3000000, 'templat dari bulan lalu');
  assert.equal(Number(nrow.transportAllowance), 300000);
  assert.equal(Number(nrow.bonusIncentive), 150000);

  const pdf = await fetch(`${process.env.E2E_API}/payroll/${row.id}/slip.pdf`, { headers: { Authorization: `Bearer ${admin}` } });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
}]);

checks.push(['HR yang juga staf kantor tidak bisa mengurus pengajuan dan gajinya sendiri', async ({ admin }) => {
  const office = await officeOutlet(admin);
  const hr = await person(admin, office.id, 'HR_ADMIN');
  const d = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  const req = await http('POST', '/requests/general', { token: hr.token, body: { type: 'IZIN', startDate: d, endDate: d, reason: 'Uji' } });
  assert.equal(req.status, 201, JSON.stringify(req.body));
  const self = await http('PATCH', `/requests/${req.body.id}/hr-review`, { token: hr.token, body: { action: 'APPROVE' } });
  assert.equal(self.status, 403, JSON.stringify(self.body));

  const list = await http('POST', '/payroll/generate', { token: hr.token, body: { outletId: office.id, year, month } });
  assert.equal(list.status, 201, JSON.stringify(list.body));
  const own = list.body.rows.find((r) => r.employee.id === hr.id);
  const body = { basicSalary: 9000000, tenureAllowance: 0, transportAllowance: 0, bonusIncentive: 0, kasbonDeduction: 0 };
  assert.equal((await http('PUT', `/payroll/${own.id}/office`, { token: hr.token, body })).status, 403);
  assert.equal((await http('DELETE', `/payroll/${own.id}`, { token: hr.token })).status, 403);
  assert.equal((await http('POST', '/payroll/finalize', { token: hr.token, body: { outletId: office.id, year, month } })).status, 403);
  // Super Admin boleh
  assert.equal((await http('PUT', `/payroll/${own.id}/office`, { token: admin, body })).status, 200);
}]);

// ---------- runner ----------
const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
const ctx = { admin: login.body.accessToken };
ctx.resto = await createOutlet(ctx.admin);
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
