# Presensi harian dengan rincian istirahat (bagian A)

Bagian A dari perombakan menu Presensi & Shift. Urutan bagian yang disetujui:
A. Presensi Harian, B. Kehadiran bulanan (dengan koreksi dan hapus "Perlu ditinjau"),
C. Jadwal kalender, Rekap Istirahat, Pantau Tablet live, D. Dasbor baru.

## Maksud

Bang Argun ingin melihat istirahat setiap kru per hari dengan jelas: jam mulai, jam selesai,
berapa lama, dan berapa dendanya hari itu. Tampilan yang sama harus ada di web admin, di tablet
resto, dan di HP kru (hanya data kru itu sendiri).

## Yang dibangun

1. **Web, Presensi Harian.** Kolom "Istirahat" diganti empat kolom: *Mulai istirahat*,
   *Selesai*, *Durasi* (merah bila lewat batas cabang), dan *Denda istirahat* (rupiah, hari
   itu). Kru yang istirahat lebih dari sekali punya satu baris kecil per istirahat. CSV ikut
   kolom baru.
2. **Tablet resto, "Rekap & denda saya".** Tabel per hari menampilkan mulai–selesai istirahat,
   durasi, menit telat istirahat, dan denda rupiah hari itu.
3. **HP kru, Riwayat absen.** Per hari: masuk, pulang, mulai–selesai istirahat, durasi, telat
   masuk, telat istirahat, dan denda istirahat hari itu.

## Aturan hitung

Denda istirahat per hari dihitung persis seperti gaji dan Rekap Istirahat: menit lewat batas
dikurangi toleransi per hari, lalu toleransi per periode yang terpakai berurutan dari awal
periode gaji cabang, sisanya × potongan per menit. Sumbernya satu:
`BreakRecapService.recapFor` (yang juga dipakai gaji), supaya angka di tiga tempat sama.
Istirahat yang belum ditekan selesai dihitung sampai pulang / tutup cabang / sekarang, seperti
Rekap Istirahat.

## Pendekatan

- Dipilih: satu fungsi backend `BreakRecapService.dayFines(outletId, from, to)` yang memanggil
  `recapFor` untuk setiap periode gaji yang mencakup rentang tanggal, lalu memberi peta
  `employeeId|tanggal -> { lateMinutes, charged, penalty }` dan rincian istirahat. Laporan harian
  (web) dan riwayat (HP) memakainya; tablet sudah menerima rincian denda per hari dari
  `attendanceFinesFor`, cukup ditambah jam mulai/selesai istirahat di paket rekap.
- Ditolak: menghitung ulang denda di frontend (angka bisa berbeda dari gaji); menyimpan denda
  per hari di database (harus dijaga ulang setiap HR mengedit istirahat).

## Bukan bagian A

Jadwal "dianggap masuk semua sampai ada pengajuan atau pelanggaran" (masukan Bang Argun) masuk
bagian C, karena mengubah cara gaji menghitung off dan mangkir.
