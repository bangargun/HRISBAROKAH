// Libur nasional resmi terisi saat server pertama kali menyala (lihat holidays.service.ts).
import assert from 'node:assert/strict';

const API = process.env.E2E_API;
const call = async (method, path, token, body) => {
  const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const { body: session } = await call('POST', '/auth/login', null, { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS });
const year = async (y) => (await call('GET', `/holidays?year=${y}`, session.accessToken)).body;

const y26 = await year(2026);
const y27 = await year(2027);
// Jumlah hari libur menurut SKB 3 Menteri: 17 (2026) dan 18 (2027)
assert.equal(y26.length, 17);
assert.equal(y27.length, 18);
assert.deepEqual(y26.at(-1), { ...y26.at(-1), date: '2026-12-25', religious: true });
assert.ok(y27.some((h) => h.date === '2027-03-10' && h.religious));
assert.ok(!y27.some((h) => h.date === '2027-03-09'), 'cuti bersama tidak ikut');
assert.deepEqual([...y26, ...y27].filter((h) => !h.religious).map((h) => h.date.slice(5)), ['01-01', '05-01', '06-01', '08-17', '01-01', '05-01', '06-01', '08-17']);
console.log('PASS libur nasional 2026 dan 2027 terisi otomatis');
