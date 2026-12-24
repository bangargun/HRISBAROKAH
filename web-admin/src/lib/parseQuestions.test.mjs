import test from 'node:test';
import assert from 'node:assert/strict';
import { PASTE_EXAMPLE, parseQuestions } from './parseQuestions.ts';

test('contoh di layar terbaca', () => {
  assert.deepEqual(parseQuestions(PASTE_EXAMPLE), {
    questions: [{ prompt: 'Berapa lama cuci tangan dengan sabun?', options: ['5 detik', '20 detik'], correctIndex: 1 }],
    errors: [],
  });
});

test('variasi penulisan, baris terpotong, sumber, dan CRLF', () => {
  const { questions, errors } = parseQuestions(
    '**1) Suhu chiller\r\nyang benar?**\r\n\r\na) 1 sampai\r\n4.5 derajat\r\nb) 10 derajat\r\nKunci jawaban: a\r\nSumber: halaman 3\r\n\r\nSoal 2: Benar?\r\n- (A) Ya\r\n- (B) Tidak\r\n**Jawaban: B. Tidak**',
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(questions, [
    { prompt: 'Suhu chiller yang benar?', options: ['1 sampai 4.5 derajat', '10 derajat'], correctIndex: 0 },
    { prompt: 'Benar?', options: ['Ya', 'Tidak'], correctIndex: 1 },
  ]);
});

test('yang meragukan ditolak, tidak ditebak', () => {
  const err = (t) => parseQuestions(t).errors.join(' | ');
  assert.match(err('1. X?\nA. a\nB. b\n2. Y?\nA. a\nB. b\nKunci: A'), /Soal 1: baris "Kunci:" belum ada/);
  assert.match(err('1. X?\nA. a\nB. b\nKunci: D'), /pilihan yang tidak ada/);
  assert.match(err('1. X?\nA. a\nKunci: A'), /2 sampai 5 pilihan/);
  assert.match(err('1. X?\nA. a\nC. c\nKunci: A'), /tidak urut/);
  assert.match(err('1. X?\nA. a\nB. b\nKunci: A\nSoal tanpa nomor?\nA. a'), /tidak dikenali/);
  assert.match(err('1. X?\n2. Y?\nA. a\nB. b\nKunci: A'), /Soal 1: harus punya 2 sampai 5/);
  assert.match(err('Judul kuis\n1. X?'), /bukan awal soal/);
  assert.match(err(`1. ${'x'.repeat(501)}\nA. a\nB. b\nKunci: A`), /500 huruf/);
  assert.match(err('  \n'), /Belum ada soal/);
});
