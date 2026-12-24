// Uji API KPI 2027 (scorecard). Jalankan seperti e2e-kiosk.mjs (E2E_API, E2E_ADMIN_USER, E2E_ADMIN_PASS, E2E_DATABASE_URL).
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

/** MRIS tiruan: 7,5 juta per hari untuk cabang uji; "hari ini" 11 April 2030. */
let shop = '';
const mris = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const [from, to] = [url.searchParams.get('from'), url.searchParams.get('to')];
  const days = [];
  for (let d = from; d <= to && d <= '2030-04-11'; d = new Date(Date.parse(d) + 86_400_000).toISOString().slice(0, 10)) days.push({ outlet: shop, date: d, total: 7_500_000, count: 1, untilNow: 0 });
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ today: '2030-04-11', asOf: '2030-04-11T05:00:00.000Z', outlets: [shop], days }));
});
await new Promise((r) => mris.listen(3197, r));

// Bulan jauh ke depan agar data uji lain tidak ikut terhitung
const YEAR = 2030;
const MONTH = 3;
const P = `year=${YEAR}&month=${MONTH}`;

let seq = 0;
async function person(admin, outletId, role) {
  const positionId = sql(`select id from "Position" limit 1`);
  const tag = `${Date.now().toString(36)}k${seq++}`;
  const username = `kpi.${tag}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username, password: 'kpi-pass-1234', role, nik: `K${tag}`, fullName: `KPI ${role} ${tag}`, phone: '0800', outletId, positionId, joinDate: '2026-01-01' },
  });
  assert.equal(r.status, 201, `buat akun gagal: ${JSON.stringify(r.body)}`);
  const login = await http('POST', '/auth/login', { body: { username, password: 'kpi-pass-1234' } });
  assert.equal(login.status, 201);
  return login.body.accessToken;
}

const checks = [];
const sheetQ = (outletId) => `/kpi-scorecards/sheet?scorecard=OUTLET_HEAD&scopeId=${outletId}&${P}`;
const rowOf = (sheet, name) => sheet.rows.find((r) => r.name === name);
const FIELDS = ['id', 'code', 'area', 'name', 'definition', 'pic', 'unit', 'direction', 'weight', 'source', 'autoKey', 'defaultTarget', 'tolerance'];
const pick = (i) => Object.fromEntries(FIELDS.filter((f) => f in i).map((f) => [f, i[f]]));

checks.push(['indikator awal dari dokumen KPI 2027; semua scorecard berbobot 100%', async ({ admin }) => {
  const r = await http('GET', '/kpi-scorecards/indicators', { token: admin });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.scorecards.length, 7);
  for (const s of r.body.scorecards) assert.equal(s.totalWeight, 100, `${s.id} total ${s.totalWeight}`);
  const count = (s) => r.body.indicators.filter((i) => i.scorecard === s).length;
  assert.deepEqual([count('CORPORATE'), count('OUTLET_HEAD'), count('HR')], [12, 11, 9]);
}]);

checks.push(['scorecard Kepala Outlet: isian manual, sumber otomatis, nilai berbobot', async ({ admin, outlet, adminId }) => {
  sql(`insert into "OutletInspection"(id,"outletId",type,"scheduledDate",status,"createdById",score,"passedItems") values
    (gen_random_uuid(),'${outlet.id}','ROUTINE','${YEAR}-03-10','DONE','${adminId}',80,'{}'),
    (gen_random_uuid(),'${outlet.id}','SURPRISE','${YEAR}-03-20','SCHEDULED','${adminId}',null,'{}')`);
  const s = (await http('GET', sheetQ(outlet.id), { token: admin })).body;
  assert.equal(s.status, 'DRAFT');
  assert.equal(rowOf(s, 'Kepatuhan SOP').actual, 80);
  assert.equal(rowOf(s, 'Kepatuhan SOP').score, 84.2);
  assert.equal(rowOf(s, 'Labor cost').actual, null, 'tanpa gaji dan omzet: kosong');

  const id = (n) => rowOf(s, n).indicatorId;
  const save = await http('PUT', '/kpi-scorecards/sheet', {
    token: admin,
    body: { scorecard: 'OUTLET_HEAD', scopeId: outlet.id, year: YEAR, month: MONTH, entries: [
      { indicatorId: id('Pencapaian omzet'), target: 250_000_000, actual: 1 },
      { indicatorId: id('Food cost'), target: 33, actual: 35.1 },
      { indicatorId: id('Kepatuhan SOP'), target: 95, actual: 10 },
    ] },
  });
  assert.equal(save.status, 200, JSON.stringify(save.body));
  const v = save.body;
  assert.equal(rowOf(v, 'Pencapaian omzet').actual, 232_500_000, 'omzet dari MRIS, bukan isian');
  assert.equal(rowOf(v, 'Pencapaian omzet').score, 93);
  assert.equal(rowOf(v, 'Food cost').score, 94);
  assert.equal(rowOf(v, 'Kepatuhan SOP').actual, 80, 'capaian otomatis tidak bisa ditimpa');
  // (93×15 + 94×10 + 84,2×10) ÷ 35, ditambah indikator lain yang sudah terisi otomatis
  const filled = v.rows.filter((r) => r.score !== null);
  const expected = Math.round((filled.reduce((n, r) => n + r.score * r.weight, 0) / filled.reduce((n, r) => n + r.weight, 0)) * 10) / 10;
  assert.equal(v.score, expected);
  assert.ok(v.missing > 0);
}]);

checks.push(['alur: Keuangan mengisi tapi tidak mengunci; kunci → final membekukan nilai; buka kunci', async ({ admin, outlet }) => {
  const finance = await person(admin, outlet.id, 'FINANCE_ADMIN');
  const body = { scorecard: 'OUTLET_HEAD', scopeId: outlet.id, year: YEAR, month: MONTH };
  const s = (await http('GET', sheetQ(outlet.id), { token: finance })).body;
  assert.deepEqual(s.can, { fill: true, lock: false, validate: false, unlock: false });
  const waste = rowOf(s, 'Pengendalian waste');
  assert.equal((await http('PUT', '/kpi-scorecards/sheet', { token: finance, body: { ...body, entries: [{ indicatorId: waste.indicatorId, target: 3, actual: 4 }] } })).status, 200);
  assert.equal((await http('POST', '/kpi-scorecards/sheet/action', { token: finance, body: { ...body, action: 'lock' } })).status, 403);

  assert.equal((await http('POST', '/kpi-scorecards/sheet/action', { token: admin, body: { ...body, action: 'validate' } })).status, 403, 'final harus dikunci dulu');
  const locked = await http('POST', '/kpi-scorecards/sheet/action', { token: admin, body: { ...body, action: 'lock' } });
  assert.equal(locked.status, 200);
  assert.equal(locked.body.status, 'LOCKED');
  assert.equal((await http('PUT', '/kpi-scorecards/sheet', { token: finance, body: { ...body, entries: [] } })).status, 409);
  const final = await http('POST', '/kpi-scorecards/sheet/action', { token: admin, body: { ...body, action: 'validate' } });
  assert.equal(final.body.status, 'FINAL');
  const frozen = final.body.score;

  // Bobot diubah sesudah final: nilai bulan final tetap
  const list = (await http('GET', '/kpi-scorecards/indicators?scorecard=OUTLET_HEAD', { token: admin })).body.indicators.map(pick);
  const changed = list.map((i) => ({ ...i, weight: i.name === 'Pencapaian omzet' ? 10 : i.name === 'Food cost' ? 20 : i.weight }));
  assert.equal((await http('PUT', '/kpi-scorecards/indicators', { token: admin, body: { scorecard: 'OUTLET_HEAD', indicators: changed } })).status, 200);
  assert.equal((await http('GET', sheetQ(outlet.id), { token: admin })).body.score, frozen);

  const open = await http('POST', '/kpi-scorecards/sheet/action', { token: admin, body: { ...body, action: 'unlock' } });
  assert.equal(open.body.status, 'DRAFT');
  assert.notEqual(open.body.score, frozen, 'setelah dibuka, bobot baru dipakai');
  assert.equal((await http('PUT', '/kpi-scorecards/indicators', { token: admin, body: { scorecard: 'OUTLET_HEAD', indicators: list } })).status, 200);
}]);

checks.push(['bobot harus 100%; hanya SA/HR yang mengubah; indikator baru dan dihapus', async ({ admin, outlet }) => {
  const finance = await person(admin, outlet.id, 'FINANCE_ADMIN');
  const list = (await http('GET', '/kpi-scorecards/indicators?scorecard=MARKETING', { token: admin })).body.indicators.map(pick);
  assert.equal((await http('PUT', '/kpi-scorecards/indicators', { token: finance, body: { scorecard: 'MARKETING', indicators: list } })).status, 403);
  const bad = await http('PUT', '/kpi-scorecards/indicators', { token: admin, body: { scorecard: 'MARKETING', indicators: list.map((i) => ({ ...i, weight: 10 })) } });
  assert.equal(bad.status, 400);
  assert.match(bad.body.message, /100%/);
  const next = [...list.slice(1).map((i, n) => ({ ...i, weight: n === 0 ? 30 : 17.5 })),
    { area: 'Marketing', name: 'Pengikut Instagram', unit: 'NUMBER', direction: 'HIGHER', weight: 0, source: 'MANUAL' }];
  next[next.length - 1].weight = Math.round((100 - next.slice(0, -1).reduce((n, i) => n + i.weight, 0)) * 10) / 10;
  const ok = await http('PUT', '/kpi-scorecards/indicators', { token: admin, body: { scorecard: 'MARKETING', indicators: next } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const names = ok.body.indicators.map((i) => i.name);
  assert.ok(names.includes('Pengikut Instagram'));
  assert.ok(!names.includes(list[0].name), 'indikator yang tidak dikirim dinonaktifkan');
  assert.equal(ok.body.scorecards.find((s) => s.id === 'MARKETING').totalWeight, 100);
  assert.equal((await http('PUT', '/kpi-scorecards/indicators', { token: admin, body: { scorecard: 'MARKETING', indicators: list } })).status, 200);
}]);

checks.push(['Kepala Cabang: hanya scorecard cabangnya, tanpa mengisi, tanpa ringkasan', async ({ admin, outlet }) => {
  const other = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}KP`);
  const sm = await person(admin, outlet.id, 'STORE_MANAGER');
  const own = await http('GET', sheetQ(outlet.id), { token: sm });
  assert.equal(own.status, 200);
  assert.deepEqual(own.body.can, { fill: false, lock: false, validate: false, unlock: false });
  assert.equal((await http('GET', sheetQ(other.id), { token: sm })).status, 403);
  assert.equal((await http('GET', `/kpi-scorecards/sheet?scorecard=CORPORATE&${P}`, { token: sm })).status, 403);
  assert.equal((await http('GET', `/kpi-scorecards/summary?${P}`, { token: sm })).status, 403);
  assert.equal((await http('PUT', '/kpi-scorecards/sheet', { token: sm, body: { scorecard: 'OUTLET_HEAD', scopeId: outlet.id, year: YEAR, month: MONTH, entries: [] } })).status, 403);
  const crew = await person(admin, outlet.id, 'EMPLOYEE');
  assert.equal((await http('GET', sheetQ(outlet.id), { token: crew })).status, 403);
}]);

checks.push(['omzet: target massal, bulan berjalan sebanding hari, dan Final ditolak bila belum terbaca', async ({ admin, outlet }) => {
  const at = (m) => ({ year: YEAR, month: m });
  const sheet = async (m, o = outlet) => (await http('GET', `/kpi-scorecards/sheet?scorecard=OUTLET_HEAD&scopeId=${o.id}&year=${YEAR}&month=${m}`, { token: admin })).body;
  const put = (token, body) => http('PUT', '/kpi-scorecards/omzet-targets', { token, body });
  assert.equal((await put(admin, { ...at(4), targets: [{ outletId: outlet.id, target: 0 }] })).status, 400, 'target 0 ditolak');
  assert.equal((await put(admin, { ...at(4), targets: [{ outletId: 'tidak-ada', target: 5 }] })).status, 400);
  assert.equal((await put(admin, { ...at(4), targets: [{ outletId: outlet.id, target: 300_000_000 }] })).status, 200);
  const april = rowOf(await sheet(4), 'Pencapaian omzet');
  assert.deepEqual([april.target, april.targetNow, april.actual, april.score], [300_000_000, 100_000_000, 75_000_000, 75], '10 hari selesai; hari ini tidak ikut');

  const act = (m, action, o = outlet) => http('POST', '/kpi-scorecards/sheet/action', { token: admin, body: { scorecard: 'OUTLET_HEAD', scopeId: o.id, ...at(m), action } });
  assert.equal((await act(4, 'lock')).status, 200);
  assert.equal((await put(admin, { ...at(4), targets: [{ outletId: outlet.id, target: 1 }] })).status, 409, 'terkunci');
  const early = await act(4, 'validate');
  assert.equal(early.status, 409);
  assert.match(early.body.message, /belum selesai/);

  const stranger = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}NP`);
  const none = rowOf(await sheet(3, stranger), 'Pencapaian omzet');
  assert.equal(none.actual, null, 'tidak berpasangan: kosong, bukan 0');
  assert.match(none.note, /MRIS/);
  assert.equal((await act(3, 'lock', stranger)).status, 200);
  const blocked = await act(3, 'validate', stranger);
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.message, /Omzet belum terbaca/);

  const sm = await person(admin, outlet.id, 'STORE_MANAGER');
  assert.equal((await put(sm, { ...at(5), targets: [{ outletId: outlet.id, target: 1 }] })).status, 403);
}]);

checks.push(['Kepala Cabang dipisah dari kru: KPI kru, peringkat aplikasi, catatan pribadi, dan insentif', async ({ admin }) => {
  const outlet = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}HD`);
  sql(`update "Outlet" set "payrollCutoffDay"=8 where id='${outlet.id}'`);
  const head = await person(admin, outlet.id, 'STORE_MANAGER');
  const crew = await person(admin, outlet.id, 'EMPLOYEE');
  const headId = sql(`select p.id from "EmployeeProfile" p join "User" u on u.id=p."userId" where p."outletId"='${outlet.id}' and u.role='STORE_MANAGER'`);
  const headName = sql(`select "fullName" from "EmployeeProfile" where id='${headId}'`);

  // Scorecard bulan sebelum periode gaji berjalan, sudah final dengan nilai A
  const first = (await http('GET', '/payroll/my/current', { token: head })).body;
  assert.ok(first.periodYear >= 2027);
  assert.match(first.payslip.slip.earnings.find((e) => e.label === 'Insentif Kepala Cabang').note, /belum final/);
  const [y, m] = first.periodMonth === 1 ? [first.periodYear - 1, 12] : [first.periodYear, first.periodMonth - 1];
  sql(`insert into "KpiSheet"(id,scorecard,"scopeId",year,month,status,score,grade,"headIds","updatedAt") values (gen_random_uuid(),'OUTLET_HEAD','${outlet.id}',${y},${m},'FINAL',91.2,'A','{${headId}}',now())`);
  const gen = await http('POST', '/payroll/generate', { token: admin, body: { outletId: outlet.id, year: first.periodYear, month: first.periodMonth } });
  assert.ok(gen.status < 300, JSON.stringify(gen.body));
  const mine = (await http('GET', '/payroll/my/current', { token: head })).body;
  assert.equal(mine.payslip.bonusIncentive, 100_000);
  assert.equal(mine.payslip.kpiScore, null);
  assert.equal(mine.kpi, null);
  assert.deepEqual(mine.head.lastFinal, { year: y, month: m, score: 91.2, grade: 'A' });

  const theirs = (await http('GET', '/payroll/my/current', { token: crew })).body;
  assert.ok(theirs.kpi && theirs.head === null);
  assert.ok(theirs.ranking.length === 1 && theirs.ranking[0].isMe, 'kepala tidak ikut peringkat kru');
  assert.equal(theirs.payslip.bonusIncentive, 0);

  const kpi = (await http('GET', `/kpi?outletId=${outlet.id}&year=${first.periodYear}&month=${first.periodMonth}`, { token: admin })).body;
  assert.equal(kpi.rows.length, 1);
  assert.deepEqual(kpi.heads, [headName]);
  const card = (await http('GET', sheetQ(outlet.id), { token: head })).body;
  assert.equal(card.manager, headName);
  assert.deepEqual(card.personal.map((p) => [p.fullName, p.kasbonRemaining]), [[headName, 0]]);
  assert.equal(card.grade, null, 'di bawah 70% bobot: belum ada nilai huruf');
}]);

checks.push(['ringkasan: perusahaan, 5 departemen, cabang, tren 12 bulan, indikator merah', async ({ admin, outlet }) => {
  const r = await http('GET', `/kpi-scorecards/summary?${P}`, { token: admin });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const d = r.body;
  assert.equal(d.corporate.scorecard, 'CORPORATE');
  assert.deepEqual(d.departments.map((x) => x.scorecard), ['HR', 'FINANCE', 'OPERATIONS', 'PURCHASING', 'MARKETING']);
  assert.ok(d.outlets.some((o) => o.scopeId === outlet.id && o.score !== null));
  const mine = d.outlets.find((o) => o.scopeId === outlet.id);
  assert.equal(mine.areas.reduce((n, a) => n + a.weight, 0), 100);
  assert.deepEqual([mine.omzet.target, mine.omzet.actual], [250_000_000, 232_500_000]);
  assert.equal(d.trend.length, 12);
  assert.ok(d.red.every((x) => x.score < 90));
  assert.ok(d.red.length <= 6 && d.red.every((x, i) => i === 0 || d.red[i - 1].score <= x.score), 'paling merah dulu, maksimal 6');
  assert.equal(d.progress.total, d.outlets.length + 6);
  assert.equal((await http('GET', '/kpi-scorecards/summary?year=2030&month=13', { token: admin })).status, 400);
}]);

const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
assert.equal(login.status, 201);
const ctx = { admin: login.body.accessToken };
ctx.adminId = (await http('GET', '/auth/me', { token: ctx.admin })).body.id;
ctx.outlet = await createOutlet(ctx.admin, `${Date.now().toString(36).toUpperCase()}KPI`);
shop = ctx.outlet.name.toUpperCase();
let failed = 0;
for (const [name, fn] of checks) {
  try {
    await fn(ctx);
    console.log(`PASS ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name} :: ${String(e.message).split('\n').slice(0, 6).join(' ')}`);
  }
}
process.exit(failed ? 1 : 0);
