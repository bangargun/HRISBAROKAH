# Aturan istirahat, tukar giliran, pengajuan off H-3, rekap istirahat

Keputusan pemilik (1 Desember 2026).

## 1. Siapa yang dapat giliran istirahat
- Semua kru yang dijadwalkan masuk hari itu, **kecuali Supervisor**. Asisten Supervisor dan Kepala
  Cabang tetap dapat giliran.
- Kru yang **tidak masuk** tidak dapat giliran:
  - cuti, izin, sakit, atau off yang disetujui untuk tanggal itu: dikeluarkan dari giliran;
  - belum absen masuk saat sesinya dimulai: ditandai "belum masuk" di papan tablet dan bot, tidak
    dimulai otomatis, dan tidak dihitung terlambat istirahat.

## 2. Mulai istirahat
- Boleh mulai paling cepat 10 menit sebelum sesi (sudah berlaku) dan **paling lambat 10 menit
  setelah sesi dimulai**.
- Lewat 10 menit belum menekan Istirahat: sistem **memulai istirahat otomatis** pada jam mulai sesi
  + 10 menit (tercatat "otomatis").
- Batas kembali = jam mulai istirahat + durasi istirahat cabang. Karena mulai paling lambat +10 menit,
  sesi yang berakhir 18:00 paling lambat kembali **18:10**.

## 3. Tidak menekan selesai istirahat
- Dianggap **masih istirahat**. Menit terlambat terus bertambah sampai kru menekan selesai istirahat
  atau absen pulang (bila tidak keduanya: sampai jam tutup cabang).

## 4. Potongan terlambat kembali dari istirahat
- Menit terlambat per hari = jam kembali − batas kembali.
- Toleransi **5 menit per hari** dan **15 menit per periode gaji** (cut off):
  - menit di atas 5 pada hari itu langsung dipotong;
  - menit yang ditoleransi (maks. 5/hari) dijumlah; setelah total 15 menit dalam periode, sisanya
    ikut dipotong.
  - Contoh: telat 8 menit = 3 menit dipotong, 5 menit masuk kuota toleransi.
- Potongan **Rp 1.000 per menit**. Ketiga angka bisa diubah di Aturan Gaji (Standar dan per cabang).
- Tampil di gaji, slip PDF (rincian per tanggal), dan Jenis potongan.

## 5. Supervisor dan Asisten Supervisor
- **Tidak kena potongan terlambat masuk** (menit terlambat tetap dicatat).
- Aturan lain (terlambat istirahat, denda off, mangkir) tetap berlaku.

## 6. Tukar giliran antar kru
- Di aplikasi kru (kartu Hari Ini): **Tukar giliran** → pilih rekan di sesi lain hari itu → rekan
  menerima pesan dan menekan **Setuju** atau **Tolak**. Setuju = sesi keduanya langsung bertukar,
  tanpa persetujuan Kepala Cabang. Kepala Cabang mendapat pemberitahuan.
- Hanya untuk hari ini dan besok, dan hanya sebelum sesi kedua kru dimulai. Permintaan yang belum
  dijawab batal sendiri saat sesi pertama dari keduanya dimulai.
- Tablet ikut memakai giliran baru (diperbarui setiap 5 menit).

## 7. Pengajuan off (baru)
- Jenis pengajuan baru **Off** di aplikasi kru dan tablet.
- Paling lambat **H-3**: tanggal off minimal 3 hari setelah tanggal pengajuan. Pengajuan H-1 atau H-2
  **ditolak** dengan pesan; bila kru tetap tidak masuk, harinya dihitung **mangkir** (dipotong gaji
  harian).
- Alur persetujuan sama dengan cuti (Kepala Cabang, lalu HR). Off yang disetujui otomatis mengosongkan
  jadwal hari itu, jadi dihitung off di gaji (jatah 2 hari, denda akhir pekan/libur nasional tetap).

## 8. Sub-tab Rekap Istirahat (Presensi & Shift)
- Pilih cabang dan periode gaji (atau satu tanggal).
- **Per hari**: tanggal, kru, sesi, mulai, selesai, durasi, menit terlambat, ditoleransi, dipotong,
  tanda (otomatis / belum selesai / di luar giliran / diubah).
- **Ubah** (HR dan Super Admin): jam mulai dan selesai, catatan wajib; tercatat siapa dan kapan.
  **Tambah** istirahat untuk kru yang lupa menekan. Kepala Cabang dan Supervisor hanya melihat
  cabangnya.
- **Rekap per kru** untuk periode: hari istirahat, total telat, ditoleransi, dipotong, potongan Rp.
- Perubahan masuk ke gaji saat draf **Hitung ulang**.

## Data (tambahan saja)
- AttendanceBreak: autoStarted, editedById, editedAt, editNote.
- RequestType: OFF. Tabel baru BreakSwapRequest.
- Aturan gaji: breakLatePenaltyPerMinute (1000), breakLateDailyTolerance (5),
  breakLateMonthlyTolerance (15). Payroll: breakLateMinutes, breakLatePenalty.
