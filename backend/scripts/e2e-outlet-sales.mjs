// Uji API penjualan outlet (data dari MRIS) dan peran Owner. MRIS digantikan server tiruan di port 3197.
// Jalankan seperti e2e-kiosk.mjs; backend memakai MRIS_API_URL=http://127.0.0.1:3197 dan MRIS_READ_TOKEN=e2e-mris-key.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { http, sql } from './e2e-kiosk.mjs';

const day = (d, n) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);
const TODAY = '2026-12-24';
const tag = Date.now().toString(36);
const A = `UJI OMZET ${tag}`; // berpasangan dengan cabang HRIS bernama sama + kota
const B = `TANPA PASANGAN ${tag}`;
const seen = [];

/** Tiap hari A = 100, B = 50; B baru buka 20 Desember. Sampai jam ini hanya 40% dari sehari. */
const mris = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  seen.push({ path: url.pathname, key: req.headers['x-hris-token'], method: req.method });
  const [from, to] = [url.searchParams.get('from'), url.searchParams.get('to')];
  const send = (body) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ success: true, today: TODAY, asOf: '2026-12-24T12:40:00.000Z', outlets: [A, B], ...body }));
  if (url.pathname === '/api/hris/floor') {
    const floor = (outlet) => ({ outlet, tables: [{ id: 't1', label: '1', seats: 4 }], orders: [{ id: 'b1', table: 't1', since: '2026-12-24T12:00:00.000Z', amount: 90000, portions: 5 }], payments: [{ id: 'p1', table: null, amount: 25000 }], sales: 1000 });
    return send({ outlets: [floor(A), floor(B)] });
  }
  if (url.pathname === '/api/hris/prices') {
    return send({ items: [{ name: 'AYAM', unit: 'KG', count: 3, outlets: [{ outlet: A, price: 30000, qty: 5, count: 2 }], weeks: [] }] });
  }
  const days = [];
  for (let d = from; d <= to && d <= TODAY; d = day(d, 1)) {
    for (const [outlet, full, open] of [[A, 100, '2020-01-01'], [B, 50, '2026-12-20']]) {
      if (d < open) continue;
      const now = d === TODAY;
      days.push({ outlet, date: d, total: now ? full * 0.6 : full, count: 2, untilNow: now ? full * 0.6 : full * 0.4, ...(url.searchParams.get('hours') && { hours: Array(24).fill(1) }) });
    }
  }
  send({ days });
});

let seq = 0;
async function person(admin, outletId, role) {
  const username = `sal.${tag}${seq++}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username, password: 'sales-pass-1234', role, nik: `S${tag}${seq}`, fullName: `Sales ${role} ${tag}`, phone: '0800', outletId, positionId: sql('select id from "Position" limit 1'), joinDate: '2026-01-01' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return (await http('POST', '/auth/login', { body: { username, password: 'sales-pass-1234' } })).body.accessToken;
}

const checks = [];

checks.push(['omzet: hari ini dibanding hari yang sama pekan lalu sampai jam yang sama', async ({ admin, outlet }) => {
  const r = await http('GET', '/outlet-sales', { token: admin });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.periods.map((p) => p.key), ['today', 'yesterday', 'week', 'month', 'lastMonth']);
  const of = (key, name) => r.body.periods.find((p) => p.key === key).outlets.find((o) => o.mris === name);
  assert.equal(of('today', A).current, 60);
  assert.equal(of('today', A).previous, 40, 'bukan 100: hanya sampai jam yang sama');
  assert.equal(of('today', A).outletId, outlet.id);
  assert.equal(of('today', A).name, outlet.name);
  assert.equal(of('today', B).outletId, null);
  assert.equal(of('today', B).name, B);
  assert.equal(of('today', B).previous, null, 'belum buka pekan lalu: tanpa pembanding');
  assert.equal(of('week', A).current, 360);
  assert.equal(of('week', A).previous, 340);
  assert.equal(of('lastMonth', A).current, 3000);
  assert.ok(seen.length && seen.every((s) => s.key === 'e2e-mris-key' && s.method === 'GET'));
  assert.ok(!JSON.stringify(r.body).includes('e2e-mris-key'));
}]);

checks.push(['ruang makan live: uang hanya untuk yang boleh melihat omzet, kepala cabang hanya cabangnya', async ({ admin, outlet }) => {
  const get = async (token) => (await http('GET', '/live-attendance/floor', { token })).body.outlets;
  const mine = (list) => list.find((o) => o.id === outlet.id);
  const full = await get(admin);
  assert.ok(full.every((o) => o.id), 'outlet MRIS tanpa pasangan tidak tampil');
  assert.deepEqual([mine(full).sales, mine(full).orders[0].amount, mine(full).payments[0].amount], [1000, 90000, 25000]);
  const head = await get(await person(admin, outlet.id, 'STORE_MANAGER'));
  assert.deepEqual(head.map((o) => o.id), [outlet.id]);
  const hr = await get(await person(admin, outlet.id, 'HR_ADMIN'));
  for (const o of [head[0], mine(hr)]) assert.deepEqual([o.sales, o.orders[0].amount, o.payments[0].amount, o.tables.length], [null, null, null, 1]);
  assert.equal((await http('GET', '/live-attendance/floor', { token: await person(admin, outlet.id, 'EMPLOYEE') })).status, 403);
}]);

checks.push(['rentang bebas, perbandingan, harga, dan rapor', async ({ admin, outlet }) => {
  const custom = await http('GET', '/outlet-sales?from=2026-12-10&to=2026-12-12', { token: admin });
  const c = custom.body.periods.find((p) => p.key === 'custom');
  assert.equal(c.outlets.find((o) => o.mris === A).current, 300);
  assert.equal((await http('GET', '/outlet-sales?from=2026-12-12&to=2026-12-10', { token: admin })).status, 400);
  assert.equal((await http('GET', '/outlet-sales?from=bukan&to=tanggal', { token: admin })).status, 400);
  assert.equal((await http('GET', '/outlet-sales?from=2020-01-01&to=2026-12-10', { token: admin })).status, 400);

  const cmp = await http('GET', '/outlet-sales/compare?aFrom=2026-12-21&aTo=2026-12-23&bFrom=2026-12-14&bTo=2026-12-15', { token: admin });
  assert.equal(cmp.status, 200, JSON.stringify(cmp.body));
  assert.deepEqual([cmp.body.a.days, cmp.body.b.days], [3, 2]);
  const row = cmp.body.outlets.find((o) => o.mris === A);
  assert.deepEqual([row.a, row.b], [300, 200]);
  assert.deepEqual(row.weekdays, [100, 100, 100, null, null, null, null]);
  assert.equal((await http('GET', '/outlet-sales/compare?aFrom=2026-12-21', { token: admin })).status, 400);

  const prices = await http('GET', '/outlet-sales/prices?from=2026-12-18&to=2026-12-24', { token: admin });
  assert.equal(prices.body.items[0].outlets[0].price, 30000);

  const rep = await http('GET', '/outlet-sales/report', { token: admin });
  assert.equal(rep.status, 200, JSON.stringify(rep.body));
  assert.equal(rep.body.until, '2026-12-23');
  const mine = rep.body.outlets.find((o) => o.mris === A);
  assert.equal(mine.outletId, outlet.id);
  assert.deepEqual([mine.current, mine.previous, mine.projection], [2300, 2300, 3100]);
  assert.equal(rep.body.outlets.find((o) => o.mris === B).kpi, null);
}]);

checks.push(['yang boleh melihat: Owner, SPV, Asisten SPV; HR, Keuangan, Kepala Outlet, dan kru ditolak', async ({ admin, outlet }) => {
  for (const role of ['OWNER', 'AREA_MANAGER', 'ASST_SPV_PRODUCTION', 'ASST_SPV_SERVICE']) {
    const token = await person(admin, outlet.id, role);
    for (const p of ['', '/compare?aFrom=2026-12-21&aTo=2026-12-23&bFrom=2026-12-14&bTo=2026-12-16', '/prices?from=2026-12-18&to=2026-12-24', '/report']) {
      const r = await http('GET', `/outlet-sales${p}`, { token });
      assert.equal(r.status, 200, `${role} ${p}: ${JSON.stringify(r.body)}`);
    }
    assert.ok(!(await http('GET', '/access/me', { token })).body.denied.includes('outlet-sales'));
  }
  for (const role of ['HR_ADMIN', 'FINANCE_ADMIN', 'STORE_MANAGER', 'EMPLOYEE']) {
    const token = await person(admin, outlet.id, role);
    for (const p of ['', '/report', '/prices']) assert.equal((await http('GET', `/outlet-sales${p}`, { token })).status, 403, `${role} ${p}`);
    if (role !== 'EMPLOYEE') assert.ok((await http('GET', '/access/me', { token })).body.denied.includes('outlet-sales'), role);
  }
  assert.equal((await http('GET', '/outlet-sales')).status, 401);
}]);

checks.push(['Owner melihat Dasbor tetapi tidak bisa mengubah apa pun', async ({ admin, outlet }) => {
  const token = await person(admin, outlet.id, 'OWNER');
  const [year, month] = [2026, 12];
  for (const p of ['/dashboard?from=2026-12-01&to=2026-12-24', '/dashboard/calendar?from=2026-12-01&to=2026-12-31', `/kpi-scorecards/summary?year=${year}&month=${month}`, '/outlets', '/access/me']) {
    const r = await http('GET', p, { token });
    assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.body)}`);
  }
  // Semua cabang, bukan hanya cabang tempat akunnya didaftarkan
  assert.ok((await http('GET', '/outlets', { token })).body.length > 1);
  for (const p of ['/employees', '/access/matrix', '/kpi-scorecards/indicators']) assert.equal((await http('GET', p, { token })).status, 403, p);
  const { modules } = (await http('GET', '/access/matrix', { token: admin })).body;
  const writable = modules.flatMap((m) => m.actions.filter((a) => a.write && a.rule.kind === 'ROLES' && a.rule.roles.includes('OWNER')).map((a) => `${m.key} ${a.method} ${a.path}`));
  assert.deepEqual(writable, [], 'tidak ada aksi ubah yang terbuka untuk Owner');
  assert.equal((await http('POST', '/outlets', { token, body: { code: 'X', name: 'X', address: 'X', latitude: 1, longitude: 1 } })).status, 403);
}]);

checks.push(['MRIS mati: pesan jelas, bukan angka kosong', async ({ admin }) => {
  await new Promise((r) => { mris.close(r); mris.closeAllConnections(); });
  const r = await http('GET', '/outlet-sales?from=2026-07-01&to=2026-07-02', { token: admin });
  assert.equal(r.status, 503, JSON.stringify(r.body));
  assert.match(r.body.message, /MRIS/);
}]);

await new Promise((r) => mris.listen(3197, '127.0.0.1', r));
const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
const admin = login.body.accessToken;
const made = await http('POST', '/outlets', { token: admin, body: { code: `SL${tag}`.toUpperCase(), name: `Uji Omzet ${tag} Kisaran`, address: 'Alamat uji', latitude: 3.3, longitude: 99.1 } });
assert.equal(made.status, 201, JSON.stringify(made.body));
let failed = 0;
for (const [name, run] of checks) {
  try {
    await run({ admin, outlet: made.body });
    console.log(`PASS ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name} :: ${String(e.message).split('\n').slice(0, 6).join(' ')}`);
  }
}
mris.close();
sql(`update "User" set "isActive"=false where username like 'sal.${tag}%'`);
process.exit(failed ? 1 : 0);
