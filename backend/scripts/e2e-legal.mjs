// Uji API Surat & Kontrak. Jalankan seperti e2e-kiosk.mjs (E2E_API, E2E_ADMIN_USER, E2E_ADMIN_PASS, E2E_DATABASE_URL).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

let seq = 0;
async function createPerson(admin, outletId, role, name, joinDate = '2026-01-01') {
  const positionId = sql(`select id from "Position" order by title limit 1`);
  const tag = `${Date.now().toString(36)}l${seq++}`;
  const username = `lg.${tag}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username, password: 'lg-pass-1234', role, nik: `L${tag}`, fullName: `${name} ${tag}`, phone: '0800', outletId, positionId, joinDate },
  });
  assert.equal(r.status, 201, `buat akun gagal: ${JSON.stringify(r.body)}`);
  sql(`update "EmployeeProfile" set "birthDate"='2000-02-01', gender='Perempuan', address='Jl. Uji 1' where id='${r.body.id}'`);
  const login = await http('POST', '/auth/login', { body: { username, password: 'lg-pass-1234' } });
  return { profileId: r.body.id, positionId, token: login.body.accessToken };
}

const jakarta = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(d);
const today = jakarta();
const future = jakarta(new Date(Date.now() + 10 * 86400_000));
const base = { title: 'Uji', effectiveDate: today, signatoryName: 'Direktur', signatoryRole: 'Direktur Operasional', contentBody: 'Isi surat uji.', subject: 'outlet baru' };
const issue = (token, body) => http('POST', '/legal-docs', { token, body: { ...base, ...body } });
const FACE = readFileSync(new URL('../test/fixtures/face-a.jpg', import.meta.url)).toString('base64');
const SIGNATURE = (await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="120"><path d="M20 90 Q60 10 90 80 T170 60 T280 50" fill="none" stroke="navy" stroke-width="4"/></svg>')).png().toBuffer()).toString('base64');
const PASAL = 'Pasal 1\nJabatan\n1. Bekerja di outlet.\n\nPasal 2\nUpah dan Tunjangan\n1. Gaji pokok.\n\nPasal 3\nPenutup\n1. Musyawarah.';
const mine = async (token) => (await http('GET', '/me/contract', { token })).body;
const answer = (token, c, hash, body = { agreed: true }) => http('POST', `/me/contract/${c.id}/answer`, { token, body: { hash, ...body } });
async function agreeAll(token) {
  const c = (await mine(token)).pending;
  for (const h of [c.data, ...c.articles].filter((x) => !x.answer?.agreed).map((x) => x.hash)) assert.equal((await answer(token, c, h)).status, 201);
  return (await mine(token)).pending;
}
const sign = (token, c, body = {}) => http('POST', `/me/contract/${c.id}/sign`, { token, body: { code: c.code, selfieBase64: FACE, signatureBase64: SIGNATURE, ...body } });
async function uploadSigned(token, id, files = [['kontrak.jpg', Buffer.from(FACE, 'base64')]]) {
  const form = new FormData();
  for (const [name, data] of files) form.append('files', new Blob([data]), name);
  const res = await fetch(`${process.env.E2E_API}/legal-docs/${id}/signed`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  return { status: res.status, body: await res.json() };
}
/** Kirim, setujui semua, tanda tangan di HP, unggah: kontrak selesai. */
async function complete(admin, crew, doc) {
  assert.equal((await http('POST', `/legal-docs/${doc.id}/send`, { token: admin })).status, 201);
  assert.equal((await sign(crew.token, await agreeAll(crew.token))).status, 201);
  const r = await uploadSigned(admin, doc.id);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
const profile = (id) => sql(`select "outletId"||'|'||"positionId"||'|'||status from "EmployeeProfile" where id='${id}'`);

const checks = [];

checks.push(['nomor otomatis berurutan dan unik walau terbit serentak', async ({ admin, outlet }) => {
  const crew = await createPerson(admin, outlet.id, 'EMPLOYEE', 'Kru');
  const res = await Promise.all(
    Array.from({ length: 5 }, () => issue(admin, { docType: 'SK_PENYESUAIAN_GAJI', employeeId: crew.profileId, salaryAmount: 2500000 })),
  );
  assert.ok(res.every((r) => r.status === 201), JSON.stringify(res.map((r) => r.body)));
  const nums = res.map((r) => r.body.docNumber);
  assert.equal(new Set(nums).size, 5);
  assert.ok(nums.every((n) => /^\d{3}\/SK-GAJI\/HR-BKN\/[IVX]+\/\d{4}$/.test(n)), nums.join(','));
  assert.equal(res[0].body.employeeName.startsWith('Kru'), true);
  assert.equal(res[0].body.category, 'SK');
}]);

checks.push(['SK Mutasi: terapkan mengubah cabang sekali saja; tidak bisa dibatalkan setelahnya', async ({ admin, outlet }) => {
  const dest = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}LD`);
  const crew = await createPerson(admin, outlet.id, 'EMPLOYEE', 'Kru');
  assert.equal((await issue(admin, { docType: 'SK_MUTASI', employeeId: crew.profileId })).status, 400, 'tanpa cabang tujuan ditolak');
  assert.equal((await issue(admin, { docType: 'SK_MUTASI', employeeId: crew.profileId, targetOutletId: outlet.id })).status, 400, 'cabang sama ditolak');
  const doc = (await issue(admin, { docType: 'SK_MUTASI', employeeId: crew.profileId, targetOutletId: dest.id })).body;
  const [a, b] = await Promise.all([http('POST', `/legal-docs/${doc.id}/apply`, { token: admin }), http('POST', `/legal-docs/${doc.id}/apply`, { token: admin })]);
  assert.deepEqual([a.status, b.status].sort(), [201, 400]);
  assert.equal(profile(crew.profileId).split('|')[0], dest.id);
  assert.equal((await http('POST', `/legal-docs/${doc.id}/cancel`, { token: admin, body: { reason: 'salah' } })).status, 400);
}]);

checks.push(['PKWT wajib tanggal akhir; kontrak tidak bisa diterapkan tanpa persetujuan; berlaku nanti = status berubah nanti', async ({ admin, outlet }) => {
  const crew = await createPerson(admin, outlet.id, 'EMPLOYEE', 'Kru');
  assert.equal((await issue(admin, { docType: 'PKWT_KRU', employeeId: crew.profileId })).status, 400);
  assert.equal((await issue(admin, { docType: 'PKWT_KRU', employeeId: crew.profileId, expiredDate: today })).status, 400, 'akhir = mulai ditolak');
  const later = (await issue(admin, { docType: 'PKWT_KRU', employeeId: crew.profileId, effectiveDate: future, expiredDate: '2027-12-31' })).body;
  assert.equal((await http('POST', `/legal-docs/${later.id}/apply`, { token: admin })).status, 400, 'jalan pintas Terapkan tertutup');
  const done = await complete(admin, crew, later);
  assert.equal(done.approval.stage, 'DONE');
  assert.equal(done.appliedAt, null);
  assert.equal(profile(crew.profileId).split('|')[2], 'PROBATION', 'belum berlaku');
  const now = (await issue(admin, { docType: 'PKWT_KRU', employeeId: crew.profileId, expiredDate: '2027-12-31' })).body;
  await complete(admin, crew, now);
  assert.equal(profile(crew.profileId).split('|')[2], 'CONTRACT');
}]);

checks.push(['kontrak: data karyawan wajib lengkap dan tersalin, PKWT maks 2 tahun + alasan, percobaan maks 3 bulan', async ({ admin, outlet }) => {
  const crew = await createPerson(admin, outlet.id, 'EMPLOYEE', 'Kru');
  const pkwt = { docType: 'PKWT_KRU', employeeId: crew.profileId, effectiveDate: '2026-03-10' };
  assert.equal((await issue(admin, { ...pkwt, expiredDate: '2028-03-10' })).status, 400, 'lebih dari 2 tahun ditolak');
  assert.equal((await issue(admin, { ...pkwt, expiredDate: '2028-03-09', subject: '' })).status, 400, 'tanpa alasan ditolak');
  const ok = await issue(admin, { ...pkwt, expiredDate: '2028-03-09' });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.deepEqual([ok.body.subject, ok.body.party.birthDate, ok.body.party.gender, ok.body.party.address], ['outlet baru', '2000-02-01', 'Perempuan', 'Jl. Uji 1']);
  const tetap = { docType: 'PKWTT_TETAP', employeeId: crew.profileId };
  assert.equal((await issue(admin, { ...tetap, probationMonths: 4 })).status, 400);
  const late = await issue(admin, { ...tetap, probationMonths: 3 });
  assert.equal(late.status, 400, 'masuk Januari: percobaan sudah lewat');
  assert.match(late.body.message, /dihitung dari tanggal masuk/);
  assert.equal((await issue(admin, { ...tetap, signatoryName: ` ${ok.body.employeeName.toUpperCase()} ` })).status, 400, 'tidak menandatangani kontrak sendiri');
  await complete(admin, crew, (await issue(admin, tetap)).body);
  assert.equal(profile(crew.profileId).split('|')[2], 'PERMANENT', 'lebih dari 3 bulan langsung Tetap');
  assert.equal((await issue(admin, { ...pkwt, expiredDate: '2028-03-09' })).status, 400, 'yang sudah Tetap tidak turun ke waktu tertentu');
  const fresh = await createPerson(admin, outlet.id, 'EMPLOYEE', 'Kru Baru', jakarta(new Date(Date.now() - 40 * 86400_000)));
  const trial = await issue(admin, { ...tetap, employeeId: fresh.profileId, probationMonths: 3 });
  assert.equal(trial.status, 201, JSON.stringify(trial.body));
  await complete(admin, fresh, trial.body);
  assert.equal(profile(fresh.profileId).split('|')[2], 'PROBATION', 'masih sisa percobaan');
  sql(`update "EmployeeProfile" set address=null where id='${crew.profileId}'`);
  const bad = await issue(admin, tetap);
  assert.equal(bad.status, 400);
  assert.match(bad.body.message, /alamat KTP/);
  assert.equal((await issue(admin, { docType: 'SK_PENGANGKATAN', employeeId: crew.profileId })).status, 201, 'SK tidak butuh alamat');
}]);

checks.push(['persetujuan kontrak: per pasal, keberatan dijawab, pasal yang diubah disetujui ulang, tanda tangan, unggah, terkunci', async ({ admin, outlet }) => {
  const crew = await createPerson(admin, outlet.id, 'EMPLOYEE', 'Kru');
  const other = await createPerson(admin, outlet.id, 'EMPLOYEE', 'Kru Lain');
  const sm = await createPerson(admin, outlet.id, 'STORE_MANAGER', 'SM');
  const body = { docType: 'PKWTT_TETAP', employeeId: crew.profileId, contentBody: PASAL, articleSummaries: ['Anda bekerja di outlet.', 'Gaji pokok Rp 1.000.000.', ''] };
  const doc = (await issue(admin, body)).body;
  assert.equal(doc.approval.stage, 'DRAFT');
  assert.equal((await mine(crew.token)).pending, null, 'belum dikirim belum terlihat');
  assert.equal((await uploadSigned(admin, doc.id)).status, 400);
  assert.equal((await http('POST', `/legal-docs/${doc.id}/send`, { token: sm.token })).status, 403);
  assert.equal((await http('POST', `/legal-docs/${doc.id}/send`, { token: admin })).status, 201);
  assert.equal((await http('POST', `/legal-docs/${doc.id}/send`, { token: admin })).status, 400, 'kirim dua kali');
  const second = (await issue(admin, body)).body;
  assert.equal((await http('POST', `/legal-docs/${second.id}/send`, { token: admin })).status, 400, 'satu kontrak dibaca pada satu waktu');

  let c = (await mine(crew.token)).pending;
  assert.deepEqual(c.articles.map((a) => a.title), ['Jabatan', 'Upah dan Tunjangan', 'Penutup']);
  assert.deepEqual([c.wage, c.articles[2].summary, c.data.joinDate], ['Gaji pokok Rp 1.000.000.', null, '2026-01-01']);
  assert.equal((await mine(other.token)).pending, null);
  assert.equal((await answer(other.token, c, c.articles[0].hash)).status, 404, 'kontrak orang lain');
  assert.equal((await sign(crew.token, c)).status, 400, 'belum menyetujui apa pun');
  assert.equal((await answer(crew.token, c, c.data.hash)).status, 201);
  assert.equal((await answer(crew.token, c, c.articles[0].hash)).status, 201);
  assert.equal((await answer(crew.token, c, c.articles[1].hash, { agreed: false })).status, 400, 'alasan wajib');
  assert.equal((await answer(crew.token, c, c.articles[1].hash, { agreed: false, reason: 'Gaji belum jelas' })).status, 201);
  assert.equal((await answer(crew.token, c, c.articles[2].hash)).status, 201, 'tetap bisa membaca pasal berikutnya');
  assert.equal((await sign(crew.token, c)).status, 400, 'masih ada keberatan');

  const row = async (token = admin) => (await http('GET', '/legal-docs', { token })).body.find((d) => d.id === doc.id);
  let a = (await row()).approval;
  assert.deepEqual([a.stage, a.agreed, a.total, a.objections[0].reason], ['OBJECTION', 2, 3, 'Gaji belum jelas']);
  assert.equal((await row(sm.token)).approval.objections, undefined, 'alasan hanya untuk HR');
  assert.equal((await http('POST', `/legal-docs/${doc.id}/reply`, { token: admin, body: { hash: a.objections[0].hash, reply: 'Kami perjelas' } })).status, 201);
  assert.equal((await row()).approval.stage, 'READING');
  assert.equal((await mine(crew.token)).pending.articles[1].answer.reply, 'Kami perjelas');
  assert.equal((await http('POST', `/legal-docs/${doc.id}/remind`, { token: admin })).status, 201);

  c = await agreeAll(crew.token);
  assert.equal(c.complete, true);
  assert.equal((await sign(crew.token, c, { code: 'AAAA-0000' })).status, 409, 'isi lain dari yang dibaca');
  assert.equal((await sign(crew.token, c, { signatureBase64: 'bukan gambar' })).status, 400);
  assert.equal((await sign(crew.token, c)).status, 201);
  assert.equal((await row()).approval.stage, 'READY');
  assert.ok((await row()).approval.signatureUrl.includes('?e='), 'gambar lewat alamat bertanda tangan');
  assert.equal((await answer(crew.token, c, c.data.hash)).status, 400, 'jawaban terkunci setelah tanda tangan');

  const put = (contentBody) => http('PUT', `/legal-docs/${doc.id}`, { token: admin, body: { ...base, ...body, contentBody } });
  assert.equal((await put(PASAL)).body.approval.stage, 'READY', 'disimpan tanpa perubahan isi: tanda tangan tetap');
  assert.equal((await put(PASAL.replace('Gaji pokok.', 'Gaji pokok Rp 1.200.000.'))).status, 200);
  c = (await mine(crew.token)).pending;
  assert.deepEqual([c.crewSignedAt, c.edited, !!c.data.answer, ...c.articles.map((x) => !!x.answer)], [null, true, true, true, false, true]);
  assert.equal((await answer(crew.token, c, 'f'.repeat(64))).status, 409, 'pasal versi lama');
  assert.equal((await uploadSigned(admin, doc.id)).status, 400, 'harus tanda tangan lagi');
  assert.equal((await sign(crew.token, await agreeAll(crew.token))).status, 201);

  const docs = () => sql(`select count(*) from "EmployeeDocument" where "employeeId"='${crew.profileId}'`);
  assert.equal((await uploadSigned(admin, doc.id, [['a.jpg', Buffer.from(FACE, 'base64')], ['b.txt', Buffer.from('teks')]])).status, 400);
  assert.equal(docs(), '0', 'unggahan gagal tidak meninggalkan berkas');
  const twice = await Promise.all([1, 2].map(() => uploadSigned(admin, doc.id, [['a.jpg', Buffer.from(FACE, 'base64')], ['b.jpg', Buffer.from(FACE, 'base64')]])));
  assert.equal(twice.filter((r) => r.status === 201).length, 1);
  assert.equal(docs(), '2');
  assert.equal((await row()).approval.stage, 'DONE');
  assert.equal(profile(crew.profileId).split('|')[2], 'PERMANENT');
  assert.equal((await put(PASAL)).status, 400, 'terkunci: ubah');
  assert.equal((await http('POST', `/legal-docs/${doc.id}/cancel`, { token: admin, body: { reason: 'x' } })).status, 400, 'terkunci: batal');
  assert.equal((await http('DELETE', `/legal-docs/${doc.id}`, { token: admin })).status, 400, 'terkunci: hapus');
  const signed = (await mine(crew.token)).signed;
  assert.equal(signed.files.length, 2);
  assert.equal((await http('DELETE', `/employees/${crew.profileId}/documents/${signed.files[0].id}`, { token: admin })).status, 400, 'berkas kontrak tidak bisa dihapus');
  assert.equal((await http('POST', `/me/contract/files/${signed.files[0].id}/link`, { token: other.token })).status, 404);
  const link = (await http('POST', `/me/contract/files/${signed.files[0].id}/link`, { token: crew.token })).body.path;
  assert.equal((await fetch(`${process.env.E2E_API}${link}`)).status, 200);
  assert.equal((await fetch(`${process.env.E2E_API}${link.replace(signed.files[0].id, signed.files[1].id)}`)).status, 403, 'tautan hanya untuk berkasnya');
  const emp = (await http('GET', '/employees', { token: admin })).body.find((e) => e.id === crew.profileId);
  assert.equal(emp.legalDocuments[0].docNumber, doc.docNumber);
}]);

checks.push(['batalkan wajib alasan; surat batal tidak bisa diterapkan; edaran tanpa karyawan', async ({ admin, outlet }) => {
  const crew = await createPerson(admin, outlet.id, 'EMPLOYEE', 'Kru');
  const otherPos = sql(`select id from "Position" order by title desc limit 1`);
  const promo = (await issue(admin, { docType: 'SK_PROMOSI', employeeId: crew.profileId, targetPositionId: otherPos })).body;
  assert.equal((await http('POST', `/legal-docs/${promo.id}/cancel`, { token: admin, body: { reason: '  ' } })).status, 400);
  const c = await http('POST', `/legal-docs/${promo.id}/cancel`, { token: admin, body: { reason: 'Jabatan salah pilih' } });
  assert.equal(c.status, 201);
  assert.equal(c.body.status, 'CANCELLED');
  assert.equal((await http('POST', `/legal-docs/${promo.id}/apply`, { token: admin })).status, 400);
  assert.equal(profile(crew.profileId).split('|')[1], crew.positionId, 'jabatan tidak berubah');
  const se = await issue(admin, { docType: 'SE_CUSTOM', audience: 'Seluruh kru', subject: 'Kebersihan', employeeId: crew.profileId });
  assert.equal(se.status, 201);
  assert.equal(se.body.employeeId, null, 'edaran tidak terikat karyawan');
  assert.equal(se.body.category, 'EDARAN');
  assert.equal((await http('POST', `/legal-docs/${se.body.id}/apply`, { token: admin })).status, 400);
}]);

checks.push(['Kepala Cabang: lihat surat cabangnya + edaran, tidak bisa terbit/terapkan; kru ditolak', async ({ admin, outlet }) => {
  const other = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}LO`);
  const sm = await createPerson(admin, outlet.id, 'STORE_MANAGER', 'SM');
  const own = await createPerson(admin, outlet.id, 'EMPLOYEE', 'Kru');
  const foreign = await createPerson(admin, other.id, 'EMPLOYEE', 'Kru Lain');
  const ownDoc = (await issue(admin, { docType: 'SK_PENGANGKATAN', employeeId: own.profileId })).body;
  const foreignDoc = (await issue(admin, { docType: 'SK_PENGANGKATAN', employeeId: foreign.profileId })).body;
  await issue(admin, { docType: 'SE_KUOTA_LIBUR', audience: 'Semua', subject: 'Kuota' });
  const list = await http('GET', `/legal-docs?outletId=${other.id}`, { token: sm.token });
  assert.equal(list.status, 200);
  const ids = list.body.map((d) => d.id);
  assert.ok(ids.includes(ownDoc.id));
  assert.ok(!ids.includes(foreignDoc.id));
  assert.ok(list.body.some((d) => d.category === 'EDARAN'));
  assert.equal((await issue(sm.token, { docType: 'SE_CUSTOM', audience: 'x', subject: 'y' })).status, 403);
  assert.equal((await http('POST', `/legal-docs/${ownDoc.id}/apply`, { token: sm.token })).status, 403);
  assert.equal((await http('GET', '/legal-docs', { token: own.token })).status, 403);
}]);

checks.push(['ubah dan hapus: hanya surat yang belum diterapkan; nomor, jenis dan karyawan tetap', async ({ admin, outlet }) => {
  const crew = await createPerson(admin, outlet.id, 'EMPLOYEE', 'Kru');
  const other = await createPerson(admin, outlet.id, 'EMPLOYEE', 'Kru Lain');
  const sm = await createPerson(admin, outlet.id, 'STORE_MANAGER', 'SM');
  const put = (id, body, token = admin) => http('PUT', `/legal-docs/${id}`, { token, body: { ...base, ...body } });
  const del = (id, token = admin) => http('DELETE', `/legal-docs/${id}`, { token });
  const doc = (await issue(admin, { docType: 'PKWT_KRU', employeeId: crew.profileId, expiredDate: '2027-12-31', salaryAmount: 1000 })).body;
  assert.equal(doc.editedAt, null);
  assert.equal((await put(doc.id, { docType: 'PKWT_KRU' })).status, 400, 'aturan isi tetap berlaku');
  const e = await put(doc.id, { docType: 'SK_PENGANGKATAN', employeeId: other.profileId, title: 'Judul baru', expiredDate: '2028-01-31' });
  assert.equal(e.status, 200, JSON.stringify(e.body));
  assert.deepEqual([e.body.title, e.body.docNumber, e.body.docType, e.body.employeeId, e.body.salaryAmount], ['Judul baru', doc.docNumber, 'PKWT_KRU', crew.profileId, null]);
  assert.ok(e.body.editedAt);
  assert.equal((await put(doc.id, { docType: 'PKWT_KRU', expiredDate: '2028-01-31' }, sm.token)).status, 403);
  assert.equal((await del(doc.id, sm.token)).status, 403);
  const sk = (await issue(admin, { docType: 'SK_PENGANGKATAN', employeeId: crew.profileId })).body;
  assert.equal((await http('POST', `/legal-docs/${sk.id}/apply`, { token: admin })).status, 201);
  assert.equal((await put(sk.id, { docType: 'SK_PENGANGKATAN' })).status, 400, 'sudah diterapkan tidak bisa diubah');
  assert.equal((await del(sk.id)).status, 400, 'sudah diterapkan tidak bisa dihapus');
  const se = (await issue(admin, { docType: 'SE_CUSTOM', audience: 'Semua', subject: 'Uji' })).body;
  await http('POST', `/legal-docs/${se.id}/cancel`, { token: admin, body: { reason: 'uji' } });
  assert.equal((await put(se.id, { docType: 'SE_CUSTOM' })).status, 400, 'surat batal tidak bisa diubah');
  assert.equal((await del(se.id)).status, 200);
  assert.equal((await del(se.id)).status, 404);
  const next = (await issue(admin, { docType: 'SE_CUSTOM', audience: 'Semua', subject: 'Uji' })).body;
  assert.notEqual(next.docNumber, se.docNumber, 'nomor surat terhapus tidak dipakai lagi');
}]);

checks.push(['peraturan perusahaan: kru hanya membaca yang sudah terbit, versi lama tetap sampai terbit ulang', async ({ admin }) => {
  const tag = Date.now().toString(36).toUpperCase();
  const outlet = await createOutlet(admin, `${tag}PP`);
  const other = await createOutlet(admin, `${tag}PQ`);
  const crew = await createPerson(admin, outlet.id, 'EMPLOYEE', 'Kru');
  const head = await createPerson(admin, outlet.id, 'STORE_MANAGER', 'Kepala');
  const path = `/legal-docs/rules/${outlet.id}`;
  const get = async (token) => (await http('GET', path, { token })).body;
  const row = async (token) => (await http('GET', '/legal-docs/rules', { token })).body.find((r) => r.outletId === outlet.id);
  const read = async () => (await http('GET', '/me/company-rules', { token: crew.token })).body;
  const publish = (hash, token = admin) => http('POST', path, { token, body: { effectiveDate: today, hash } });

  assert.deepEqual((await read()).chapters, [], 'belum terbit');
  assert.equal(await row(head.token), undefined);
  assert.equal((await get(head.token)).draft, null, 'naskah belum terbit hanya untuk HR');
  const first = await get(admin);
  assert.equal((await http('GET', path, { token: crew.token })).status, 403);
  assert.equal((await publish(first.draft.hash, head.token)).status, 403);
  assert.equal((await http('GET', `/legal-docs/rules/${other.id}`, { token: head.token })).status, 403, 'cabang lain');
  assert.equal((await publish('basi')).status, 409, 'naskah yang tidak dibaca HR tidak bisa terbit');

  const done = await publish(first.draft.hash);
  assert.equal(done.status, 201, JSON.stringify(done.body));
  assert.equal(done.body.draft, null);
  assert.equal((await row(admin)).changed, false);
  assert.ok((await row(head.token)).published);
  const crewSees = await read();
  assert.equal(crewSees.effectiveDate.slice(0, 10), today);
  assert.deepEqual(crewSees.chapters, first.draft.chapters);
  assert.equal((await publish(first.draft.hash)).status, 409, 'tidak terbit dua kali');

  const { updatedAt, ...pay } = (await http('GET', `/payroll/settings/outlets/${outlet.id}`, { token: admin })).body.settings;
  assert.equal((await http('PUT', `/payroll/settings/outlets/${outlet.id}`, { token: admin, body: { ...pay, offQuota: 7 } })).status, 200);
  assert.equal((await row(admin)).changed, true);
  assert.deepEqual(await read(), crewSees, 'kru tetap membaca versi terbit');
  const second = await get(admin);
  assert.equal((await publish(second.draft.hash)).status, 201);
  assert.match(JSON.stringify((await read()).chapters), /Jatah libur 7 hari/);
  for (let i = 0; i < 20; i++) {
    const titles = (await http('GET', '/inbox/my', { token: crew.token })).body.map((m) => m.title);
    if (titles.includes('Peraturan perusahaan diperbarui') && titles.includes('Peraturan perusahaan sudah terbit')) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail('pesan ke kru tidak masuk');
}]);

const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
assert.equal(login.status, 201);
const ctx = { admin: login.body.accessToken };
ctx.outlet = await createOutlet(ctx.admin, `${Date.now().toString(36).toUpperCase()}LG`);
let failed = 0;
for (const [name, fn] of checks) {
  try {
    await fn(ctx);
    console.log(`PASS ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name} :: ${String(e.message).split('\n')[0]}`);
  }
}
process.exit(failed ? 1 : 0);
