// Uji fitur aplikasi kru: kasbon (tanpa tenor, tanggal kebutuhan, tolak otomatis di atas batas),
// gaji & KPI bulan berjalan dengan peringkat cabang, kedisiplinan sendiri, dan SOP PDF.
// Jalankan seperti e2e-kiosk.mjs (E2E_API, E2E_ADMIN_USER, E2E_ADMIN_PASS, E2E_DATABASE_URL).
import assert from 'node:assert/strict';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

const API = process.env.E2E_API;
const [P1] = sql(`select title from "Position" order by title`).split('\n');
let seq = 0;
const tag = () => `${Date.now().toString(36)}c${seq++}`;
const ymd = (d) => new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
const today = ymd(new Date());
const inDays = (n) => ymd(new Date(Date.now() + n * 86_400_000));

async function person(admin, outlet, { role = 'Kru', joinDate = '2026-01-01', name } = {}) {
  const nik = `C${tag()}`;
  const r = await http('POST', '/employees/import', {
    token: admin,
    body: {
      dryRun: false,
      rows: [{ nik, fullName: name ?? `Kru ${nik}`, phone: '0812', outlet: outlet.code, position: P1, joinDate, role, password: 'kru-pass-123', excelRow: 2 }],
    },
  });
  assert.equal(r.body.saved, true, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username: nik.toLowerCase(), password: 'kru-pass-123' } });
  assert.equal(login.status, 201);
  const emp = (await http('GET', '/employees', { token: admin })).body.find((e) => e.nik === nik);
  return { token: login.body.accessToken, id: emp.id, nik };
}

async function pdfUpload(admin, title, body = '%PDF-1.4\n% uji\n') {
  const form = new FormData();
  form.append('title', title);
  form.append('category', 'SDM & Penggajian');
  form.append('file', new Blob([body], { type: 'application/pdf' }), 'sop.pdf');
  const res = await fetch(`${API}/sop`, { method: 'POST', headers: { Authorization: `Bearer ${admin}` }, body: form });
  return { status: res.status, body: await res.json() };
}

const checks = [];

checks.push(['kasbon: batas 50% gaji pokok, tenor diabaikan, tanggal kebutuhan wajib, di atas batas ditolak otomatis', async ({ admin, outlet }) => {
  // Masa percobaan (baru masuk) memakai gaji pokok percobaan
  const crew = await person(admin, outlet, { joinDate: today });
  const settings = (await http('GET', '/payroll/settings', { token: admin })).body;
  const limit = (await http('GET', '/requests/kasbon/limit', { token: crew.token })).body;
  const { window, eligibleFrom, ...amounts } = limit;
  assert.deepEqual(amounts, {
    basicSalary: Number(settings.basicSalaryProbation),
    percent: settings.kasbonMaxPercent,
    maxAmount: Math.floor((Number(settings.basicSalaryProbation) * settings.kasbonMaxPercent) / 100),
  });
  assert.ok(window.open <= window.close && eligibleFrom > today, JSON.stringify(limit));

  // Masuk hari ini: belum 1 bulan bekerja
  const early = await http('POST', '/requests/kasbon', { token: crew.token, body: { amount: 200000, reason: 'Berobat', neededDate: inDays(3) } });
  assert.equal(early.status, 400, JSON.stringify(early.body));
  assert.match(early.body.message, /masa kerja/);
  // Di luar jendela tanggal (dibuka 31 hari setelah gajian = tidak pernah)
  sql(`update "PayrollSetting" set "kasbonMinMonths"=0, "kasbonOpenAfterPayday"=31 where id='default'`);
  const closed = await http('POST', '/requests/kasbon', { token: crew.token, body: { amount: 200000, reason: 'Berobat', neededDate: inDays(3) } });
  assert.equal(closed.status, 400, JSON.stringify(closed.body));
  assert.match(closed.body.message, /dibuka/);
  // Sisa uji berjalan tanggal berapa pun: jendela selebar satu periode gajian
  sql(`update "PayrollSetting" set "kasbonOpenAfterPayday"=0, "kasbonCloseBeforePayday"=0 where id='default'`);

  assert.equal((await http('POST', '/requests/kasbon', { token: crew.token, body: { amount: 200000, reason: 'Berobat' } })).status, 400, 'tanggal wajib');
  assert.equal((await http('POST', '/requests/kasbon', { token: crew.token, body: { amount: 200000, reason: 'Berobat', neededDate: inDays(-1) } })).status, 400);
  assert.equal((await http('POST', '/requests/kasbon', { token: crew.token, body: { amount: 200000, reason: 'Berobat', neededDate: inDays(61) } })).status, 400);

  const over = await http('POST', '/requests/kasbon', { token: crew.token, body: { amount: limit.maxAmount + 1, reason: 'Renovasi', neededDate: inDays(3) } });
  assert.equal(over.status, 201, JSON.stringify(over.body));
  assert.equal(over.body.request.status, 'REJECTED');
  assert.match(over.body.request.hrNotes, new RegExp(`melebihi ${limit.percent}% gaji pokok`));

  // Ditolak otomatis tidak menghalangi pengajuan berikutnya
  const ok = await http('POST', '/requests/kasbon', { token: crew.token, body: { amount: limit.maxAmount, tenorMonths: 3, reason: 'Berobat', neededDate: inDays(3) } });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.deepEqual(
    [ok.body.request.status, ok.body.kasbon.tenorMonths, Number(ok.body.kasbon.monthlyDeduction), ok.body.kasbon.neededDate.slice(0, 10)],
    ['PENDING_STORE_MANAGER', 1, limit.maxAmount, inDays(3)],
  );

  // Persetujuan di web admin: Kepala Cabang (atau Super Admin) lalu HR → kru melihat Disetujui
  const id = ok.body.request.id;
  assert.equal((await http('PATCH', `/requests/${id}/store-manager-review`, { token: admin, body: { action: 'APPROVE' } })).status, 200);
  assert.equal((await http('PATCH', `/requests/${id}/hr-review`, { token: admin, body: { action: 'APPROVE' } })).status, 200);
  const mine = (await http('GET', '/requests/my', { token: crew.token })).body.find((r) => r.id === id);
  assert.deepEqual([mine.status, mine.kasbonLoan.neededDate.slice(0, 10)], ['APPROVED', inDays(3)]);
  const adminRow = (await http('GET', '/requests/admin?type=KASBON', { token: admin })).body.find((r) => r.id === id);
  assert.equal(adminRow.kasbonLoan.neededDate.slice(0, 10), inDays(3));
}]);

checks.push(['gaji & KPI berjalan: sama dengan hitung HR, peringkat hanya cabang sendiri', async ({ admin, outlet, outlet2 }) => {
  const a = await person(admin, outlet, { name: 'Ani Peringkat' });
  await person(admin, outlet2, { name: 'Orang Cabang Lain' });
  const cur = await http('GET', '/payroll/my/current', { token: a.token });
  assert.equal(cur.status, 200, JSON.stringify(cur.body));
  assert.equal(cur.body.outlet, outlet.name);
  assert.ok(cur.body.period.start <= today && today <= cur.body.period.end, 'periode berjalan berisi hari ini');
  assert.equal(cur.body.asOf, today);
  assert.ok(cur.body.payslip && typeof cur.body.payslip.netSalary === 'number');
  assert.ok(Array.isArray(cur.body.payslip.kasbonAllocations), 'rincian kasbon untuk kru sendiri');

  const kpi = (await http('GET', `/kpi?outletId=${outlet.id}&year=${cur.body.periodYear}&month=${cur.body.periodMonth}`, { token: admin })).body;
  const hrRow = kpi.rows.find((r) => r.employee.id === a.id);
  assert.equal(cur.body.kpi.score, hrRow.kpi.score, 'nilai sama dengan layar KPI HR');
  const names = cur.body.ranking.map((r) => r.fullName);
  assert.ok(names.includes('Ani Peringkat'));
  assert.ok(!names.includes('Orang Cabang Lain'), 'hanya cabang sendiri');
  assert.deepEqual(cur.body.ranking.filter((r) => r.isMe).map((r) => r.fullName), ['Ani Peringkat']);
  assert.deepEqual(Object.keys(cur.body.ranking[0]).sort(), ['fullName', 'grade', 'isMe', 'rank', 'score']);
}]);

checks.push(['kedisiplinan: kru hanya melihat suratnya sendiri, dengan status berlaku', async ({ admin, outlet }) => {
  const a = await person(admin, outlet);
  const b = await person(admin, outlet);
  const issue = (employeeId, validUntil) =>
    http('POST', '/sanctions', {
      token: admin,
      body: { employeeId, type: 'SP_1', incidentDate: today, validUntil, violationDesc: 'Terlambat 5 kali dalam sebulan' },
    });
  const s1 = await issue(a.id, inDays(90));
  assert.equal(s1.status, 201, JSON.stringify(s1.body));
  await issue(b.id, inDays(90));
  sql(`update "Sanction" set "validUntil" = '2026-01-31', "incidentDate" = '2026-01-02' where id <> '${s1.body.id}' and "employeeId" = '${b.id}'`);
  const mine = (await http('GET', '/sanctions/my', { token: a.token })).body;
  assert.deepEqual(mine.map((s) => [s.type, s.active, s.validUntil]), [['SP_1', true, inDays(90)]]);
  const theirs = (await http('GET', '/sanctions/my', { token: b.token })).body;
  assert.deepEqual(theirs.map((s) => s.active), [false], 'surat lewat masa berlaku');
  assert.equal((await http('GET', '/sanctions', { token: a.token })).status, 403, 'daftar semua sanksi bukan untuk kru');
}]);

checks.push(['SOP: HR unggah PDF, kru membuka lewat tautan bertanda tangan dan menandai dibaca', async ({ admin, outlet }) => {
  const crew = await person(admin, outlet);
  assert.equal((await pdfUpload(admin, 'Bukan PDF', 'halo')).status, 400);
  const up = await pdfUpload(admin, `SOP Uji ${tag()}`);
  assert.equal(up.status, 201, JSON.stringify(up.body));
  assert.equal(up.body.contentUrl, undefined, 'path berkas tidak dikirim');
  const crewUpload = await fetch(`${API}/sop`, { method: 'POST', headers: { Authorization: `Bearer ${crew.token}` } });
  assert.equal(crewUpload.status, 403);

  let list = (await http('GET', '/sop/my', { token: crew.token })).body;
  assert.equal(list.find((s) => s.id === up.body.id).readAt, null);
  const link = (await http('POST', `/sop/${up.body.id}/link`, { token: crew.token })).body;
  const pdf = await fetch(`${API}${link.path}`);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal((await fetch(`${API}${link.path.replace(/sig=.{4}/, 'sig=AAAA')}`)).status, 403, 'tanda tangan salah');
  assert.equal((await fetch(`${API}/sop/${up.body.id}/file`)).status, 403, 'tanpa tautan');

  await http('POST', `/sop/${up.body.id}/read`, { token: crew.token });
  await http('POST', `/sop/${up.body.id}/read`, { token: crew.token });
  list = (await http('GET', '/sop/my', { token: crew.token })).body;
  assert.ok(list.find((s) => s.id === up.body.id).readAt);
  const adminList = (await http('GET', '/sop', { token: admin })).body;
  assert.equal(adminList.rows.find((s) => s.id === up.body.id).readCount, 1, 'dibaca dua kali tetap satu kru');
  const readers = (await http('GET', `/sop/${up.body.id}/readers`, { token: admin })).body;
  assert.ok(readers.rows.find((r) => r.employeeId === crew.id).readAt);

  // Disembunyikan: hilang dari aplikasi, tautan kru ditolak
  await http('PATCH', `/sop/${up.body.id}`, { token: admin, body: { isActive: false } });
  assert.equal((await http('GET', '/sop/my', { token: crew.token })).body.some((s) => s.id === up.body.id), false);
  assert.equal((await http('POST', `/sop/${up.body.id}/link`, { token: crew.token })).status, 404);
  assert.equal((await http('POST', `/sop/${up.body.id}/link`, { token: admin })).status, 201);
}]);

const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
assert.equal(login.status, 201);
const ctx = { admin: login.body.accessToken };
const suffix = Date.now().toString(36).toUpperCase();
ctx.outlet = await createOutlet(ctx.admin, `${suffix}KA`);
ctx.outlet2 = await createOutlet(ctx.admin, `${suffix}KB`);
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
