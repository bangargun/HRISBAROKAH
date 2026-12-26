// Uji Live Presensi: keadaan tiap kru, cabang tempat ia bertugas, isian HR, lewat tengah malam, dan batas akses.
import assert from 'node:assert/strict';
import { createOutlet, http, sql } from './e2e-kiosk.mjs';

// Data awal hanya punya dua jabatan; yang lain dibuat di departemen Service
const position = (title) =>
  sql(`select id from "Position" where title='${title}' limit 1`) ||
  sql(`insert into "Position"(id,"departmentId",title) select gen_random_uuid(),id,'${title}' from "Department" where name='Service (FOH)' returning id`).split('\n')[0];
const ymd = (ms = 0) => new Date(Date.now() + 7 * 3_600_000 + ms).toISOString().slice(0, 10);
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
let seq = 0;

async function person(admin, outlet, title = 'Senior Waiter', role = 'EMPLOYEE') {
  const tag = `${Date.now().toString(36)}v${seq++}`;
  const body = { username: `lv.${tag}`, password: 'lv-pass-1234', role, nik: `V${tag}`, fullName: `Kru ${tag}`, phone: '0800', outletId: outlet.id, positionId: position(title), joinDate: '2025-01-01' };
  const r = await http('POST', '/employees', { token: admin, body });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await http('POST', '/auth/login', { body: { username: body.username, password: body.password } });
  return { id: r.body.id, token: login.body.accessToken };
}
const schedule = (e, outlet) => sql(`insert into "ShiftSchedule"(id,"employeeId",date,"outletId") values (gen_random_uuid(),'${e.id}','${ymd()}',${outlet ? `'${outlet.id}'` : 'null'})`);
const clockIn = (e, outlet, min, date = ymd(), out = null) =>
  sql(`insert into "Attendance"(id,"employeeId","outletId",date,"clockInTime","clockOutTime",source) values (gen_random_uuid(),'${e.id}','${outlet.id}','${date}','${ago(min)}',${out === null ? 'null' : `'${ago(out)}'`},'TABLET') returning id`).split('\n')[0];
const hours = (outlet, start, end) => sql(`update "Outlet" set ${['weekday', 'weekend', 'holiday'].map((d) => `"${d}WorkStart"='${start}', "${d}WorkEnd"='${end}'`).join(', ')} where id='${outlet.id}'`);

const login = await http('POST', '/auth/login', { body: { username: process.env.E2E_ADMIN_USER, password: process.env.E2E_ADMIN_PASS } });
assert.equal(login.status, 201);
const admin = login.body.accessToken;

const a = await createOutlet(admin);
const b = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}LB`);
hours(a, '00:00', '23:59');
hours(b, '23:59', '08:00');

const cook = await person(admin, a, 'Cook Station 1');
const resting = await person(admin, a, 'Kasir / Head Cashier');
const done = await person(admin, a);
const absent = await person(admin, a);
const sick = await person(admin, a);
const off = await person(admin, a);
const guest = await person(admin, a);
const manual = await person(admin, a);
const overnight = await person(admin, a);
const notYet = await person(admin, b);
const head = await person(admin, a, 'Kepala Cabang Resto', 'STORE_MANAGER');
const owner = await person(admin, a, 'Senior Waiter', 'OWNER');
const asst = await person(admin, b, 'Supervisor Operasional Area', 'ASST_SPV_SERVICE');
const finance = await person(admin, b, 'Senior Waiter', 'FINANCE_ADMIN');

for (const e of [cook, resting, done, absent, manual]) schedule(e);
schedule(guest, b);
schedule(notYet);
clockIn(cook, a, 5);
const row = clockIn(resting, a, 90);
sql(`insert into "AttendanceBreak"(id,"attendanceId","startBreak","endBreak","totalMinutes") values (gen_random_uuid(),'${row}','${ago(80)}','${ago(60)}',20),(gen_random_uuid(),'${row}','${ago(30)}',null,null)`);
clockIn(done, a, 60, ymd(), 1);
// Pindah bertugas: jadwal dan absen di cabang B, terdaftar di A
clockIn(guest, b, 5);
// Shift kemarin yang belum absen pulang masih berjalan
clockIn(overnight, a, 600, ymd(-86_400_000));
sql(`insert into "EmployeeRequest"(id,"employeeId",type,status,"startDate","endDate",reason,"updatedAt") values (gen_random_uuid(),'${sick.id}','SAKIT','APPROVED','${ymd()}','${ymd()}','uji',now())`);
const adminUser = sql(`select id from "User" where username='admin'`);
sql(`insert into "ManualAttendanceDay"(id,"employeeId",date,kind,reason,"enteredById","updatedAt") values (gen_random_uuid(),'${manual.id}','${ymd()}','OFF',(enum_range(null::"ManualDayReason"))[1],'${adminUser}',now())`);

sql(`update "EmployeeProfile" set gender='Perempuan' where id='${cook.id}'`);

// Kantor: jam per orang, HR dan Keuangan ikut absen, libur Minggu dan tanggal merah keagamaan
const office = await createOutlet(admin, `${Date.now().toString(36).toUpperCase()}KT`);
sql(`update "Outlet" set kind='KANTOR' where id='${office.id}'`);
const inOffice = {};
for (const [key, role, start, end] of [
  ['working', 'HR_ADMIN', '00:00', '23:59'], ['late', 'FINANCE_ADMIN', '00:00', '23:59'], ['early', 'AREA_MANAGER', '23:59', '23:59'],
  ['noHours', 'AREA_MANAGER', null, null], ['asst', 'ASST_SPV_SERVICE', '00:00', '23:59'], ['boss', 'OWNER', null, null],
]) {
  inOffice[key] = await person(admin, office, 'Senior Waiter', role);
  if (start) sql(`update "EmployeeProfile" set "officeWorkStart"='${start}', "officeWorkEnd"='${end}' where id='${inOffice[key].id}'`);
}
clockIn(inOffice.working, office, 5);
const holiday = sql(`select religious from "PublicHoliday" where date='${ymd()}'`) === 't';
const openToday = new Date(`${ymd()}T00:00:00Z`).getUTCDay() !== 0 && !holiday;

const get = async (token) => {
  const r = await http('GET', '/live-attendance', { token });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.outlets;
};
const all = await get(admin);
const crew = (outlet) => new Map(all.find((o) => o.id === outlet.id).crew.map((p) => [p.employeeId, p]));
const inA = crew(a);
const inB = crew(b);
const status = (m, e) => m.get(e.id)?.status;
assert.deepEqual(
  [cook, resting, done, absent, sick, off, manual, overnight].map((e) => status(inA, e)),
  ['WORKING', 'BREAK', 'DONE', 'ABSENT', 'LEAVE', 'OFF', 'OFF', 'WORKING'],
);
assert.equal(inA.get(cook.id).area, 'KITCHEN');
assert.equal(inA.get(cook.id).gender, 'Perempuan');
assert.equal(inA.get(resting.id).gender, null);
assert.equal(inA.get(resting.id).area, 'CASHIER');
assert.equal(inA.get(resting.id).breaks.length, 2);
assert.equal(inA.get(sick.id).leaveType, 'SAKIT');
// Tamu tampil sekali saja, di cabang tempat ia bertugas; admin (Owner) bukan kru
assert.equal(status(inA, guest), undefined);
assert.equal(status(inB, guest), 'WORKING');
assert.ok(inB.get(guest.id).homeOutletName);
assert.equal(status(inB, notYet), 'NOT_YET');
assert.equal(status(inA, owner), undefined);
console.log('PASS live: keadaan kru, tamu, isian HR, dan shift lewat tengah malam');

const inK = crew(office);
const day = (s) => (openToday ? s : 'OFF');
assert.deepEqual(
  ['working', 'late', 'early', 'noHours', 'asst', 'boss'].map((k) => status(inK, inOffice[k])),
  ['WORKING', day('ABSENT'), day('NOT_YET'), day('NOT_YET'), 'ABSENT', undefined],
);
assert.equal(all.find((o) => o.id === office.id).kind, 'KANTOR');
assert.equal(all.at(-1).kind, 'KANTOR');
assert.equal(inK.get(inOffice.working.id).area, 'OFFICE');
assert.equal(inK.get(inOffice.early.id).workStart, '23:59');
assert.equal(inK.get(inOffice.noHours.id).workStart, null);
const late = await http('GET', '/live-attendance/late', { token: admin });
assert.equal(late.status, 200);
assert.ok(late.body.every((i) => i.outletId !== office.id));
console.log('PASS live: staf Kantor dengan jam masing-masing, tanpa peringatan telat');

assert.deepEqual((await get(head.token)).map((o) => o.id), [a.id]);
for (const u of [owner, asst]) assert.ok((await get(u.token)).length >= 2);
for (const u of [finance, cook]) assert.equal((await http('GET', '/live-attendance', { token: u.token })).status, 403);
assert.equal((await http('GET', '/live-attendance')).status, 401);
console.log('PASS live: Kepala Cabang hanya cabangnya; Keuangan dan kru ditolak');
