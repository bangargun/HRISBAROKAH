import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Berkasnya mengimpor React dan api; yang diuji hanya fungsi murninya
const src = readFileSync(new URL('./lateCrew.ts', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^export const (LateCrewContext|useLateCrew) .*$/gm, '');
const { intlPhone, waLink } = await import(`data:text/javascript,${encodeURIComponent(ts.transpileModule(src, { compilerOptions: { module: 'esnext', target: 'es2022' } }).outputText)}`);

test('nomor HP ditulis dengan berbagai cara', () => {
  for (const n of ['0812-3456-7890', '+62 812 3456 7890', '6281234567890', '81234567890']) assert.equal(intlPhone(n), '6281234567890');
  for (const n of ['', '0800', '-', '12345678901']) assert.equal(intlPhone(n), null);
});

test('pesan WhatsApp sesuai kejadiannya', () => {
  const p = { fullName: 'Contoh Rani', since: '2026-12-25T02:00:00Z', minutes: 7, breakLimitMins: 60 };
  const text = (kind) => new URL(waLink('628123', { ...p, kind }, 'Contoh Budi')).searchParams.get('text');
  assert.equal(text('CLOCK_IN'), 'Halo Contoh Rani, saya Contoh Budi. Jam masuk 09.00 sudah lewat 7 menit dan Anda belum absen masuk. Apakah ada kendala?');
  assert.match(text('BREAK'), /istirahat 60 menit sudah lewat 7 menit/);
});
