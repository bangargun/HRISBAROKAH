# Absensi & Gaji Kantor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cabang bertipe Kantor: staf absen lewat HP dengan geofence dan cocok wajah, jam kerja pribadi, libur Minggu dan tanggal merah keagamaan, serta gaji manual dengan template dan potongan alpa.

**Architecture:** `Outlet.kind` menentukan aturan. Rute absen HP lama dipulihkan hanya untuk staf kantor. Kalkulator gaji kantor murni yang terpisah dipanggil dari `PayrollService.generate` bila cabang bertipe Kantor, dan baris gaji ditandai `isOffice`. Larangan urusan sendiri dijaga di server.

**Tech Stack:** NestJS 10, Prisma 5, PostgreSQL, Next.js 14 (web-admin), Flutter web PWA (`mobile_user`).

**Spec:** `docs/superpowers/specs/2026-12-09-office-attendance-design.md`

## Global Constraints

- Skema hanya tambahan (additive). Cabang lama tetap `RESTO`, dan perilaku resto tidak berubah.
- Pesan untuk pengguna dalam Bahasa Indonesia.
- Potongan alpa bawaan Rp 50.000/hari (`PayrollSetting.officeAbsentFine`).
- Radius geofence memakai `Outlet.geofenceRadius` (bawaan 50 m).
- `deploy/check.sh` harus lulus. Tidak deploy sampai diminta.

## Review Focus

1. Staf kantor muncul di roster/papan tablet resto atau di giliran istirahat → harus dikecualikan (uji e2e: bootstrap cabang resto tidak memuat staf kantor; staf kantor tidak dibuatkan giliran).
2. Absen tanpa lokasi atau di luar radius → harus ditolak (e2e: tanpa lat/lng dan di luar radius → 400).
3. Hitung ulang draf kantor menimpa angka manual HR → harus dipertahankan (e2e: ubah, hitung ulang, angka tetap).
4. Kru resto memanggil clock-in → tetap 410 (e2e).
5. HR Admin menyetujui pengajuan atau mengubah baris gajinya sendiri → 403 (e2e).

---

### Task 1: Skema dan util

**Files:** `backend/prisma/schema.prisma`, `backend/prisma/migrations/<ts>_office_outlet/migration.sql`, `backend/src/common/utils/geofence.util.ts`

- [ ] `enum OutletKind { RESTO KANTOR }`; `Outlet.kind OutletKind @default(RESTO)`
- [ ] `EmployeeProfile.officeWorkStart String?`, `officeWorkEnd String?`
- [ ] `PublicHoliday.religious Boolean @default(false)`
- [ ] `Payroll.isOffice Boolean @default(false)`, `transportAllowance Decimal @default(0)`, `officeAbsentDeduction Decimal @default(0)`
- [ ] `PayrollSetting.officeAbsentFine Decimal @default(50000)` (bukan per cabang)
- [ ] Pulihkan `calculateDistanceInMeters(lat1, lng1, lat2, lng2): number` (haversine) dari `402b9e2^`
- [ ] `prisma migrate dev` di DB e2e; `tsc` bersih

### Task 2: Kalkulator gaji kantor (murni, TDD)

**Files:** create `backend/src/modules/payroll/office.calculator.ts`; test `backend/test/office.calculator.test.js`

**Produces:** `officeWorkDays(period, joinDate, endDate|null, religiousHolidays: string[]): string[]`,
`calculateOfficePayroll(input: { period; joinDate; endDate; religiousHolidays; presentDates: string[]; excusedDates: string[]; manual: OfficeManual; absentFine: number; today: string }): OfficeResult`,
dengan `OfficeManual = { basicSalary, tenureAllowance, transportAllowance, bonusIncentive, kasbonDeduction }`
dan `OfficeResult = OfficeManual & { workDays, daysPresent, absentDays, officeAbsentDeduction, netSalary }`.

Uji:
- Minggu dan tanggal religius bukan hari kerja; libur nasional non-religius tetap hari kerja.
- Alpa = hari kerja ≤ `today` dalam masa kerja tanpa hadir/izin; hari yang belum lewat tidak dihitung.
- `net = basic + tenure + transport + incentive − kasbon − 50000 × alpa`, dan tidak pernah di bawah 0.
- Karyawan yang masuk di tengah periode hanya dihitung sejak `joinDate`.

### Task 3: Absen HP dan daftar wajah staf kantor

**Files:** `attendance.controller.ts`, `attendance.service.ts`, `attendance.dto.ts` (dipulihkan), `face-enrollment.service.ts`, `face.controller.ts`, `notifications.service.ts`

**Produces:**
- `POST /attendance/clock-in|clock-out` `{latitude, longitude, photoBase64}`. Selain staf kantor → 410.
- `GET /attendance/today` menambah `office: { isOffice, workStart, workEnd, workday, faceEnrolled }`.
- `POST /face/me` `{photosBase64[3..5], consent}`: daftar wajah mandiri staf kantor.

Aturan:
- Lokasi wajib dan jarak harus ≤ radius.
- Selfie dicocokkan dengan `verifyForAttendance` (dipulihkan, dengan log `FaceCheckLog`).
- Telat = menit sesudah `officeWorkStart`, dengan status LATE.
- Masuk dua kali → 400; pulang tanpa masuk → 400.
- Rute istirahat tetap 410.
- Daftar wajah: hanya staf kantor yang belum punya wajah, wajah tidak boleh mirip karyawan lain (memakai `enrollSelf`), lalu HR diberi notifikasi.

### Task 4: Pengecualian aturan resto dan pengajuan

**Files:** `kiosk/bootstrap.service.ts`, `breaks/break-roster.service.ts`, `kiosk/requests.service.ts` (roster tablet), `kiosk/outlet-recap.service.ts`, `requests/requests.service.ts`

- Daftar kru tablet dan giliran istirahat memakai filter tambahan `outlet: { kind: RESTO }`.
- `createForProfile`: staf kantor yang mengajukan OFF → 400 "Staf kantor libur otomatis setiap Minggu dan tanggal merah keagamaan". Untuk cabang Kantor tanpa `managerId`, status awal `PENDING_HR`.
- Larangan urusan sendiri: `approveOrRejectByStoreManager` dan `approveOrRejectByHr` menolak (403) bila `request.employee.userId === actor.id` dan aktor bukan SUPER_ADMIN.

### Task 5: Gaji kantor di PayrollService

**Files:** `payroll.service.ts`, `payroll.controller.ts`, `payroll.dto.ts`, `payslip-pdf.ts`

- `generate`: bila cabangnya Kantor, setiap karyawan memakai `calculateOfficePayroll`. Angka manual diambil berurutan dari:
  1. draf periode ini;
  2. baris `isOffice` terakhir sebelum periode ini;
  3. `{ basicSalary: aturan pokok sesuai masa kerja, lainnya 0 }`.

  Hasilnya `isOffice: true` dan `kasbonAllocations: []`. RESIGN mengikuti aturan yang ada (dilewati).
- `PUT /payroll/:id/office` `OfficePayrollAdjustmentDto { basicSalary, tenureAllowance, transportAllowance, bonusIncentive, kasbonDeduction, adjustmentNote? }`: hanya untuk draf `isOffice`, menghitung ulang net.
- `payrollTotals`: gross menambah `transportAllowance`, potongan menambah `officeAbsentDeduction`.
- Larangan urusan sendiri: `adjust`, `adjustOffice`, `exclude`, dan `finalize` menolak (403) bila baris milik aktor (atau, untuk finalize, ada baris milik aktor di periode itu), kecuali SUPER_ADMIN.
- Slip PDF: baris `isOffice` hanya menampilkan komponen kantor dan hari alpa, tanpa halaman panduan denda.
- `officeAbsentFine` ikut di pengaturan/DTO aturan gaji.

### Task 6: Web admin

**Files:** form cabang, form karyawan, halaman hari libur, PayrollModule / PayrollRowDialogs, PayrollSettingsModule

- Pilihan Tipe cabang; field jam masuk/pulang kantor; centang Keagamaan.
- Kolom dan dialog Ubah versi kantor; tombol urusan sendiri dinonaktifkan.
- Setelan potongan alpa.

### Task 7: Aplikasi kru

**Files:** `mobile_user/lib/services/api_service.dart`, `widgets/today_card.dart`, `screens/face_enrollment_screen.dart`, `screens/requests_screen.dart`

- Bila `office.isOffice`: kartu Hari Ini menampilkan jam pribadi dan tombol Masuk/Pulang (kamera selfie + lokasi). Bila wajah belum terdaftar, tombol Daftar wajah mengarah ke `POST /face/me`.
- Pilihan Off disembunyikan untuk staf kantor.

### Task 8: e2e dan verifikasi

**Files:** create `backend/scripts/e2e-office.mjs`; daftarkan di `deploy/check.sh`

Mencakup semua Review Focus beserta alur bahagia:
- buat cabang Kantor dan admin berperan HR_ADMIN dengan jam 08:00–16:00
- daftar wajah lewat `/face/me`
- absen masuk di dalam radius
- buat draf gaji, ubah, hitung ulang, lalu cek template ke periode berikutnya

Lalu jalankan `deploy/check.sh`, cek tampilan di browser (stack scratch), dan commit.
