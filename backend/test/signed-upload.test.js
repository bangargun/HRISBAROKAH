const test = require('node:test');
const assert = require('node:assert/strict');
process.env.JWT_SECRET = 'uji';
const { signUploadPath, verifyUpload } = require('../dist/common/utils/signed-upload.util');
const { signUploads } = require('../dist/common/interceptors/sign-uploads.interceptor');

const P = '/uploads/attendance/2026-12-25/a.jpg';
const parts = (url) => { const u = new URL(url, 'http://x'); return [u.pathname, u.searchParams.get('e'), u.searchParams.get('s')]; };

test('alamat foto: berlaku 24-48 jam, tidak bisa dipakai untuk foto lain atau diperpanjang', () => {
  const now = Date.parse('2026-12-25T23:59:00Z');
  const [path, e, s] = parts(signUploadPath(P, now));
  assert.equal(verifyUpload(path, e, s, now + 24 * 3600e3), true);
  assert.equal(verifyUpload(path, e, s, now + 48 * 3600e3), false);
  assert.equal(verifyUpload(P.replace('a.jpg', 'b.jpg'), e, s, now), false);
  assert.equal(verifyUpload(path, String(Number(e) + 1), s, now), false);
  assert.equal(verifyUpload(path, undefined, undefined, now), false);
  assert.equal(verifyUpload(path, [e], s, now), false);
});

test('jawaban API: path di dalam daftar dan objek ditandatangani sekali, nilai lain tetap', () => {
  const date = new Date();
  const out = signUploads({ a: [{ photoUrl: P, at: date }], note: 'lihat /uploads/x', n: null });
  assert.match(out.a[0].photoUrl, /^\/uploads\/attendance\/.*\?e=\d+&s=/);
  assert.equal(out.a[0].at, date);
  assert.deepEqual([out.note, out.n], ['lihat /uploads/x', null]);
  const once = out.a[0].photoUrl;
  assert.equal(signUploads(out).a[0].photoUrl, once);
});
