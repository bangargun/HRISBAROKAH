// Uji pantau tablet, jadwal sholat, Knowledge, Al-Qur'an (equran.id palsu di port 3198),
// kotak masuk, pengumuman dan teks berjalan.
// Backend dijalankan dengan QURAN_API_BASE=http://127.0.0.1:3198 (lihat deploy/check.sh).
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createOutlet, http, pairDevice, sql } from './e2e-kiosk.mjs';

const API = process.env.E2E_API;
const FACE = readFileSync(new URL('../test/fixtures/face-a.jpg', import.meta.url)).toString('base64');
const positionId = sql(`select id from "Position" limit 1`);
let seq = 0;

// equran.id palsu: 114 surah, surah n berisi n ayat (diperkecil)
const quranHits = [];
const quran = createServer((req, res) => {
  quranHits.push(req.url);
  const send = (data) => res.end(JSON.stringify({ code: 200, message: 'ok', data }));
  const head = (n) => ({ nomor: n, nama: `سورة ${n}`, namaLatin: `Surah ${n}`, jumlahAyat: n === 1 ? 7 : 3, tempatTurun: 'Mekah', arti: `Arti ${n}` });
  if (req.url === '/surat') return send(Array.from({ length: 114 }, (_, i) => head(i + 1)));
  // api.myquran.com palsu: dua wilayah, jadwal tetap setiap hari
  const ok = (data) => res.end(JSON.stringify({ status: true, data }));
  if (req.url === '/sholat/kota/semua') return ok([{ id: '1709', lokasi: 'KOTA DENPASAR' }, { id: '0201', lokasi: 'KAB. ASAHAN' }]);
  const j = req.url.match(/^\/sholat\/jadwal\/(\d{4})\/(\d{4})\/(\d{2})$/);
  if (j && ['1709', '0201'].includes(j[1])) {
    const n = new Date(Date.UTC(Number(j[2]), Number(j[3]), 0)).getUTCDate();
    const t = { imsak: '04:47', subuh: '04:57', terbit: '06:16', dhuha: '06:45', dzuhur: '12:19', ashar: '15:43', maghrib: '18:18', isya: '19:33' };
    return ok({
      id: Number(j[1]),
      lokasi: j[1] === '1709' ? 'KOTA DENPASAR' : 'KAB. ASAHAN',
      daerah: j[1] === '1709' ? 'BALI' : 'SUMATERA UTARA',
      jadwal: Array.from({ length: n }, (_, i) => ({ ...t, date: `${j[2]}-${j[3]}-${String(i + 1).padStart(2, '0')}` })),
    });
  }
  const m = req.url.match(/^\/surat\/(\d+)$/);
  if (m) {
    const h = head(Number(m[1]));
    return send({ ...h, ayat: Array.from({ length: h.jumlahAyat }, (_, i) => ({ nomorAyat: i + 1, teksArab: 'ٱلْحَمْدُ', teksLatin: 'al-ḥamdu', teksIndonesia: `Ayat ${i + 1}`, audio: {} })) });
  }
  res.statusCode = 404;
  res.end('{}');
});
await new Promise((r) => quran.listen(3198, '127.0.0.1', r));

async function person(admin, outlet, role = 'EMPLOYEE') {
  const tag = `${Date.now().toString(36)}t${seq++}`;
  const username = `ct.${tag}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username, password: 'ct-pass-1234', role, nik: `T${tag}`, fullName: `Kru ${tag}`, phone: '0800', outletId: outlet.id, positionId, joinDate: '2026-01-01' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username, password: 'ct-pass-1234' } });
  return { id: r.body.id, userId: r.body.user.id, token: login.body.accessToken };
}

const checks = [];

checks.push(['pantau tablet: status, papan tanpa data wajah/PIN, absen terbaru; kepala cabang hanya cabangnya', async ({ admin, outlet, outlet2 }) => {
  const device = await pairDevice(admin, outlet.id, 'Tablet Kasir');
  await http('GET', '/kiosk/bootstrap', { headers: { Authorization: `Bearer ${device.token}` } });
  await person(admin, outlet);
  const m = await http('GET', `/kiosk-monitor/${outlet.id}`, { token: admin });
  assert.equal(m.status, 200, JSON.stringify(m.body));
  assert.deepEqual(m.body.devices.map((d) => [d.name, d.online]), [['Tablet Kasir', true]]);
  assert.ok(m.body.board.roster.length >= 1);
  assert.ok(m.body.board.roster.every((r) => r.embeddings.length === 0 && r.hasPin === false));
  assert.ok(Array.isArray(m.body.events));
  const sm = await person(admin, outlet2, 'STORE_MANAGER');
  assert.equal((await http('GET', `/kiosk-monitor/${outlet.id}`, { token: sm.token })).status, 403);
  assert.equal((await http('GET', `/kiosk-monitor/${outlet2.id}`, { token: sm.token })).status, 200);
  const crew = await person(admin, outlet);
  assert.equal((await http('GET', `/kiosk-monitor/${outlet.id}`, { token: crew.token })).status, 403);
}]);

checks.push(['jadwal sholat: lima waktu berurutan di zona cabang, hari ini dan besok', async ({ admin, outlet }) => {
  const crew = await person(admin, outlet); // cabang uji di Jakarta (-6.2, 106.8)
  const p = await http('GET', '/prayer-times/my', { token: crew.token });
  assert.equal(p.status, 200, JSON.stringify(p.body));
  assert.equal(p.body.zone, 'WIB');
  assert.equal(p.body.days.length, 2);
  const keys = p.body.days[0].times.map((t) => t.key);
  assert.deepEqual(keys, ['imsak', 'subuh', 'terbit', 'dzuhur', 'ashar', 'maghrib', 'isya']);
  const at = p.body.days[0].times.map((t) => Date.parse(t.at));
  assert.ok(at.every((t, i) => i === 0 || t > at[i - 1]), 'berurutan');
  const time = Object.fromEntries(p.body.days[0].times.map((t) => [t.key, t.time]));
  // Jakarta sepanjang tahun: Subuh 04:00-04:50, Dzuhur 11:35-12:10, Maghrib 17:40-18:20
  assert.ok(time.subuh >= '04:00' && time.subuh <= '04:50', time.subuh);
  assert.ok(time.dzuhur >= '11:35' && time.dzuhur <= '12:10', time.dzuhur);
  assert.ok(time.maghrib >= '17:40' && time.maghrib <= '18:20', time.maghrib);
  assert.equal(p.body.days[1].date > p.body.days[0].date, true);
}]);

checks.push(['jadwal sholat: cabang tanpa titik lokasi (0,0) tidak menampilkan jadwal yang salah', async ({ admin }) => {
  const o = await createOutlet(admin, `NOLOC${seq++}`);
  sql(`update "Outlet" set latitude=0, longitude=0 where id='${o.id}'`);
  const crew = await person(admin, o);
  const p = await http('GET', '/prayer-times/my', { token: crew.token });
  assert.equal(p.status, 404, JSON.stringify(p.body));
  assert.equal(p.body.message, 'Wilayah jadwal sholat cabang belum diatur');
}]);

checks.push(['jadwal sholat: wilayah cabang dari daftar Kemenag, jadwal resmi disimpan per bulan, zona dari provinsi', async ({ admin }) => {
  const o = await createOutlet(admin, `PRAY${seq++}`);
  const cities = await http('GET', '/prayer-times/cities', { token: admin });
  assert.equal(cities.status, 200, JSON.stringify(cities.body));
  assert.deepEqual(cities.body.map((c) => c.id), ['0201', '1709'], 'urut nama tanpa KAB./KOTA');
  const put = (prayerCityId) => http('PUT', `/outlets/${o.id}`, { token: admin, body: { prayerCityId } });
  assert.equal((await put('9999')).status, 400);
  const r = await put('0201');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.prayerCityName, 'KAB. ASAHAN');
  const crew = await person(admin, o);
  const p = await http('GET', '/prayer-times/my', { token: crew.token });
  assert.equal(p.status, 200, JSON.stringify(p.body));
  assert.equal(p.body.zone, 'WIB');
  assert.equal(p.body.location, 'Kab. Asahan');
  assert.equal(p.body.days.length, 2);
  const subuh = p.body.days[0].times.find((t) => t.key === 'subuh');
  assert.equal(subuh.time, '04:57');
  assert.equal(subuh.at, new Date(`${p.body.days[0].date}T04:57:00+07:00`).toISOString());
  assert.deepEqual(p.body.days[0].times.map((t) => t.key), ['imsak', 'subuh', 'terbit', 'dzuhur', 'ashar', 'maghrib', 'isya']);
  // Bulan yang sama tidak diambil ulang dari sumber
  const hits = quranHits.filter((u) => u.startsWith('/sholat/jadwal/0201')).length;
  await http('GET', '/prayer-times/my', { token: crew.token });
  assert.equal(quranHits.filter((u) => u.startsWith('/sholat/jadwal/0201')).length, hits);
  // Bali = WITA
  await put('1709');
  const bali = await http('GET', '/prayer-times/my', { token: crew.token });
  assert.equal(bali.body.zone, 'WITA');
  assert.equal(bali.body.days[0].times[1].at, new Date(`${bali.body.days[0].date}T04:57:00+08:00`).toISOString());
  // Dihapus: kembali ke titik lokasi cabang
  const cleared = await put('');
  assert.equal(cleared.body.prayerCityId, null);
  assert.equal((await http('GET', '/prayer-times/my', { token: crew.token })).body.method, 'Kemenag RI (Subuh 20°, Isya 18°)');
}]);

checks.push(['Al-Qur\'an: daftar dan surah diambil sekali dari sumber lalu disimpan', async ({ admin, outlet }) => {
  const crew = await person(admin, outlet);
  const list = await http('GET', '/quran', { token: crew.token });
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.equal(list.body.length, 114);
  assert.deepEqual(list.body[0], { number: 1, name: 'سورة 1', nameLatin: 'Surah 1', meaning: 'Arti 1', ayahCount: 7, place: 'Mekah' });
  const s = await http('GET', '/quran/1', { token: crew.token });
  assert.equal(s.body.ayahs.length, 7);
  assert.deepEqual(s.body.ayahs[0], { n: 1, arab: 'ٱلْحَمْدُ', latin: 'al-ḥamdu', id: 'Ayat 1' });
  const before = quranHits.length;
  await http('GET', '/quran', { token: crew.token });
  await http('GET', '/quran/1', { token: crew.token });
  assert.equal(quranHits.length, before, 'tidak mengambil ulang');
  assert.equal((await http('GET', '/quran/115', { token: crew.token })).status, 400);
}]);

checks.push(['Knowledge: HR menulis (dengan sampul), kru hanya melihat yang tampil', async ({ admin, outlet }) => {
  const crew = await person(admin, outlet);
  const body = { title: `Senyum Sapa Salam ${seq++}`, category: 'Pelayanan', body: 'Paragraf satu.\n\n- butir **satu**\n- butir dua', isPublished: true, cover: FACE };
  const a = await http('POST', '/knowledge', { token: admin, body });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  assert.match(a.body.coverUrl, /^\/uploads\/knowledge\//);
  assert.equal((await http('POST', '/knowledge', { token: crew.token, body })).status, 403);
  const hidden = await http('POST', '/knowledge', { token: admin, body: { ...body, title: 'Draf rahasia', isPublished: false } });
  const list = (await http('GET', '/knowledge/my', { token: crew.token })).body;
  assert.ok(list.some((x) => x.id === a.body.id));
  assert.ok(!list.some((x) => x.id === hidden.body.id));
  assert.equal(list[0].body, undefined, 'daftar tanpa isi');
  assert.equal((await http('GET', `/knowledge/my/${a.body.id}`, { token: crew.token })).body.body, body.body);
  assert.equal((await http('GET', `/knowledge/my/${hidden.body.id}`, { token: crew.token })).status, 404);
  // Ubah tanpa mengirim sampul: sampul tetap; null: dihapus
  const { cover, ...noCover } = body;
  assert.equal((await http('PUT', `/knowledge/${a.body.id}`, { token: admin, body: { ...noCover, title: 'Judul baru' } })).body.coverUrl, a.body.coverUrl);
  assert.equal((await http('PUT', `/knowledge/${a.body.id}`, { token: admin, body: { ...noCover, cover: null } })).body.coverUrl, null);
}]);

checks.push(['pengumuman: sasaran cabang, masa tayang, teks berjalan di aplikasi dan tablet, tanda dibaca', async ({ admin, outlet, outlet2 }) => {
  const crew = await person(admin, outlet);
  const other = await person(admin, outlet2);
  const t = `Rapat ${seq++}`;
  const all = await http('POST', '/announcements', { token: admin, body: { title: `${t} semua`, body: 'Rapat bulanan', outletIds: [], ticker: true } });
  assert.equal(all.status, 201, JSON.stringify(all.body));
  await http('POST', '/announcements', { token: admin, body: { title: `${t} cabang 2`, body: 'Khusus cabang 2', outletIds: [outlet2.id], ticker: false } });
  await http('POST', '/announcements', { token: admin, body: { title: `${t} nanti`, body: 'Belum tayang', outletIds: [], ticker: true, startsAt: new Date(Date.now() + 86_400_000).toISOString() } });
  await http('POST', '/announcements', { token: admin, body: { title: `${t} lewat`, body: 'Sudah lewat', outletIds: [], ticker: true, startsAt: '2026-01-01T00:00:00Z', endsAt: '2026-01-02T00:00:00Z' } });
  assert.equal((await http('POST', '/announcements', { token: crew.token, body: { title: 'x', body: 'x', outletIds: [], ticker: false } })).status, 403);

  const titles = (tok) => http('GET', '/inbox/my', { token: tok }).then((r) => r.body.map((m) => m.title).filter((x) => x.startsWith(t)));
  assert.deepEqual(await titles(crew.token), [`${t} semua`]);
  assert.deepEqual((await titles(other.token)).sort(), [`${t} cabang 2`, `${t} semua`].sort());
  const sum = (await http('GET', '/inbox/my/summary', { token: crew.token })).body;
  assert.ok(sum.ticker.some((x) => x.title === `${t} semua`));
  assert.ok(!sum.ticker.some((x) => x.title === `${t} nanti` || x.title === `${t} lewat`));

  const device = await pairDevice(admin, outlet.id, 'Tablet Teks');
  const boot = await http('GET', '/kiosk/bootstrap', { headers: { Authorization: `Bearer ${device.token}` } });
  assert.ok(boot.body.ticker.includes(`${t} semua`));
  assert.ok(!boot.body.ticker.includes(`${t} cabang 2`));

  const unread = sum.unread;
  assert.equal((await http('POST', `/inbox/${all.body.id}/read`, { token: crew.token })).status, 201);
  await http('POST', `/inbox/${all.body.id}/read`, { token: crew.token });
  assert.equal((await http('GET', '/inbox/my/summary', { token: crew.token })).body.unread, unread - 1);
  const adminRow = (await http('GET', '/announcements', { token: admin })).body.find((a) => a.id === all.body.id);
  assert.equal(adminRow.readCount, 1);
  assert.ok(adminRow.targetCount >= 2);
  // Pengumuman cabang lain tidak bisa ditandai oleh kru cabang ini
  const c2 = (await http('GET', '/inbox/my', { token: other.token })).body.find((m) => m.title === `${t} cabang 2`);
  assert.equal((await http('POST', `/inbox/${c2.id}/read`, { token: crew.token })).status, 404);
}]);

checks.push(['kotak masuk: hasil pengajuan kru masuk sebagai pesan pribadi', async ({ admin, outlet }) => {
  const crew = await person(admin, outlet);
  const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
  const req = await http('POST', '/requests/general', { token: crew.token, body: { type: 'IZIN', startDate: today, reason: 'Urusan keluarga' } });
  assert.equal(req.status, 201, JSON.stringify(req.body));
  await http('PATCH', `/requests/${req.body.id}/store-manager-review`, { token: admin, body: { action: 'REJECT', notes: 'Jadwal penuh' } });
  let msg;
  for (let i = 0; i < 20 && !msg; i++) {
    msg = (await http('GET', '/inbox/my', { token: crew.token })).body.find((m) => m.kind === 'PERSONAL');
    if (!msg) await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(msg, 'pesan masuk');
  assert.match(msg.title, /ditolak/);
  assert.match(msg.body, /Jadwal penuh/);
  const otherCrew = await person(admin, outlet);
  assert.ok(!(await http('GET', '/inbox/my', { token: otherCrew.token })).body.some((m) => m.id === msg.id), 'pesan pribadi tidak terlihat kru lain');
}]);

const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
assert.equal(login.status, 201);
const ctx = { admin: login.body.accessToken };
const suffix = Date.now().toString(36).toUpperCase();
ctx.outlet = await createOutlet(ctx.admin, `${suffix}TA`);
ctx.outlet2 = await createOutlet(ctx.admin, `${suffix}TB`);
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
quran.close();
process.exit(failed ? 1 : 0);
