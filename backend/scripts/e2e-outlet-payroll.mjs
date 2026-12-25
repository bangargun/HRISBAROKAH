// Uji pengaturan gaji per cabang dan ringkasan "Hari ini" aplikasi kru.
// Jalankan seperti e2e-kiosk.mjs (E2E_API, E2E_ADMIN_USER, E2E_ADMIN_PASS, E2E_DATABASE_URL).
import assert from 'node:assert/strict';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

const positionId = sql(`select id from "Position" limit 1`);
let seq = 0;
const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

async function person(admin, outlet, role = 'EMPLOYEE') {
  const tag = `${Date.now().toString(36)}o${seq++}`;
  const username = `op.${tag}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username, password: 'op-pass-1234', role, nik: `O${tag}`, fullName: `Kru ${tag}`, phone: '0800', outletId: outlet.id, positionId, joinDate: '2025-01-01' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username, password: 'op-pass-1234' } });
  return { id: r.body.id, token: login.body.accessToken };
}

/** Draf dianggap milik periode yang berakhir kemarin, agar bisa difinalkan. */
const endPeriod = (p) => sql(`update "Payroll" set "periodEnd"=date '${today}' - 1 where "outletId"='${p.outletId}' and "periodYear"=${p.year} and "periodMonth"=${p.month}`);

const checks = [];

checks.push(['gaji per cabang: cabang khusus memakai angkanya sendiri, cabang lain tetap Standar, bisa dikembalikan', async ({ admin, outlet, outlet2 }) => {
  const standard = (await http('GET', '/payroll/settings', { token: admin })).body;
  let a = (await http('GET', `/payroll/settings/outlets/${outlet.id}`, { token: admin })).body;
  assert.equal(a.custom, false);
  assert.equal(a.settings.basicSalaryRegular, standard.basicSalaryRegular);

  const crewA = await person(admin, outlet);
  const crewB = await person(admin, outlet2);
  const put = await http('PUT', `/payroll/settings/outlets/${outlet.id}`, { token: admin, body: { basicSalaryRegular: 2_000_000, kasbonMaxPercent: 40 } });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.deepEqual([put.body.custom, put.body.settings.basicSalaryRegular, put.body.settings.kasbonMaxPercent, put.body.settings.mealAllowancePerDay],
    [true, 2_000_000, 40, standard.mealAllowancePerDay], 'angka lain disalin dari Standar');

  const { basicSalary, percent, maxAmount } = (await http('GET', '/requests/kasbon/limit', { token: crewA.token })).body;
  assert.deepEqual({ basicSalary, percent, maxAmount }, { basicSalary: 2_000_000, percent: 40, maxAmount: 800_000 });
  assert.equal((await http('GET', '/requests/kasbon/limit', { token: crewB.token })).body.basicSalary, standard.basicSalaryRegular);
  const curA = (await http('GET', '/payroll/my/current', { token: crewA.token })).body;
  const curB = (await http('GET', '/payroll/my/current', { token: crewB.token })).body;
  // Periode berjalan: gaji pokok = gaji harian × hari berjalan; gaji harian dari angka cabangnya
  assert.equal(curA.payslip.breakdown.dailyRate, Math.round(2_000_000 / 30));
  assert.equal(curB.payslip.breakdown.dailyRate, Math.round(standard.basicSalaryRegular / 30));

  // Standar berubah: cabang khusus tidak ikut, cabang standar ikut
  await http('PUT', '/payroll/settings', { token: admin, body: { mealAllowancePerDay: standard.mealAllowancePerDay + 5000 } });
  const ov = (await http('GET', '/payroll/settings/outlets', { token: admin })).body;
  const rowA = ov.outlets.find((o) => o.outletId === outlet.id);
  const rowB = ov.outlets.find((o) => o.outletId === outlet2.id);
  assert.deepEqual([rowA.custom, rowA.settings.mealAllowancePerDay, rowB.custom, rowB.settings.mealAllowancePerDay],
    [true, standard.mealAllowancePerDay, false, standard.mealAllowancePerDay + 5000]);
  await http('PUT', '/payroll/settings', { token: admin, body: { mealAllowancePerDay: standard.mealAllowancePerDay } });

  a = (await http('DELETE', `/payroll/settings/outlets/${outlet.id}`, { token: admin })).body;
  assert.deepEqual([a.custom, a.settings.basicSalaryRegular], [false, standard.basicSalaryRegular]);
  assert.equal((await http('GET', '/requests/kasbon/limit', { token: crewA.token })).body.percent, standard.kasbonMaxPercent);

  const sm = await person(admin, outlet, 'STORE_MANAGER');
  assert.equal((await http('GET', `/payroll/settings/outlets/${outlet.id}`, { token: sm.token })).status, 403);
  assert.equal((await http('PUT', `/payroll/settings/outlets/${outlet.id}`, { token: crewA.token, body: { kasbonMaxPercent: 100 } })).status, 403);
}]);

checks.push(['hari ini: jadwal (belum dibuat / libur / masuk), terlambat, istirahat berjalan', async ({ admin }) => {
  const outlet = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}HI`);
  const a = await person(admin, outlet);
  const b = await person(admin, outlet);
  let t = (await http('GET', '/attendance/today', { token: a.token })).body;
  assert.equal(t.schedule.scheduled, null, 'cabang belum menyusun jadwal hari ini');
  assert.match(t.schedule.workStart, /^\d{2}:\d{2}$/);
  assert.ok(['WEEKDAY', 'WEEKEND', 'HOLIDAY'].includes(t.schedule.dayType));
  assert.equal(t.schedule.breakLimitMins, 60);

  sql(`insert into "ShiftSchedule"(id,"employeeId",date) values (gen_random_uuid(),'${b.id}','${today}')`);
  t = (await http('GET', '/attendance/today', { token: a.token })).body;
  assert.equal(t.schedule.scheduled, false, 'rekan dijadwalkan, kru ini tidak: libur');
  t = (await http('GET', '/attendance/today', { token: b.token })).body;
  assert.equal(t.schedule.scheduled, true);
  assert.equal(new Date(t.schedule.workStartAt).getTime(), Date.parse(`${today}T${t.schedule.workStart}:00+07:00`));

  const attId = sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime",status,"lateMinutes",source) values (gen_random_uuid(),'${b.id}','${outlet.id}','${today}', now() - interval '3 hours','LATE',14,'TABLET') returning id`).split('\n')[0];
  sql(`insert into "AttendanceBreak"(id,"attendanceId","startBreak") values (gen_random_uuid(),'${attId}', now() - interval '20 minutes')`);
  t = (await http('GET', '/attendance/today', { token: b.token })).body;
  assert.deepEqual([t.attendance.lateMinutes, t.attendance.status, t.isOnBreak, t.attendance.breaks.length], [14, 'LATE', true, 1]);
}]);

checks.push(['tunjangan keluarga: Menikah mulai gajian kedua, masuk draf gaji dan gaji bersih', async ({ admin }) => {
  const outlet = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}TK`);
  const married = await person(admin, outlet);
  const single = await person(admin, outlet);
  const newcomer = await person(admin, outlet);
  sql(`update "EmployeeProfile" set "maritalStatus"='Menikah' where id in ('${married.id}','${newcomer.id}')`);
  sql(`update "EmployeeProfile" set "maritalStatus"='Belum menikah' where id='${single.id}'`);
  // Pendatang baru masuk hari ini: gajian pertama
  sql(`update "EmployeeProfile" set "joinDate"='${today}' where id='${newcomer.id}'`);
  const settings = (await http('GET', `/payroll/settings/outlets/${outlet.id}`, { token: admin })).body.settings;
  assert.equal(settings.familyAllowance, 200_000);

  const [year, month] = today.split('-').map(Number);
  const cur = (await http('GET', '/payroll/my/current', { token: married.token })).body;
  const g = await http('POST', '/payroll/generate', { token: admin, body: { outletId: outlet.id, year: cur.periodYear ?? year, month: cur.periodMonth ?? month } });
  assert.equal(g.status, 201, JSON.stringify(g.body));
  const by = Object.fromEntries(g.body.rows.map((r) => [r.employeeId, r]));
  assert.deepEqual([married, single, newcomer].map((p) => Number(by[p.id].familyAllowance)), [200_000, 0, 0]);
  const m = by[married.id];
  const parts = ['basicSalary', 'mealAllowance', 'tenureAllowance', 'familyAllowance', 'attendanceAllowance', 'overtimePay', 'bonusIncentive'].reduce((n, k) => n + Number(m[k]), 0)
    - ['unpaidDeduction', 'latePenalty', 'breakLatePenalty', 'offFine', 'kasbonDeduction'].reduce((n, k) => n + Number(m[k]), 0);
  assert.equal(Number(m.netSalary), Math.max(0, parts));

  // Nominal khusus cabang
  await http('PUT', `/payroll/settings/outlets/${outlet.id}`, { token: admin, body: { familyAllowance: 250_000 } });
  assert.equal((await http('GET', '/payroll/my/current', { token: married.token })).body.payslip.familyAllowance, 250_000);
  assert.equal((await http('GET', '/payroll/my/current', { token: single.token })).body.payslip.familyAllowance, 0);
}]);

checks.push(['penggajian: rekap semua cabang, ubah penyesuaian, hapus dan kembalikan, final terkunci', async ({ admin }) => {
  const outlet = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}PA`);
  const a = await person(admin, outlet);
  const b = await person(admin, outlet);
  const cur = (await http('GET', '/payroll/my/current', { token: a.token })).body;
  const period = { outletId: outlet.id, year: cur.periodYear, month: cur.periodMonth };
  let list = (await http('POST', '/payroll/generate', { token: admin, body: period })).body;
  const rowOf = (l, p) => l.rows.find((r) => r.employeeId === p.id);
  const base = Number(rowOf(list, a).netSalary);

  // Penyesuaian: catatan wajib, gaji bersih berubah, potongan berlebih ditolak
  const adj = { serviceCharge: 50000, otherEarning: 150000, sanctionDeduction: 25000, bpjsKesehatan: 0, bpjsKetenagakerjaan: 0, otherDeduction: 0 };
  const id = rowOf(list, a).id;
  assert.equal((await http('PUT', `/payroll/${id}/adjustments`, { token: admin, body: adj })).status, 400, 'tanpa catatan');
  let r = await http('PUT', `/payroll/${id}/adjustments`, { token: admin, body: { ...adj, adjustmentNote: 'lembur 6 jam' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(Number(rowOf(r.body, a).netSalary), base + 175000);
  r = await http('PUT', `/payroll/${id}/adjustments`, { token: admin, body: { ...adj, otherDeduction: base + 999999, adjustmentNote: 'x' } });
  assert.equal(r.status, 400, 'gaji bersih minus ditolak');

  // Hitung ulang: penyesuaian bertahan
  list = (await http('POST', '/payroll/generate', { token: admin, body: period })).body;
  assert.deepEqual([Number(rowOf(list, a).otherEarning), rowOf(list, a).adjustmentNote, Number(rowOf(list, a).netSalary)], [150000, 'lembur 6 jam', base + 175000]);

  // Rekap semua cabang
  const ov = (await http('GET', `/payroll/overview?year=${period.year}&month=${period.month}`, { token: admin })).body;
  const mine = ov.outlets.find((o) => o.outlet.id === outlet.id);
  const net = list.rows.reduce((n, x) => n + Number(x.netSalary), 0);
  assert.deepEqual([mine.employees, mine.net, mine.status], [2, net, 'DRAFT']);
  assert.equal(ov.total.net, ov.outlets.reduce((n, o) => n + o.net, 0));

  // Hapus b: tidak ikut hitung ulang; kembalikan: ikut lagi
  list = (await http('DELETE', `/payroll/${rowOf(list, b).id}`, { token: admin })).body;
  assert.deepEqual([rowOf(list, b), list.excluded.map((x) => x.employeeId)], [undefined, [b.id]]);
  list = (await http('POST', '/payroll/generate', { token: admin, body: period })).body;
  assert.equal(rowOf(list, b), undefined, 'tetap keluar setelah hitung ulang');
  list = (await http('POST', `/payroll/exclusions/${list.excluded[0].id}/restore`, { token: admin })).body;
  assert.ok(rowOf(list, b), 'kembali setelah dikembalikan');
  assert.equal(list.excluded.length, 0);

  // Peran lain ditolak
  const sm = await person(admin, outlet, 'STORE_MANAGER');
  assert.equal((await http('GET', `/payroll/overview?year=${period.year}&month=${period.month}`, { token: sm.token })).status, 403);
  assert.equal((await http('DELETE', `/payroll/${rowOf(list, a).id}`, { token: sm.token })).status, 403);

  // Final: tidak bisa diubah atau dihapus; slip kru memuat catatan
  assert.equal((await http('POST', '/payroll/finalize', { token: admin, body: period })).status, 409, 'periode belum berakhir');
  endPeriod(period);
  assert.equal((await http('POST', '/payroll/finalize', { token: admin, body: period })).status, 201);
  list = (await http('GET', `/payroll?outletId=${outlet.id}&year=${period.year}&month=${period.month}`, { token: admin })).body;
  assert.ok(list.rows.every((x) => x.status === 'FINALIZED'));
  assert.equal((await http('PUT', `/payroll/${rowOf(list, a).id}/adjustments`, { token: admin, body: { ...adj, adjustmentNote: 'x' } })).status, 409);
  assert.equal((await http('DELETE', `/payroll/${rowOf(list, a).id}`, { token: admin })).status, 409);
  const slips = (await http('GET', '/payroll/my', { token: a.token })).body;
  assert.equal(slips[0].adjustmentNote, 'lembur 6 jam');
}]);

checks.push(['hitung ulang mempertahankan baris; isian ikut kru yang pindah cabang, cabang mana pun yang dihitung dulu', async ({ admin }) => {
  const tag = Date.now().toString(36).toUpperCase();
  const from = await createOutlet(admin, `${tag}PF`);
  const to = await createOutlet(admin, `${tag}PT`);
  const crew = [await person(admin, from), await person(admin, from)];
  const stay = await person(admin, from);
  const cur = (await http('GET', '/payroll/my/current', { token: stay.token })).body;
  const period = (outlet) => ({ outletId: outlet.id, year: cur.periodYear, month: cur.periodMonth });
  const generate = async (outlet) => {
    const r = await http('POST', '/payroll/generate', { token: admin, body: period(outlet) });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body;
  };
  const rowOf = (l, p) => l.rows.find((r) => r.employeeId === p.id);
  const adj = { serviceCharge: 0, otherEarning: 125000, sanctionDeduction: 0, bpjsKesehatan: 0, bpjsKetenagakerjaan: 0, otherDeduction: 0, adjustmentNote: 'bonus uji' };

  // Dialog Ubah gaji terbuka selama draf dihitung ulang: nomor baris lama tetap bisa disimpan
  const opened = await generate(from);
  await generate(from);
  for (const p of [...crew, stay]) {
    const r = await http('PUT', `/payroll/${rowOf(opened, p).id}/adjustments`, { token: admin, body: adj });
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }

  const move = (p) => sql(`update "EmployeeProfile" set "outletId"='${to.id}' where id='${p.id}'`);
  // Cabang baru dihitung dulu
  move(crew[0]);
  let list = await generate(to);
  assert.deepEqual([list.skipped, Number(rowOf(list, crew[0])?.otherEarning), rowOf(list, crew[0])?.adjustmentNote], [[], 125000, 'bonus uji']);
  // Cabang lama dihitung dulu
  move(crew[1]);
  list = await generate(from);
  assert.deepEqual(list.rows.map((r) => r.employeeId), [stay.id], 'cabang lama tidak memuat yang pindah');
  list = await generate(to);
  assert.deepEqual([list.rows.length, Number(rowOf(list, crew[1])?.otherEarning)], [2, 125000]);

  // Final di cabang lama tetap dilewati di cabang baru
  endPeriod(period(from));
  assert.equal((await http('POST', '/payroll/finalize', { token: admin, body: period(from) })).status, 201);
  move(stay);
  list = await generate(to);
  assert.deepEqual([list.skipped.length, rowOf(list, stay)], [1, undefined]);
}]);

const pdf = async (path, token) => {
  const res = await fetch(process.env.E2E_API + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, type: res.headers.get('content-type'), isPdf: buf.subarray(0, 5).toString() === '%PDF-', size: buf.length };
};

checks.push(['kasbon saat final: dipotong sekali, sisa berkurang atau lunas, gagal berarti tidak ada yang berubah, gaji tidak cukup berarti sisanya tetap utang', async ({ admin }) => {
  const outlet = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}KB`);
  const [full, part, short] = [await person(admin, outlet), await person(admin, outlet), await person(admin, outlet)];
  const cur = (await http('GET', '/payroll/my/current', { token: full.token })).body;
  const period = { outletId: outlet.id, year: cur.periodYear, month: cur.periodMonth };
  const generate = async () => {
    const r = await http('POST', '/payroll/generate', { token: admin, body: period });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return Object.fromEntries(r.body.rows.map((x) => [x.employeeId, x]));
  };
  const finalize = () => http('POST', '/payroll/finalize', { token: admin, body: period });
  // Hadir setiap hari agar gajinya cukup untuk dipotong
  assert.equal((await http('PUT', `/payroll/settings/outlets/${outlet.id}`, { token: admin, body: { basicSalaryRegular: 3_000_000, kasbonMaxPercent: 10 } })).status, 200);
  await generate();
  const start = sql(`select min("periodStart")::date from "Payroll" where "outletId"='${outlet.id}'`);
  sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime","clockOutTime",status,source) select gen_random_uuid(), e, '${outlet.id}', d, d + interval '2 hours', d + interval '12 hours', 'PRESENT', 'TABLET'
    from unnest(array['${full.id}','${part.id}','${short.id}']) e, generate_series(date '${start}', date '${today}', interval '1 day') d`);
  const loan = (p, amount) => {
    const id = sql(`with r as (insert into "EmployeeRequest"(id,"employeeId",type,status,reason,"updatedAt") values (gen_random_uuid(),'${p.id}','KASBON','DISBURSED','uji',now()) returning id)
      insert into "KasbonLoan"(id,"requestId","employeeId",amount,"monthlyDeduction","remainingAmount","disbursedAt") select gen_random_uuid(), id, '${p.id}', ${amount}, ${amount}, ${amount}, timestamp '${start}' from r returning id`).split('\n')[0];
    return id;
  };
  const state = (id) => sql(`select "remainingAmount"::int||'|'||"isFullyPaid"||'|'||(select count(*)||'|'||coalesce(sum("amountDeducted"),0)::int from "KasbonDeductionHistory" where "kasbonLoanId"=k.id) from "KasbonLoan" k where id='${id}'`);

  // Gaji "short" habis oleh potongan manual, baru kemudian kasbonnya cair
  let rows = await generate();
  assert.ok(Number(rows[short.id].netSalary) > 0);
  const none = { serviceCharge: 0, otherEarning: 0, sanctionDeduction: 0, bpjsKesehatan: 0, bpjsKetenagakerjaan: 0, otherDeduction: 0 };
  const left = 50_000;
  const adj = await http('PUT', `/payroll/${rows[short.id].id}/adjustments`, { token: admin, body: { ...none, otherDeduction: Number(rows[short.id].netSalary) - left, adjustmentNote: 'uji' } });
  assert.equal(adj.status, 200, JSON.stringify(adj.body));
  const [k1, k2, k3] = [loan(full, 100_000), loan(part, 500_000), loan(short, 200_000)];
  rows = await generate();
  // Batas 10% x 3.000.000 = 300.000; gaji tersisa "short" hanya 50.000
  assert.deepEqual([full, part, short].map((p) => Number(rows[p.id].kasbonDeduction)), [100_000, 300_000, left]);
  assert.equal(Number(rows[short.id].netSalary), 0);

  // Satu kasbon berubah sejak draf dihitung: seluruh finalisasi batal
  sql(`update "KasbonLoan" set "remainingAmount"=1000 where id='${k2}'`);
  endPeriod(period);
  assert.equal((await finalize()).status, 409);
  assert.deepEqual([state(k1), state(k2), state(k3)], ['100000|false|0|0', '1000|false|0|0', '200000|false|0|0'], 'tidak ada kasbon yang terpotong');
  assert.equal(sql(`select count(*) from "Payroll" where "outletId"='${outlet.id}' and status='FINALIZED'`), '0');

  // Dua klik bersamaan: hanya satu yang memotong
  sql(`update "KasbonLoan" set "remainingAmount"=500000 where id='${k2}'`);
  const both = await Promise.all([finalize(), finalize()]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  assert.deepEqual([state(k1), state(k2), state(k3)], ['0|true|1|100000', '200000|false|1|300000', '150000|false|1|50000']);
}]);

checks.push(['HR mengganti angka otomatis: bertahan saat hitung ulang, tampil di slip, bisa dikembalikan; kasbon dibatasi sisanya', async ({ admin }) => {
  const outlet = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}OV`);
  const a = await person(admin, outlet);
  const cur = (await http('GET', '/payroll/my/current', { token: a.token })).body;
  const period = { outletId: outlet.id, year: cur.periodYear, month: cur.periodMonth };
  const generate = async () => (await http('POST', '/payroll/generate', { token: admin, body: period })).body.rows[0];
  const base = await generate();
  const net = Number(base.netSalary);
  const basic = Number(base.basicSalary);
  assert.deepEqual([base.overrides, base.breakdown.auto], [{}, undefined]);
  const none = { serviceCharge: 0, otherEarning: 0, sanctionDeduction: 0, bpjsKesehatan: 0, bpjsKetenagakerjaan: 0, otherDeduction: 0, adjustmentNote: 'uji ganti' };
  const put = (body) => http('PUT', `/payroll/${base.id}/adjustments`, { token: admin, body: { ...none, ...body } });

  assert.equal((await put({ overrides: { mealAllowance: 90000 }, adjustmentNote: null })).status, 400, 'catatan wajib');
  assert.equal((await put({ overrides: { netSalary: 1 } })).status, 400, 'kolom lain ditolak');
  assert.equal((await put({ overrides: { mealAllowance: -1 } })).status, 400, 'minus ditolak');
  assert.equal((await put({ overrides: { mealAllowance: 'x' } })).status, 400, 'bukan angka ditolak');
  assert.equal((await put({ overrides: { kasbonDeduction: 1000 } })).status, 400, 'tidak punya kasbon');
  assert.equal((await put({ overrides: { unpaidDeduction: net + 5_000_000 } })).status, 400, 'gaji minus ditolak');

  const auto = (k) => Number(base[k]);
  let r = await put({ otherEarning: 10_000, overrides: { basicSalary: basic + 100_000, mealAllowance: 90_000, offFine: 30_000 } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const want = net + 100_000 + (90_000 - auto('mealAllowance')) - (30_000 - auto('offFine')) + 10_000;
  const check = (row, label) => assert.deepEqual([Number(row.basicSalary), Number(row.mealAllowance), Number(row.offFine), Number(row.netSalary), row.breakdown.auto.basicSalary], [basic + 100_000, 90_000, 30_000, want, basic], label);
  check(r.body.rows[0], 'tersimpan');
  check(await generate(), 'bertahan saat hitung ulang');
  const slip = r.body.rows[0].slip;
  assert.equal(slip.gross - slip.totalDeductions, slip.net, 'rincian slip sama dengan gaji bersih');
  assert.match(slip.earnings[0].note, /Diubah HR, hitungan otomatis/);

  // Layar lama yang tidak mengirim overrides tidak menghapusnya
  r = await put({ otherEarning: 20_000 });
  check({ ...r.body.rows[0], netSalary: Number(r.body.rows[0].netSalary) - 10_000 }, 'tetap ada');

  // Kasbon: cicilan 100 rb, HR menaikkan jadi 250 rb; lebih dari sisa ditolak; saat final sisa berkurang 250 rb
  const loan = sql(`with r as (insert into "EmployeeRequest"(id,"employeeId",type,status,reason,"updatedAt") values (gen_random_uuid(),'${a.id}','KASBON','DISBURSED','uji',now()) returning id)
    insert into "KasbonLoan"(id,"requestId","employeeId",amount,"monthlyDeduction","remainingAmount","disbursedAt") select gen_random_uuid(), id, '${a.id}', 300000, 100000, 300000, now() - interval '1 day' from r returning id`).split('\n')[0];
  assert.equal((await put({ overrides: { basicSalary: 1_000_000, kasbonDeduction: 300_001 } })).status, 400, 'lebih dari sisa kasbon');
  r = await put({ overrides: { basicSalary: 1_000_000, kasbonDeduction: 250_000 } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([Number(r.body.rows[0].kasbonDeduction), r.body.rows[0].kasbonAllocations.map((x) => x.amount)], [250_000, [250_000]]);

  // Semua dikembalikan: sama dengan hitungan otomatis
  r = await put({ overrides: {} });
  assert.deepEqual([Number(r.body.rows[0].basicSalary), Number(r.body.rows[0].mealAllowance), r.body.rows[0].breakdown.auto, r.body.rows[0].overrides], [basic, auto('mealAllowance'), undefined, {}]);
  r = await put({ overrides: { basicSalary: 1_000_000, kasbonDeduction: 250_000 } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  endPeriod(period);
  assert.equal((await http('POST', '/payroll/finalize', { token: admin, body: period })).status, 201);
  assert.equal(sql(`select "remainingAmount"::int from "KasbonLoan" where id='${loan}'`), '50000');
}]);

checks.push(['slip PDF, denda SOP, bonus di luar gaji, denda off weekend dan tunjangan kehadiran', async ({ admin }) => {
  const outlet = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}SL`);
  const a = await person(admin, outlet);
  const b = await person(admin, outlet);
  const cur = (await http('GET', '/payroll/my/current', { token: a.token })).body;
  const period = { outletId: outlet.id, year: cur.periodYear, month: cur.periodMonth };
  const { start, end } = cur.period;
  // Jadwal: a dijadwalkan setiap hari kecuali satu hari Sabtu pertama (off di akhir pekan); b setiap hari
  const dates = [];
  for (let t = Date.parse(`${start}T00:00:00Z`); t <= Date.parse(`${end}T00:00:00Z`); t += 86_400_000) dates.push(new Date(t).toISOString().slice(0, 10));
  const saturday = dates.find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 6);
  for (const d of dates) {
    if (d !== saturday) sql(`insert into "ShiftSchedule"(id,"employeeId",date) values (gen_random_uuid(),'${a.id}','${d}')`);
    sql(`insert into "ShiftSchedule"(id,"employeeId",date) values (gen_random_uuid(),'${b.id}','${d}')`);
  }
  let list = (await http('POST', '/payroll/generate', { token: admin, body: period })).body;
  const rowOf = (p) => list.rows.find((r) => r.employeeId === p.id);
  assert.deepEqual([Number(rowOf(a).offFine), rowOf(a).breakdown.weekendOffDays, rowOf(a).breakdown.days.find((d) => d.kind === 'OFF')?.date], [200000, 1, saturday]);
  // b: hari yang sudah lewat tanpa absen = mangkir, jadi jatah off terpakai; tunjangan kehadiran = sisa jatah x 75.000
  assert.equal(Number(rowOf(b).attendanceAllowance), Math.max(0, 2 - rowOf(b).absentDays) * 75000);

  // Denda SOP + bonus di luar gaji: gaji bersih hanya berkurang denda, bonus tidak ikut transfer
  const base = Number(rowOf(a).netSalary);
  const adj = { serviceCharge: 0, otherEarning: 0, sanctionDeduction: 0, bpjsKesehatan: 0, bpjsKetenagakerjaan: 0, otherDeduction: 0 };
  let r = await http('PUT', `/payroll/${rowOf(a).id}/adjustments`, {
    token: admin,
    body: { ...adj, sopFines: [{ code: 'SHORT_NOTICE', qty: 1 }], monthlyBonus: 300000, dailyBonus: 150000, adjustmentNote: 'off mendadak 1x; bonus' },
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  list = r.body;
  assert.deepEqual([Number(rowOf(a).netSalary), Number(rowOf(a).sopFineDeduction), Number(rowOf(a).monthlyBonus) + Number(rowOf(a).dailyBonus)], [Math.max(0, base - 50000), 50000, 450000]);
  assert.equal((await http('PUT', `/payroll/${rowOf(a).id}/adjustments`, { token: admin, body: { ...adj, sopFines: [{ code: 'NGAWUR', qty: 1 }], adjustmentNote: 'x' } })).status, 400);
  const ov = (await http('GET', `/payroll/overview?year=${period.year}&month=${period.month}`, { token: admin })).body;
  assert.equal(ov.outlets.find((o) => o.outlet.id === outlet.id).outside, 450000);
  // Bertahan saat hitung ulang
  list = (await http('POST', '/payroll/generate', { token: admin, body: period })).body;
  assert.deepEqual([rowOf(a).sopFines, Number(rowOf(a).monthlyBonus)], [[{ code: 'SHORT_NOTICE', qty: 1, amount: 50000 }], 300000]);

  // PDF: HR satu slip dan semua slip; kru hanya slip final lewat tautan bertanda tangan
  const one = await pdf(`/payroll/${rowOf(a).id}/slip.pdf`, admin);
  assert.deepEqual([one.status, one.type, one.isPdf], [200, 'application/pdf', true]);
  const all = await pdf(`/payroll/slips.pdf?outletId=${outlet.id}&year=${period.year}&month=${period.month}`, admin);
  assert.ok(all.isPdf && all.size > one.size, 'semua slip dalam satu PDF');
  assert.equal((await pdf(`/payroll/${rowOf(a).id}/slip.pdf`, a.token)).status, 403, 'kru tidak bisa membuka PDF HR');
  assert.equal((await http('POST', `/payroll/my/${rowOf(a).id}/slip-link`, { token: a.token })).status, 404, 'draf belum bisa diunduh kru');
  endPeriod(period);
  assert.equal((await http('POST', '/payroll/finalize', { token: admin, body: period })).status, 201);
  const link = await http('POST', `/payroll/my/${rowOf(a).id}/slip-link`, { token: a.token });
  assert.equal(link.status, 201, JSON.stringify(link.body));
  assert.equal((await http('POST', `/payroll/my/${rowOf(a).id}/slip-link`, { token: b.token })).status, 404, 'slip orang lain');
  const file = await pdf(link.body.path);
  assert.deepEqual([file.status, file.isPdf], [200, true]);
  assert.equal((await pdf(link.body.path.replace(/sig=[^&]+/, 'sig=palsu'))).status, 403);
}]);

checks.push(['karyawan baru: gaji pertama tetap terbuka setelah outlet final, difinalkan dan dibayar menyusul; lembur tunai di luar gaji', async ({ admin }) => {
  const outlet = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}GP`);
  const old = await person(admin, outlet);
  const fresh = await person(admin, outlet);
  sql(`update "EmployeeProfile" set "joinDate"='${today}' where id='${fresh.id}'`);
  await http('PUT', `/payroll/settings/outlets/${outlet.id}`, { token: admin, body: { cashOvertimePerHour: 5000, cashOvertimeHours: 1 } });
  sql(`insert into "PublicHoliday"(id,date,name) select gen_random_uuid(),'${today}','Libur uji' where not exists (select 1 from "PublicHoliday" where date='${today}')`);
  sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime",status) values (gen_random_uuid(),'${old.id}','${outlet.id}','${today}',now(),'PRESENT')`);

  const cur = (await http('GET', '/payroll/my/current', { token: fresh.token })).body;
  assert.equal(cur.period.start, today, 'periode gaji pertama mulai di tanggal masuk');
  const period = { outletId: outlet.id, year: cur.periodYear, month: cur.periodMonth };
  const get = async () => (await http('GET', `/payroll?outletId=${outlet.id}&year=${period.year}&month=${period.month}`, { token: admin })).body;
  const status = async () => (await http('GET', `/payroll/overview?year=${period.year}&month=${period.month}`, { token: admin })).body.outlets.find((o) => o.outlet.id === outlet.id);
  const post = (path) => http('POST', `/payroll/${path}`, { token: admin, body: period });
  const rowOf = (l, p) => l.rows.find((r) => r.employeeId === p.id);

  let list = (await post('generate')).body;
  assert.equal(rowOf(list, fresh).breakdown.stage, 'FIRST');
  assert.equal(list.period.end < rowOf(list, fresh).periodEnd.slice(0, 10) || list.period.start === today, true);
  const cash = rowOf(list, old);
  assert.deepEqual([Number(cash.cashOvertime), cash.slip.outside.map((o) => o.amount)], [5000, [5000]]);
  assert.equal(Number(cash.netSalary), cash.slip.gross - cash.slip.totalDeductions, 'lembur tunai tidak masuk gaji bersih');
  assert.equal((await status()).outside, 5000);
  sql(`delete from "PublicHoliday" where name='Libur uji'`);

  // Outlet tutup buku: hanya karyawan lama yang final
  const end = (p) => sql(`update "Payroll" set "periodEnd"=date '${today}' - 1 where "employeeId"='${p.id}'`);
  end(old);
  assert.equal((await post('finalize')).status, 201);
  list = await get();
  assert.deepEqual([rowOf(list, old).status, rowOf(list, fresh).status], ['FINALIZED', 'DRAFT']);
  assert.equal((await status()).status, 'FINALIZED', 'gaji pertama yang belum genap 1 bulan tidak menahan status outlet');
  assert.equal((await post('finalize')).status, 409, 'gaji pertama belum genap 1 bulan');
  assert.equal((await post('generate')).status, 201, 'gaji pertama masih bisa dihitung');
  assert.equal((await post('mark-paid')).status, 201);
  assert.deepEqual([(await status()).status, rowOf(await get(), fresh).isPaid], ['PAID', false]);

  // Genap 1 bulan
  end(fresh);
  assert.equal((await status()).status, 'DRAFT');
  assert.equal((await post('finalize')).status, 201);
  assert.equal((await post('mark-paid')).status, 201);
  assert.ok((await get()).rows.every((r) => r.status === 'FINALIZED' && r.isPaid));
  assert.equal((await post('generate')).status, 409, 'semua sudah final');
}]);

checks.push(['karyawan keluar: resign dan tindak pidana tanpa gaji terakhir, PHK lain tetap digaji', async ({ admin }) => {
  const outlet = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}EX`);
  const cases = [['RESIGN', 'HEALTH', false], ['TERMINATION', 'CRIME', false], ['TERMINATION', 'MISCONDUCT', true]];
  const people = [];
  for (const [type, reason] of cases) {
    const p = await person(admin, outlet);
    const r = await http('POST', '/employee-exits', {
      token: admin,
      body: { employeeId: p.id, type, reason, submittedDate: today, lastWorkingDate: today, reasonNotes: 'uji', rehire: 'NOT_RECOMMENDED', ...(type === 'RESIGN' && { notice: 'STANDARD' }) },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    people.push(p);
  }
  const wrong = await http('POST', '/employee-exits', {
    token: admin,
    body: { employeeId: (await person(admin, outlet)).id, type: 'RESIGN', notice: 'STANDARD', reason: 'CRIME', submittedDate: today, lastWorkingDate: today, reasonNotes: 'uji', rehire: 'NOT_RECOMMENDED' },
  });
  assert.equal(wrong.status, 400, 'tindak pidana hanya untuk PHK');
  // Periode yang memuat hari ini: bulan ini, atau bulan depan bila sudah lewat tanggal tutup buku
  const [y, m] = today.split('-').map(Number);
  const paid = new Set();
  for (const [year, month] of [[y, m], m === 12 ? [y + 1, 1] : [y, m + 1]]) {
    const r = await http('POST', '/payroll/generate', { token: admin, body: { outletId: outlet.id, year, month } });
    if (r.status !== 201) continue;
    const n = sql(`select count(*) from "Payroll" where "outletId"='${outlet.id}' and "periodYear"=${year} and "periodMonth"=${month} and date '${today}' between "periodStart" and "periodEnd"`);
    if (Number(n)) sql(`select "employeeId" from "Payroll" where "outletId"='${outlet.id}' and "periodYear"=${year} and "periodMonth"=${month}`).split('\n').forEach((id) => paid.add(id.trim()));
  }
  assert.ok(paid.size > 0, 'periode hari ini terhitung');
  assert.deepEqual(people.map((p) => paid.has(p.id)), cases.map((c) => c[2]));
}]);

const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
assert.equal(login.status, 201);
const ctx = { admin: login.body.accessToken };
const suffix = Date.now().toString(36).toUpperCase();
ctx.outlet = await createOutlet(ctx.admin, `${suffix}GA`);
ctx.outlet2 = await createOutlet(ctx.admin, `${suffix}GB`);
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
process.exit(failed ? 1 : 0);
