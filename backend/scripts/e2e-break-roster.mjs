// Uji jam istirahat per cabang, pembagian giliran otomatis dan pesannya di Telegram (server palsu di 3199).
// Jalankan lewat deploy/check.sh (backend dengan Telegram palsu, lihat e2e-notify.mjs).
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createOutlet, http, pairDevice, sql } from './e2e-kiosk.mjs';

if (!process.env.E2E_TELEGRAM) {
  console.log('Lewati: jalankan lewat deploy/check.sh (butuh backend dengan Telegram palsu)');
  process.exit(0);
}

const sent = [];
const server = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const method = req.url.split('/').pop();
    const data = body ? JSON.parse(body) : {};
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (method === 'getMe') return res.end(JSON.stringify({ ok: true, result: { username: 'hris_test_bot' } }));
    if (method === 'sendMessage') sent.push(data);
    res.end(JSON.stringify({ ok: true, result: true }));
  });
});
await new Promise((r) => server.listen(3199, '127.0.0.1', r));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function messageTo(chat, text, timeout = 4000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    const m = sent.find((x) => String(x.chat_id) === String(chat) && x.text.includes(text));
    if (m) return m;
    await sleep(100);
  }
  return null;
}
const webhook = (chatId, text) =>
  http('POST', '/telegram/webhook', {
    headers: { 'X-Telegram-Bot-Api-Secret-Token': 'e2e-webhook-secret' },
    body: { message: { text, chat: { id: chatId, type: 'private' }, from: { username: `u${chatId}` } } },
  });

const [P1, P2] = sql(`select id from "Position" order by title limit 2`).split('\n');
const titleOf = Object.fromEntries(sql(`select id||'|'||title from "Position"`).split('\n').map((l) => l.split('|')));
const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
let seq = 0;
async function person(admin, outlet, { role = 'EMPLOYEE', positionId = P1 } = {}) {
  const tag = `${Date.now().toString(36)}b${seq++}`;
  const username = `br.${tag}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username, password: 'br-pass-1234', role, nik: `B${tag}`, fullName: `Kru ${tag}`, phone: '0800', outletId: outlet.id, positionId, joinDate: '2025-01-01' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username, password: 'br-pass-1234' } });
  return { id: r.body.id, userId: r.body.user.id, name: r.body.fullName, token: login.body.accessToken };
}
const schedule = (p) => sql(`insert into "ShiftSchedule"(id,"employeeId",date) values (gen_random_uuid(),'${p.id}','${today}')`);
const linkChat = (userId, chat) => sql(`insert into "TelegramLink"("userId","chatId") values ('${userId}','${chat}')`);
const sizes = (v) => v.slots.map((s) => s.crew.length);
const slotOf = (v, id) => v.slots.find((s) => s.crew.some((c) => c.employeeId === id))?.start;

const checks = [];

checks.push(['pengaturan cabang: jendela istirahat divalidasi', async ({ admin, outlet }) => {
  const put = (body) => http('PUT', `/outlets/${outlet.id}`, { token: admin, body });
  assert.equal((await put({ breakRosterEnabled: true })).status, 400, 'aktif tanpa jendela');
  assert.equal((await put({ breakWindowStart: '13:00' })).status, 400, 'hanya satu jam');
  assert.equal((await put({ breakWindowStart: '07:00', breakWindowEnd: '10:00' })).status, 400, 'di luar jam kerja 09:00-17:00');
  assert.equal((await put({ breakWindowStart: '13:00', breakWindowEnd: '13:30', breakLimitMins: 60 })).status, 400, 'lebih pendek dari durasi');
  const ok = await put({ breakWindowStart: '13:00', breakWindowEnd: '16:00', breakLimitMins: 60, breakRosterEnabled: true });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual([ok.body.breakWindowStart, ok.body.breakWindowEnd, ok.body.breakRosterEnabled], ['13:00', '16:00', true]);
}]);

checks.push(['giliran: simulasi tidak menyimpan, bagi rata, jabatan tersebar, kru tambahan ke giliran tersepi, kru melihat gilirannya', async (ctx) => {
  const { admin, outlet } = ctx;
  const crew = [];
  for (let i = 0; i < 6; i++) crew.push(await person(admin, outlet, { positionId: i < 3 ? P1 : P2 }));
  crew.forEach(schedule);
  ctx.crew = crew;

  const sim = await http('POST', `/break-roster/${outlet.id}/simulate`, { token: admin, body: { date: today, breakWindowStart: '14:00', breakWindowEnd: '16:00', breakLimitMins: 60 } });
  assert.equal(sim.status, 201, JSON.stringify(sim.body));
  assert.deepEqual(sizes(sim.body), [3, 3]);
  assert.equal(sql(`select count(*) from "BreakRoster" where "outletId"='${outlet.id}'`), '0', 'simulasi tidak menyimpan');

  let v = (await http('GET', `/break-roster/${outlet.id}?date=${today}`, { token: admin })).body;
  assert.deepEqual(v.slots.map((s) => `${s.start}-${s.end}`), ['13:00-14:00', '14:00-15:00', '15:00-16:00']);
  assert.deepEqual(sizes(v), [2, 2, 2]);
  for (const s of v.slots) assert.equal(new Set(s.crew.map((c) => c.position)).size, 2, `jabatan tersebar: ${JSON.stringify(s.crew)}`);
  assert.equal(sql(`select count(*) from "BreakRoster" where "outletId"='${outlet.id}'`), '6');

  const late = await person(admin, outlet, { positionId: P2 });
  schedule(late);
  ctx.late = late;
  v = (await http('GET', `/break-roster/${outlet.id}?date=${today}`, { token: admin })).body;
  assert.deepEqual(sizes(v), [3, 2, 2], 'kru tambahan masuk giliran tersepi paling awal');
  assert.equal(slotOf(v, late.id), '13:00');
  assert.equal(v.slots[0].crew.find((c) => c.employeeId === late.id).position, titleOf[P2]);

  const t = (await http('GET', '/attendance/today', { token: crew[0].token })).body;
  assert.equal(t.schedule.breakSlot.start, slotOf(v, crew[0].id));
  assert.equal(t.schedule.breakSlot.end, v.slots.find((s) => s.start === t.schedule.breakSlot.start).end);
}]);

checks.push(['giliran: pindah kru memberi tahu kru, Kepala Cabang cabang lain ditolak, bagi ulang', async ({ admin, outlet, outlet2, late }) => {
  const mv = await http('PUT', `/break-roster/${outlet.id}/move`, { token: admin, body: { date: today, employeeId: late.id, start: '15:00' } });
  assert.equal(mv.status, 200, JSON.stringify(mv.body));
  assert.deepEqual(sizes(mv.body), [2, 2, 3]);
  assert.equal((await http('PUT', `/break-roster/${outlet.id}/move`, { token: admin, body: { date: today, employeeId: late.id, start: '15:30' } })).status, 400);
  await sleep(300);
  const inbox = (await http('GET', '/inbox/my', { token: late.token })).body;
  const items = Array.isArray(inbox) ? inbox : inbox.items ?? inbox.messages ?? [];
  assert.ok(items.some((m) => m.title.includes('Giliran istirahat diubah') && m.body.includes('15:00–16:00')), JSON.stringify(inbox).slice(0, 400));

  const otherSm = await person(admin, outlet2, { role: 'STORE_MANAGER' });
  assert.equal((await http('GET', `/break-roster/${outlet.id}?date=${today}`, { token: otherSm.token })).status, 403);
  const crewOnly = await person(admin, outlet);
  assert.equal((await http('GET', `/break-roster/${outlet.id}?date=${today}`, { token: crewOnly.token })).status, 403);

  const sm = await person(admin, outlet, { role: 'STORE_MANAGER' });
  const re = await http('POST', `/break-roster/${outlet.id}/regenerate`, { token: sm.token, body: { date: today } });
  assert.equal(re.status, 201, JSON.stringify(re.body));
  assert.equal(sizes(re.body).reduce((a, b) => a + b, 0), 7);
  assert.ok(Math.max(...sizes(re.body)) - Math.min(...sizes(re.body)) <= 1);
}]);

checks.push(['sesi manual: jam + jumlah orang, divalidasi, dibagi tanpa melewati kapasitas, kelebihan ke sesi tersepi, bisa dipindah dan dimatikan', async ({ admin }) => {
  const outlet = await createOutlet(admin);
  const put = (body) => http('PUT', `/outlets/${outlet.id}`, { token: admin, body });
  const sessions = [
    { start: '15:30', end: '16:30', capacity: 1 },
    { start: '13:00', end: '14:00', capacity: 2 },
    { start: '14:00', end: '15:30', capacity: 1 },
  ];
  assert.equal((await put({ breakSessions: [{ start: '14:00', end: '13:00', capacity: 1 }], breakRosterEnabled: true })).status, 400, 'selesai sebelum mulai');
  assert.equal((await put({ breakSessions: [{ start: '07:00', end: '08:00', capacity: 1 }], breakRosterEnabled: true })).status, 400, 'di luar jam kerja');
  assert.equal((await put({ breakSessions: [{ start: '13:00', end: '14:00', capacity: 0 }] })).status, 400, 'jumlah orang minimal 1');
  const ok = await put({ breakSessions: sessions, breakRosterEnabled: true });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual([ok.body.breakWindowStart, ok.body.breakWindowEnd], ['13:00', '16:30'], 'jendela mengikuti sesi');

  const crew = [];
  for (let i = 0; i < 5; i++) crew.push(await person(admin, outlet));
  crew.forEach(schedule);
  const sim = await http('POST', `/break-roster/${outlet.id}/simulate`, { token: admin, body: { date: today, breakWindowStart: '13:00', breakWindowEnd: '16:30', breakSessions: sessions } });
  assert.equal(sim.status, 201, JSON.stringify(sim.body));
  assert.equal(sizes(sim.body).reduce((a, b) => a + b, 0), 5);

  const v = (await http('GET', `/break-roster/${outlet.id}?date=${today}`, { token: admin })).body;
  assert.deepEqual(v.slots.map((s) => `${s.start}-${s.end}/${s.capacity}`), ['13:00-14:00/2', '14:00-15:30/1', '15:30-16:30/1']);
  // 4 tempat untuk 5 kru: semua sesi terisi penuh, kelebihan 1 masuk sesi yang paling sepi (bukan 13:00 yang sudah 2)
  const [a, b, c] = sizes(v);
  assert.equal(a, 2, JSON.stringify(sizes(v)));
  assert.deepEqual([b, c].sort(), [1, 2]);

  const one = v.slots[0].crew[0].employeeId;
  const mv = await http('PUT', `/break-roster/${outlet.id}/move`, { token: admin, body: { date: today, employeeId: one, start: '14:00' } });
  assert.equal(mv.status, 200, JSON.stringify(mv.body));
  assert.equal(slotOf(mv.body, one), '14:00');

  const off = await put({ breakSessions: null, breakWindowStart: '13:00', breakWindowEnd: '15:00', breakLimitMins: 60 });
  assert.equal(off.status, 200, JSON.stringify(off.body));
  assert.equal(off.body.breakSessions, null);
  const re = await http('POST', `/break-roster/${outlet.id}/regenerate`, { token: admin, body: { date: today } });
  assert.deepEqual(re.body.slots.map((s) => s.start), ['13:00', '14:00'], 'kembali ke giliran dari jendela + durasi');
}]);

checks.push(['jam manual per kru: web dan tablet, durasi dikawal (peringatan bila beda), jam kerja dan istirahat yang sudah mulai ditolak', async ({ admin }) => {
  const outlet = await createOutlet(admin);
  const put = await http('PUT', `/outlets/${outlet.id}`, { token: admin, body: { breakWindowStart: '13:00', breakWindowEnd: '16:00', breakLimitMins: 60, breakRosterEnabled: true } });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  const [a, b] = [await person(admin, outlet), await person(admin, outlet)];
  [a, b].forEach(schedule);
  const sm = await person(admin, outlet, { role: 'STORE_MANAGER' });
  const setTime = (token, employeeId, start, end) => http('PUT', `/break-roster/${outlet.id}/time`, { token, body: { date: today, employeeId, start, end } });

  assert.equal((await setTime(sm.token, a.id, '14:00', '13:30')).status, 400, 'selesai sebelum mulai');
  assert.equal((await setTime(sm.token, a.id, '16:30', '17:30')).status, 400, 'di luar jam kerja 09:00-17:00');
  const exact = await setTime(sm.token, a.id, '13:30', '14:30');
  assert.equal(exact.status, 200, JSON.stringify(exact.body));
  assert.equal(exact.body.warning, null, 'sesuai durasi: tanpa peringatan');
  assert.equal(slotOf(exact.body, a.id), '13:30');
  const longer = await setTime(sm.token, a.id, '13:30', '15:00');
  assert.match(longer.body.warning, /lebih 30 menit dari durasi istirahat 1 jam/);
  const g = longer.body.slots.find((s) => s.crew.some((c) => c.employeeId === a.id));
  assert.equal(`${g.start}-${g.end}`, '13:30-15:00', 'jam selesai manual tersimpan sendiri, tidak tergabung dengan 13:30-14:30');

  // Tablet cabang: tanpa wajah / PIN
  const dev = await pairDevice(admin, outlet.id);
  const tab = (body) => http('POST', '/kiosk/break-times', { token: dev.token, body });
  const list = await tab({});
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.equal(list.body.slots.reduce((n, s) => n + s.crew.length, 0), 2);
  const shorter = await tab({ change: { employeeId: b.id, start: '14:15', end: '14:45' } });
  assert.equal(shorter.status, 200, JSON.stringify(shorter.body));
  assert.match(shorter.body.warning, /kurang 30 menit/);
  assert.equal(slotOf(shorter.body, b.id), '14:15');
  const other = await createOutlet(admin);
  const stranger = await person(admin, other);
  assert.equal((await tab({ change: { employeeId: stranger.id, start: '14:00', end: '15:00' } })).status, 404, 'kru cabang lain');

  // Sudah mulai istirahat: tidak bisa diubah
  const att = sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime",status) values (gen_random_uuid(),'${b.id}','${outlet.id}','${today}', now(), 'PRESENT') returning id`).split('\n')[0];
  sql(`insert into "AttendanceBreak"(id,"attendanceId","startBreak") values (gen_random_uuid(),'${att}', now() at time zone 'utc')`);
  const after = await tab({ change: { employeeId: b.id, start: '15:00', end: '16:00' } });
  assert.equal(after.status, 400);
  assert.match(after.body.message, /sudah mulai istirahat/);
}]);

checks.push(['mode manual: tanpa jendela, tidak dibagi otomatis, kru belum diatur sampai jamnya diisi', async ({ admin }) => {
  const outlet = await createOutlet(admin);
  const put = await http('PUT', `/outlets/${outlet.id}`, { token: admin, body: { breakLimitMins: 180, breakRosterEnabled: true, breakManual: true, breakWindowStart: null, breakWindowEnd: null } });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.equal(put.body.breakManual, true);
  const [a, b] = [await person(admin, outlet), await person(admin, outlet)];
  [a, b].forEach(schedule);
  const v = await http('GET', `/break-roster/${outlet.id}?date=${today}`, { token: admin });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  assert.equal(v.body.enabled, true);
  assert.equal(v.body.manual, true);
  assert.equal(v.body.slots.length, 0, 'tidak dibagi otomatis');
  assert.deepEqual(v.body.unset.map((c) => c.employeeId).sort(), [a.id, b.id].sort());
  assert.equal((await http('POST', `/break-roster/${outlet.id}/regenerate`, { token: admin, body: { date: today } })).status, 400, 'bagi ulang ditolak');

  const set = await http('PUT', `/break-roster/${outlet.id}/time`, { token: admin, body: { date: today, employeeId: a.id, start: '12:00', end: '15:00' } });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  assert.equal(set.body.warning, null, '3 jam = durasi');
  assert.equal(slotOf(set.body, a.id), '12:00');
  assert.deepEqual(set.body.unset.map((c) => c.employeeId), [b.id]);

  const dev = await pairDevice(admin, outlet.id);
  const tab = await http('POST', '/kiosk/break-times', { token: dev.token, body: { change: { employeeId: b.id, start: '13:00', end: '15:30' } } });
  assert.equal(tab.status, 200, JSON.stringify(tab.body));
  assert.match(tab.body.warning, /kurang 30 menit dari durasi istirahat 3 jam/);
  assert.equal(tab.body.unset.length, 0);
  const boot = await http('GET', '/kiosk/bootstrap', { token: dev.token });
  assert.equal(boot.status, 200);
  assert.ok(boot.body.breakRoster, 'tablet tahu cabang memakai giliran');
}]);

checks.push(['mode pengawas tablet: lihat, rekapan, atur istirahat; absen ditolak; hanya pengawas dan cabang izinnya', async ({ admin }) => {
  const outlet = await createOutlet(admin);
  const put = await http('PUT', `/outlets/${outlet.id}`, { token: admin, body: { breakLimitMins: 60, breakRosterEnabled: true, breakManual: true } });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  const crew = await person(admin, outlet);
  schedule(crew);
  const as = (token, outletId = outlet.id) => ({ token, headers: { 'X-Kiosk-Outlet': outletId } });

  const boot = await http('GET', '/kiosk/bootstrap', as(admin));
  assert.equal(boot.status, 200, JSON.stringify(boot.body));
  assert.equal(boot.body.outlet.id, outlet.id);
  assert.equal((await http('GET', '/kiosk/outlet-recap', as(admin))).status, 200);
  const set = await http('POST', '/kiosk/break-times', { ...as(admin), body: { change: { employeeId: crew.id, start: '13:00', end: '14:00' } } });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  assert.equal(slotOf(set.body, crew.id), '13:00');

  const ev = await http('POST', '/kiosk/events', { ...as(admin), body: { events: [] } });
  assert.equal(ev.status, 403, 'absen dari mode pengawas ditolak');
  assert.match(ev.body.message, /Mode pengawas/);
  assert.equal((await http('POST', '/kiosk/identify', { ...as(admin), body: {} })).status, 403);

  const sm = await person(admin, outlet, { role: 'STORE_MANAGER' });
  assert.equal((await http('GET', '/kiosk/bootstrap', as(sm.token))).status, 403, 'Kepala Cabang bukan pengawas');
  const spv = await person(admin, outlet, { role: 'AREA_MANAGER' });
  const other = await createOutlet(admin);
  sql(`update "User" set "outletScope"=ARRAY['${other.id}'] where id='${spv.userId}'`);
  assert.equal((await http('GET', '/kiosk/bootstrap', as(spv.token))).status, 403, 'di luar cabang izinnya');
  assert.equal((await http('GET', '/kiosk/bootstrap', as(spv.token, other.id))).status, 200, 'cabang izinnya');
  assert.equal((await http('GET', '/kiosk/bootstrap', as('bukan-token'))).status, 401);
}]);

checks.push(['Telegram: pesan pagi ke Kepala Cabang dan kru, /istirahat, simulasi hanya ke pengirim', async ({ admin, outlet, crew }) => {
  const sm = await person(admin, outlet, { role: 'STORE_MANAGER' });
  const smChat = `br-sm-${Date.now()}`;
  const crewChat = `br-crew-${Date.now()}`;
  const adminChat = `br-admin-${Date.now()}`;
  const adminId = sql(`select id from "User" where username='${process.env.E2E_ADMIN_USER}'`);
  linkChat(sm.userId, smChat);
  linkChat(crew[0].userId, crewChat);
  try {
    const r = await http('POST', '/break-roster/resend-today', { token: admin });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.ok(r.body.outlets >= 1);
    const v = (await http('GET', `/break-roster/${outlet.id}?date=${today}`, { token: admin })).body;
    const summary = await messageTo(smChat, `Giliran istirahat · ${outlet.name}`);
    assert.ok(summary, 'ringkasan ke Kepala Cabang');
    for (const s of v.slots) assert.ok(summary.text.includes(`${s.start}–${s.end}`));
    const mine = v.slots.find((s) => s.crew.some((c) => c.employeeId === crew[0].id));
    assert.ok(await messageTo(crewChat, `${mine.start}–${mine.end} (60 menit)`), 'giliran sendiri ke kru');
    assert.equal(sent.filter((m) => m.chat_id === crewChat && m.text.includes(outlet.name)).length, 0, 'kru tidak menerima daftar seluruh cabang');

    await webhook(crewChat, '/istirahat');
    assert.ok(await messageTo(crewChat, `Istirahat hari ini di ${outlet.name}: ${mine.start}–${mine.end}`));
    const before = sent.filter((m) => m.chat_id === smChat).length;
    await webhook(smChat, '/istirahat');
    await sleep(500);
    assert.equal(sent.filter((m) => m.chat_id === smChat).length, before + 1);
    await webhook('br-unknown', '/istirahat');
    assert.ok(await messageTo('br-unknown', 'belum terhubung'));

    const body = { date: today, breakWindowStart: '14:00', breakWindowEnd: '16:00', breakLimitMins: 60 };
    const notLinked = await http('POST', `/break-roster/${outlet.id}/simulate/telegram`, { token: admin, body });
    assert.equal(notLinked.body.sent, false);
    linkChat(adminId, adminChat);
    const crewMsgs = sent.filter((m) => m.chat_id === crewChat).length;
    const sim = await http('POST', `/break-roster/${outlet.id}/simulate/telegram`, { token: admin, body });
    assert.equal(sim.body.sent, true, JSON.stringify(sim.body));
    const simMsg = await messageTo(adminChat, 'SIMULASI');
    assert.ok(simMsg && simMsg.text.includes('14:00–15:00') && simMsg.text.includes('15:00–16:00'));
    assert.equal(sent.filter((m) => m.chat_id === crewChat).length, crewMsgs, 'simulasi tidak ke kru');
  } finally {
    sql(`delete from "TelegramLink" where "chatId" like 'br-%'`);
  }
}]);

const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
assert.equal(login.status, 201);
const ctx = { admin: login.body.accessToken };
const suffix = Date.now().toString(36).toUpperCase();
ctx.outlet = await createOutlet(ctx.admin, `${suffix}IA`);
ctx.outlet2 = await createOutlet(ctx.admin, `${suffix}IB`);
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
server.close();
process.exit(failed ? 1 : 0);
