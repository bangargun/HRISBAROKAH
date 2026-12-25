import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const src = readFileSync(new URL('./trainingBond.ts', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^export const bondSummary.*$/m, '');
const js = ts.transpileModule(`const BACKEND_ORIGIN = 'http://api';\n${src}`, { compilerOptions: { module: 'ESNext', target: 'ES2020' } }).outputText;
const { timeLeft, bondHtml } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('sisa ikatan dalam tahun, bulan, hari', () => {
  assert.equal(timeLeft('2027-08-20', '2029-01-09'), '1 tahun 4 bulan 20 hari');
  assert.equal(timeLeft('2027-01-31', '2027-02-28'), '1 bulan');
  assert.equal(timeLeft('2027-01-01', '2027-01-04'), '3 hari');
});

test('surat: teks dari data tidak menjadi HTML', () => {
  const html = bondHtml({ docNumber: '1', state: 'PENDING', points: ['<script>x</script>'], employeeName: '<b>A</b>', positionTitle: 'P', outletName: 'O', signatoryName: 'M', signatoryRole: 'Manager', createdAt: '2027-01-01T00:00:00Z', signedAt: null }, '');
  assert.ok(!html.includes('<script>') && !html.includes('<b>A</b>'));
});
