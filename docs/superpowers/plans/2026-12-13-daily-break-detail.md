# Rincian istirahat per hari: rencana kerja

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Presensi Harian (web), rekap tablet, dan riwayat absen HP menampilkan mulai, selesai, durasi, dan denda istirahat per hari.

**Architecture:** `BreakRecapService.dayFines` adalah satu-satunya sumber denda per hari, dibangun di atas `recapFor`, yang juga dipakai gaji. Laporan harian dan riwayat HP menempelkan hasilnya ke setiap absen. Tablet memakai denda per hari dari `attendanceFinesFor`, yang sudah ada, ditambah jam istirahat di paket rekap.

**Tech Stack:** NestJS + Prisma, Next.js (web dan tablet), Flutter (HP kru).

**Spec:** `docs/superpowers/specs/2026-12-13-daily-break-detail-design.md`

## Global Constraints

- Angka denda harus sama dengan gaji dan Rekap Istirahat. Jangan menghitung ulang di frontend.
- Skema database tidak berubah.
- Semua teks dalam bahasa Indonesia.

## Review Focus

- Tanggal di periode gaji yang berbeda dari tanggal lain dalam bulan kalender yang sama (cutoff cabang ≠ akhir bulan). Denda harus mengikuti periode yang benar.
- Istirahat yang belum ditekan selesai. Durasi dihitung sampai sekarang atau sampai pulang, seperti di Rekap Istirahat.
- Kru yang istirahat dua kali dalam sehari. Denda per hari hanya muncul sekali.
- Filter "Semua cabang" di laporan harian. Absen dari beberapa cabang tetap memakai aturan cabangnya masing-masing.

---

### Task 1: `dayFines` dan pemakaiannya di laporan harian dan riwayat

**Files:**
- Modify: `backend/src/modules/breaks/break-recap.service.ts`
- Modify: `backend/src/modules/attendance/attendance.service.ts` (`getAdminDailyReport`, `getHistory`)
- Test: `backend/scripts/e2e-break-rules.mjs` (cek yang sudah ada: "rekap istirahat: terlambat, toleransi…")

**Interfaces:**
- Produces:
  - `BreakRecapService.dayFines(outletId: string, from: string, to: string): Promise<Map<string, DayBreak>>`, dengan key `${employeeId}|${ymd}`.
  - `DayBreak = { breaks: { start: string; end: string | null; minutes: number }[]; lateMinutes: number; charged: number; penalty: number }`.
  - Setiap baris laporan harian dan riwayat mendapat field `breakDay: DayBreak | null`.

- [ ] Di `dayFines`, panggil `recapFor` untuk setiap periode gaji (`payrollPeriod` dengan `payrollCutoffDay` cabang) yang beririsan dengan rentang `from`–`to`. Saring baris ke rentang itu. `penalty = charged × rules.penaltyPerMinute`.
- [ ] Tempelkan `breakDay` per baris, dengan cabang dari absen itu (`r.outletId`). Kelompokkan baris per cabang supaya `dayFines` dipanggil sekali per cabang.
- [ ] Uji e2e: setelah `/payroll/generate` di cek yang sudah ada, `GET /attendance/admin/daily-report?date=${day}&outletId=…` memberi `breakDay` untuk kru `a` dengan `{ lateMinutes: 12, charged: 7, penalty: 7000 }` dan `breaks[0] = { start: '12:00', end: '13:12', minutes: 72 }`.
- [ ] `sh deploy/check.sh` lulus.

### Task 2: Kolom web Presensi Harian

**Files:** Modify `web-admin/src/components/DailyAttendanceModule.tsx`

- [ ] Kolom "Istirahat" diganti menjadi Mulai istirahat, Selesai, Durasi, dan Denda istirahat, dari `breakDay`. Satu baris kecil per istirahat. Durasi berwarna merah bila `lateMinutes > 0`. Denda ditampilkan '–' bila 0.
- [ ] CSV memakai kolom yang sama: `Mulai istirahat`, `Selesai istirahat`, `Durasi istirahat (mnt)`, `Denda istirahat`.
- [ ] `npx tsc --noEmit -p .` lulus.

### Task 3: Tablet "Rekap & denda saya"

**Files:** Modify `backend/src/modules/kiosk/bootstrap.service.ts` (`recapRows`: tambah `breaks: { start, end }[]` per hari, jam WIB HH:mm), `web-admin/src/lib/kiosk/types.ts`, `web-admin/src/components/kiosk/MyRecap.tsx`

- [ ] Ganti kolom Istirahat dengan "mulai–selesai" per istirahat dan durasinya. Kolom Telat istirahat menampilkan menit dan denda rupiah (`charged × rules.breakLatePenaltyPerMinute`). Paket lama yang tanpa `breaks` tetap tampil seperti sekarang.
- [ ] `tsc` lulus.

### Task 4: HP kru, Riwayat absen

**Files:** Modify `mobile_user/lib/screens/attendance_history_screen.dart`

- [ ] Per hari, tampilkan mulai–selesai setiap istirahat, durasi, telat istirahat, dan denda dari `breakDay`. Bila `breakDay` null, tampilan tetap seperti sekarang.
- [ ] `flutter analyze` lulus. Jalankan `sh deploy/check.sh`, lalu commit.
