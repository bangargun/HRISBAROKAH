// Uji dashboard: jumlah ideal per jabatan, tidak hadir, turnover, istirahat lewat batas, training,
// KPI, dan batas cakupan cabang. Jalankan lewat deploy/check.sh.
import assert from 'node:assert/strict';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

const positionId = sql(`select id from "Position" limit 1`);
const DAY = 86_400_000;
const wib = (ms = 0) => new Date(Date.now() + 7 * 3_600_000 + ms).toISOString().slice(0, 10);
const yesterday = wib(-DAY);
let seq = 0;

async function person(admin, outlet, role = 'EMPLOYEE') {
  const tag = `${Date.now().toString(36)}d${seq++}`;
  const r = await http('POST', '/employees', {
    token: admin,
    body: { username: `db.${tag}`, password: 'db-pass-1234', role, nik: `D${tag}`, fullName: `Kru ${tag}`, phone: '0800', outletId: outlet.id, positionId, joinDate: '2025-01-01' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username: `db.${tag}`, password: 'db-pass-1234' } });
  return { id: r.body.id, token: login.body.accessToken };
}

const checks = [];

checks.push(['dashboard: ideal per jabatan, tidak hadir, turnover, istirahat lewat batas, training, cakupan cabang', async ({ admin }) => {
  const outlet = await createOutlet(admin);
  const other = await createOutlet(admin);
  sql(`update "Outlet" set "breakLimitMins"=60 where id='${outlet.id}'`);
  const a = await person(admin, outlet);
  const b = await person(admin, outlet);
  const sm = await person(admin, outlet, 'STORE_MANAGER');

  // Jumlah ideal per jabatan
  const put = await http('PUT', `/outlets/${outlet.id}/position-targets`, { token: admin, body: { targets: [{ positionId, target: 5 }] } });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  const targets = (await http('GET', `/outlets/${outlet.id}/position-targets`, { token: admin })).body;
  const t = targets.find((x) => x.positionId === positionId);
  assert.deepEqual([t.target, t.actual], [5, 3]);
  assert.equal((await http('PUT', `/outlets/${outlet.id}/position-targets`, { token: sm.token, body: { targets: [{ positionId, target: 9 }] } })).status, 403);
  assert.equal((await http('PUT', `/outlets/${outlet.id}/position-targets`, { token: admin, body: { targets: [{ positionId, target: -1 }] } })).status, 400);

  // a dijadwalkan kemarin tapi tidak datang (alpa); b hadir dan istirahat 80 menit (batas 60) lalu keluar kemarin
  sql(`insert into "ShiftSchedule"(id,"employeeId",date) values (gen_random_uuid(),'${a.id}','${yesterday}')`);
  const att = sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime","clockOutTime",source) values (gen_random_uuid(),'${b.id}','${outlet.id}','${yesterday}','${yesterday}T01:00:00Z','${yesterday}T09:00:00Z','TABLET') returning id`).split('\n')[0];
  sql(`insert into "AttendanceBreak"(id,"attendanceId","startBreak","endBreak","totalMinutes") values (gen_random_uuid(),'${att}','${yesterday}T05:00:00Z','${yesterday}T06:20:00Z',80)`);
  const adminUser = sql(`select id from "User" where username='admin'`);
  sql(`insert into "EmployeeExit"(id,"employeeId",type,"submittedDate","lastWorkingDate",reason,"reasonNotes",rehire,"createdById","updatedAt") values (gen_random_uuid(),'${b.id}','RESIGN','${yesterday}','${yesterday}','CAREER_OPPORTUNITY','-','RECOMMENDED','${adminUser}',now())`);
  // Training besok dengan a sebagai peserta
  const tomorrow = wib(DAY);
  const sess = sql(`insert into "TrainingSession"(id,title,date,"startTime","endTime","trainerName","createdById") values (gen_random_uuid(),'Uji SOP dapur','${tomorrow}','09:00','11:00','Trainer','${adminUser}') returning id`).split('\n')[0];
  sql(`insert into "TrainingSessionParticipant"(id,"sessionId","employeeId") values (gen_random_uuid(),'${sess}','${a.id}')`);

  // Tugas kemarin: satu dilaporkan, satu terlewat; kontrak a lama sudah diganti yang habis besok, kontrak b sudah lewat
  const plan = sql(`insert into "TaskPlan"(id,audience,title,"photoGuide","outletId","startDate","createdById","createdByName") values (gen_random_uuid(),'CREW','Uji tugas','Foto','${outlet.id}','${yesterday}','${adminUser}','Admin') returning id`).split('\n')[0];
  const task = (e, sent) => sql(`insert into "Task"(id,audience,"planId",slot,title,"photoGuide","outletId","assigneeId",date,"dueAt","submittedAt") values (gen_random_uuid(),'CREW','${plan}','${e.id}','Uji tugas','Foto','${outlet.id}','${e.id}','${yesterday}','${yesterday}T05:00:00Z',${sent ? `'${yesterday}T04:00:00Z'` : 'null'})`);
  task(a, true);
  task(sm, false);
  const contract = (e, from, to) => sql(`insert into "LegalDocument"(id,"docNumber","docType",category,"employeeId",title,"effectiveDate","expiredDate","signatoryName","signatoryRole","contentBody","createdById") values (gen_random_uuid(),'UJI-${e.id}-${from}','PKWT_KRU','PKWT','${e.id}','Uji kontrak','${from}',${to ? `'${to}'` : 'null'},'-','-','-','${adminUser}')`);
  contract(a, '2025-01-01', '2025-12-31');
  contract(a, '2026-01-01', tomorrow);
  contract(b, '2025-01-01', yesterday);
  contract(sm, '2025-01-01', '2025-06-30');
  contract(sm, '2025-07-01', null);

  const q = (token, extra = '') => http('GET', `/dashboard?from=${yesterday}&to=${yesterday}${extra}`, { token });
  const res = await q(admin, `&outletId=${outlet.id}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const d = res.body;
  const hc = d.headcount.find((h) => h.outletId === outlet.id);
  assert.deepEqual(hc.positions.find((p) => p.positionId === positionId), { positionId, title: hc.positions.find((p) => p.positionId === positionId).title, actual: 3, ideal: 5 });
  assert.equal(d.absence.current.absent, 1);
  assert.equal(d.turnover.current.exits, 1);
  assert.ok(d.turnover.current.percent > 0);
  assert.equal(d.breaksOver.days, 1);
  assert.equal(d.breaksOver.top[0].employeeId, b.id);
  assert.ok(d.kpi.crew.length >= 1 && d.kpi.crew.every((k) => k.outletId === outlet.id));
  assert.ok(Array.isArray(d.kpi.byOutlet));
  // Per hari dan per resto: kemarin 1 alpa (a), 1 hadir (b), 1 istirahat telat; rate 50%
  const day = d.daily.find((x) => x.date === yesterday);
  assert.deepEqual([day.present, day.absent, day.breaksLate], [1, 1, 1]);
  const row = d.byOutlet.find((x) => x.outletId === outlet.id);
  assert.deepEqual([row.attendanceRate, row.absent, row.breakDays, row.exits, row.actual, row.ideal], [50, 1, 1, 1, 3, 5]);
  assert.equal(d.attendance.current.rate, 50);

  assert.deepEqual(d.tasks, { done: 1, total: 2 });
  assert.deepEqual(d.todo, { contractObjections: 0, contractsToSign: 0, contractsExpired: 1, contractsEnding: 1, warned: 0, payrollDraft: 0, trainingDeclined: 0 });

  // Hadir pada hari terakhir rentang, untuk kolom "Hadir hari ini"
  assert.deepEqual([d.lastDay, row.lastDay.present, row.lastDay.absent], [yesterday, 1, 1]);

  // Kalender: pelatihan milik cabang, kuis terbit saja, pendampingan cabang, hari libur
  const quiz = (title, on) => sql(`insert into "WeeklyQuiz"(id,title,"weekStart",deadline,"isPublished","createdById") values (gen_random_uuid(),'${title}','${yesterday}','${tomorrow}',${on},'${adminUser}') returning id`).split('\n')[0];
  const [live, draft] = [quiz('Kuis terbit', true), quiz('Kuis draf', false)];
  const coach = sql(`insert into "CoachingSession"(id,"employeeId","outletId","coachId","createdById",topic,"scheduledDate","updatedAt") values (gen_random_uuid(),'${a.id}','${outlet.id}','${adminUser}','${adminUser}','Uji topik','${tomorrow}',now()) returning id`).split('\n')[0];
  const cal = (token, extra = '', from = yesterday) => http('GET', `/dashboard/calendar?from=${from}&to=${tomorrow}${extra}`, { token });
  const mine = await cal(admin, `&outletId=${outlet.id}`);
  assert.equal(mine.status, 200, JSON.stringify(mine.body));
  const ids = mine.body.map((e) => e.id);
  assert.deepEqual([ids.includes(sess), ids.includes(live), ids.includes(draft), ids.includes(coach)], [true, true, false, true]);
  assert.match(mine.body.find((e) => e.id === sess).detail, /1 peserta/);
  assert.deepEqual([mine.body.find((e) => e.id === live).start, mine.body.find((e) => e.id === live).end], [yesterday, tomorrow]);
  const elsewhere = (await cal(admin, `&outletId=${other.id}`)).body.map((e) => e.id);
  assert.deepEqual([elsewhere.includes(sess), elsewhere.includes(live), elsewhere.includes(coach)], [false, true, false]);
  const otherSm = await person(admin, other, 'STORE_MANAGER');
  const smIds = (await cal(otherSm.token, `&outletId=${outlet.id}`)).body.map((e) => e.id);
  assert.deepEqual([smIds.includes(sess), smIds.includes(coach)], [false, false], 'kepala cabang lain tidak melihat jadwal cabang ini');
  // Kuis terbit berlaku untuk semua kru: jangan tertinggal untuk uji pelatihan
  sql(`delete from "WeeklyQuiz" where id in ('${live}','${draft}')`);
  assert.equal((await cal(a.token)).status, 403);
  assert.equal((await cal(admin, '', '2026-01-01')).status, 400, 'rentang kalender dibatasi');

  // Kepala cabang hanya melihat cabangnya walau meminta cabang lain
  const smRes = await q(sm.token, `&outletId=${other.id}`);
  assert.ok([200, 403].includes(smRes.status));
  if (smRes.status === 200) assert.ok(smRes.body.headcount.every((h) => h.outletId === outlet.id));
  assert.ok((await q(sm.token)).body.headcount.every((h) => h.outletId === outlet.id));
  assert.equal((await q(a.token)).status, 403);
  assert.equal((await http('GET', `/dashboard?from=2026-01-01&to=2026-12-31`, { token: admin })).status, 400, 'rentang maksimal 93 hari');
}]);

const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
assert.equal(login.status, 201);
const ctx = { admin: login.body.accessToken };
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
