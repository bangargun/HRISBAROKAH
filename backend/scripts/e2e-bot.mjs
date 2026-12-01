// Uji menu bot Telegram per cabang (server Telegram palsu di 3199): pilih cabang, kehadiran,
// jadwal istirahat lewat tombol, rekap, dan jadwal istirahat di data tablet.
// Jalankan lewat deploy/check.sh (backend dengan Telegram palsu, lihat e2e-notify.mjs).
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createOutlet, http, pairDevice, sql } from './e2e-kiosk.mjs';

if (!process.env.E2E_TELEGRAM) {
  console.log('Lewati: jalankan lewat deploy/check.sh (butuh backend dengan Telegram palsu)');
  process.exit(0);
}

const calls = [];
const server = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const method = req.url.split('/').pop();
    calls.push({ method, ...(body ? JSON.parse(body) : {}) });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (method === 'getMe') return res.end(JSON.stringify({ ok: true, result: { username: 'hris_test_bot' } }));
    res.end(JSON.stringify({ ok: true, result: true }));
  });
});
await new Promise((r) => server.listen(3199, '127.0.0.1', r));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = { 'X-Telegram-Bot-Api-Secret-Token': 'e2e-webhook-secret' };
const command = (chat, text) =>
  http('POST', '/telegram/webhook', { headers, body: { message: { text, chat: { id: chat, type: 'private' } } } });
let cbSeq = 0;
/** Tekan tombol; mengembalikan layar baru (editMessageText) dan jawaban callback. */
async function press(chat, data) {
  const id = `cb${cbSeq++}`;
  const from = calls.length;
  const r = await http('POST', '/telegram/webhook', {
    headers,
    body: { callback_query: { id, data, message: { message_id: 7, chat: { id: chat, type: 'private' } } } },
  });
  assert.equal(r.status, 200);
  await sleep(50);
  const after = calls.slice(from);
  const screen = after.find((c) => (c.method === 'editMessageText' || c.method === 'sendMessage') && String(c.chat_id) === chat);
  const answer = after.find((c) => c.method === 'answerCallbackQuery' && c.callback_query_id === id);
  return { text: screen?.text ?? '', buttons: (screen?.reply_markup?.inline_keyboard ?? []).flat(), answer: answer?.text };
}
async function lastMenu(chat, from) {
  await sleep(100);
  const m = calls.slice(from).find((c) => c.method === 'sendMessage' && String(c.chat_id) === chat);
  return { text: m?.text ?? '', buttons: (m?.reply_markup?.inline_keyboard ?? []).flat() };
}

const [P1, P2] = sql(`select id from "Position" order by title limit 2`).split('\n');
const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
let seq = 0;
async function person(admin, outlet, { role = 'EMPLOYEE', name, positionId = P1 } = {}) {
  const tag = `${Date.now().toString(36)}t${seq++}`;
  const username = `bt.${tag}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username, password: 'bt-pass-1234', role, nik: `T${tag}`, fullName: name ?? `Kru ${tag}`, phone: '0800', outletId: outlet.id, positionId, joinDate: '2025-01-01' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { id: r.body.id, userId: r.body.user.id, name: r.body.fullName };
}
const link = (userId, chat) => sql(`insert into "TelegramLink"("userId","chatId") values ('${userId}','${chat}')`);
const schedule = (p) => sql(`insert into "ShiftSchedule"(id,"employeeId",date) values (gen_random_uuid(),'${p.id}','${today}')`);

const checks = [];

checks.push(['menu: atasan memilih cabang, Kepala Cabang langsung cabangnya, kru ditolak, tombol cabang lain ditolak', async (ctx) => {
  const { admin, outlet, outlet2 } = ctx;
  const adminId = sql(`select id from "User" where username='${process.env.E2E_ADMIN_USER}'`);
  link(adminId, ctx.adminChat);
  const from = calls.length;
  await command(ctx.adminChat, '/menu');
  const menu = await lastMenu(ctx.adminChat, from);
  assert.match(menu.text, /Pilih cabang/);
  assert.ok(menu.buttons.some((b) => b.callback_data === `o:${outlet.code}`) && menu.buttons.some((b) => b.callback_data === `o:${outlet2.code}`));
  const om = await press(ctx.adminChat, `o:${outlet.code}`);
  assert.ok(om.text.includes(outlet.name));
  assert.deepEqual(
    om.buttons.map((b) => b.callback_data.split(':')[0]).sort(),
    ['ah', 'am', 'br', 'br', 'm', 'rc', 'rm'].sort(),
  );

  const sm = await person(admin, outlet2, { role: 'STORE_MANAGER' });
  link(sm.userId, ctx.smChat);
  const from2 = calls.length;
  await command(ctx.smChat, '/menu');
  const smMenu = await lastMenu(ctx.smChat, from2);
  assert.ok(smMenu.text.includes(outlet2.name), 'langsung ke cabangnya');
  assert.ok(!smMenu.buttons.some((b) => b.callback_data === 'm'), 'tanpa Ganti cabang');
  const forged = await press(ctx.smChat, `ah:${outlet.code}`);
  assert.equal(forged.answer, 'Cabang tidak tersedia untuk akun Anda.');
  assert.ok(!forged.text.includes('Kehadiran ·'));

  const crew = await person(admin, outlet);
  link(crew.userId, ctx.crewChat);
  const from3 = calls.length;
  await command(ctx.crewChat, '/menu');
  await sleep(150);
  assert.ok(calls.slice(from3).some((c) => String(c.chat_id) === ctx.crewChat && /hanya untuk Super Admin/.test(c.text ?? '')));
}]);

checks.push(['kehadiran hari ini dan bulan ini: hadir, terlambat, sakit, belum absen', async (ctx) => {
  const { admin, outlet } = ctx;
  const ontime = await person(admin, outlet, { name: 'Andi Tepat' });
  const late = await person(admin, outlet, { name: 'Budi Telat' });
  const sick = await person(admin, outlet, { name: 'Citra Sakit' });
  const absent = await person(admin, outlet, { name: 'Dedi Belum' });
  for (const p of [ontime, late, sick, absent]) schedule(p);
  const att = (p, lateMin) =>
    sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime",status,"lateMinutes",source) values (gen_random_uuid(),'${p.id}','${outlet.id}','${today}', now() at time zone 'utc','${lateMin ? 'LATE' : 'PRESENT'}',${lateMin},'TABLET')`);
  att(ontime, 0);
  att(late, 12);
  sql(`insert into "EmployeeRequest"(id,"employeeId",type,status,"startDate","endDate","totalDays",reason,"updatedAt") values (gen_random_uuid(),'${sick.id}','SAKIT','APPROVED','${today}','${today}',1,'demam',now())`);

  const t = await press(ctx.adminChat, `ah:${outlet.code}`);
  assert.match(t.text, /Dijadwalkan 4/);
  assert.match(t.text, /Hadir 2 \(tepat waktu 1, terlambat 1\)/);
  assert.match(t.text, /Sakit 1 · 📝 Izin 0 · 🏖 Cuti 0/);
  assert.match(t.text, /Belum absen 1: Dedi Belum/);
  assert.match(t.text, /Sakit: Citra Sakit/);
  assert.match(t.text, /Terlambat: Budi Telat \(12 mnt/);

  const m = await press(ctx.adminChat, `am:${outlet.code}`);
  assert.match(m.text, /Hadir 2 · ⏰ Terlambat 1 kali \(12 menit\)/);
  assert.match(m.text, /Sakit 1/);
  assert.ok(m.text.includes('Budi Telat  1 · 1 · 0 · 0 · 0 · 0'), m.text);
  assert.ok(m.text.includes('Citra Sakit  0 · 0 · 1 · 0 · 0 · 0'), m.text);
  ctx.crew = [ontime, late, sick, absent];
}]);

checks.push(['jadwal istirahat: sesi 3 jam, pilih kru lewat tombol, bagi ulang, rekap, data tablet', async (ctx) => {
  const { admin, outlet } = ctx;
  const notReady = await press(ctx.adminChat, `br:${outlet.code}:t`);
  assert.match(notReady.text, /belum aktif/);
  const put = await http('PUT', `/outlets/${outlet.id}`, {
    token: admin,
    body: { breakLimitMins: 180, breakWindowStart: '12:00', breakWindowEnd: '18:00', breakRosterEnabled: true, weekdayWorkEnd: '22:00', weekendWorkEnd: '22:00', holidayWorkEnd: '22:00' },
  });
  assert.equal(put.status, 200, JSON.stringify(put.body));

  const r = await press(ctx.adminChat, `br:${outlet.code}:t`);
  assert.match(r.text, /Sesi 3 jam/);
  // Kru yang sakit hari ini tidak dapat giliran: 3 kru dibagi 2 sesi
  assert.match(r.text, /12:00–15:00 \([12]\)/);
  assert.match(r.text, /15:00–18:00 \([12]\)/);
  assert.ok(!r.text.includes(ctx.crew[2].name), 'kru sakit tidak dapat giliran');
  assert.ok(r.buttons.some((b) => b.callback_data === `bs:${outlet.code}:t:1`));

  const s = await press(ctx.adminChat, `bs:${outlet.code}:t:1`);
  const crewButtons = s.buttons.filter((b) => b.callback_data.startsWith('bm:'));
  assert.equal(crewButtons.length, 3);
  const toMove = crewButtons.find((b) => !b.text.startsWith('✅'));
  const name = toMove.text;
  const moved = await press(ctx.adminChat, toMove.callback_data);
  assert.equal(moved.answer, `${name} → 15:00–18:00`);
  assert.ok(moved.buttons.some((b) => b.text === `✅ ${name}`));
  const start = sql(`select to_char(r."startAt" at time zone 'utc' at time zone 'Asia/Jakarta','HH24:MI') from "BreakRoster" r join "EmployeeProfile" p on p.id=r."employeeId" where p."fullName"='${name}'`);
  assert.equal(start, '15:00');

  const regen = await press(ctx.adminChat, `bg:${outlet.code}:t`);
  assert.equal(regen.answer, 'Giliran dibagi ulang');
  assert.match(regen.text, /12:00–15:00 \([12]\)/);

  const tomorrow = await press(ctx.adminChat, `br:${outlet.code}:b`);
  assert.match(tomorrow.text, /Besok/);
  assert.match(tomorrow.text, /Jadwal kru tanggal ini belum dibuat/);

  // Rekap: satu istirahat lewat batas
  const [crew] = ctx.crew;
  const attId = sql(`select id from "Attendance" where "employeeId"='${crew.id}'`);
  sql(`insert into "AttendanceBreak"(id,"attendanceId","startBreak","endBreak","totalMinutes","isOverLimit","overLimitMins") values (gen_random_uuid(),'${attId}', now() at time zone 'utc' - interval '200 minutes', now() at time zone 'utc' - interval '5 minutes', 195, true, 15)`);
  const rc = await press(ctx.adminChat, `rc:${outlet.code}`);
  assert.match(rc.text, /Andi Tepat \[sesi \d\d:00–\d\d:00\]: \d\d:\d\d–\d\d:\d\d \(195 mnt, lewat 15 mnt\)/);
  assert.match(rc.text, /Dedi Belum \[sesi .*\]: belum istirahat/);
  const rm = await press(ctx.adminChat, `rm:${outlet.code}`);
  assert.ok(rm.text.includes('Andi Tepat  1 · 1 · 15 · 0'), rm.text);

  // Data tablet memuat jadwal istirahat hari ini
  const dev = await pairDevice(admin, outlet.id, 'Tablet Bot');
  const boot = await http('GET', '/kiosk/bootstrap', { token: dev.token });
  assert.equal(boot.status, 200);
  assert.equal(boot.body.breakRoster.durationMins, 180);
  assert.deepEqual(boot.body.breakRoster.sessions.map((x) => [x.start, x.end]), [['12:00', '15:00'], ['15:00', '18:00']]);
  assert.equal(boot.body.breakRoster.sessions.reduce((n, x) => n + x.crew.length, 0), 3);
  assert.equal(new Date(boot.body.breakRoster.sessions[0].startAt).getTime(), Date.parse(`${today}T12:00:00+07:00`));
  const other = await pairDevice(admin, ctx.outlet2.id, 'Tablet Lain');
  assert.equal((await http('GET', '/kiosk/bootstrap', { token: other.token })).body.breakRoster, null, 'cabang tanpa giliran');
}]);

const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
assert.equal(login.status, 201);
const stamp = Date.now();
const ctx = { admin: login.body.accessToken, adminChat: `bt-admin-${stamp}`, smChat: `bt-sm-${stamp}`, crewChat: `bt-crew-${stamp}` };
const suffix = stamp.toString(36).toUpperCase();
ctx.outlet = await createOutlet(ctx.admin, `${suffix}MA`);
ctx.outlet2 = await createOutlet(ctx.admin, `${suffix}MB`);
let failed = 0;
try {
  for (const [name, fn] of checks) {
    try {
      await fn(ctx);
      console.log(`PASS ${name}`);
    } catch (e) {
      failed++;
      console.log(`FAIL ${name} :: ${String(e.message).split('\n')[0]} ${e.actual !== undefined ? `(actual=${JSON.stringify(e.actual)} expected=${JSON.stringify(e.expected)})` : ''}`);
    }
  }
} finally {
  sql(`delete from "TelegramLink" where "chatId" like 'bt-%'`);
  server.close();
}
process.exit(failed ? 1 : 0);
