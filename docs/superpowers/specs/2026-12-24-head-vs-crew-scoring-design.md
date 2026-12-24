# Rancangan: penilaian Kepala Cabang dipisah dari kru

Status: **disetujui pemilik 24 Desember 2026 dan sudah dibangun**. Gambar: `docs/mockups/penilaian/` (angka contoh).

## Tujuan
Kru dinilai dari perilaku kerjanya, Kepala Cabang dari hasil outletnya. Sekarang Kepala Cabang masuk ke dua-duanya.

## Siapa Kepala Cabang
Karyawan yang tercatat sebagai kepala di data Cabang (`outlet.manager`). Bila kosong: karyawan cabang itu dengan peran `STORE_MANAGER`.
Jabatan "leader" shift tetap kru. Aturan denda off untuk leader (`isLeader`) tidak berubah.

## Yang berubah
1. **KPI Kru, peringkat Dasbor, rata-rata KPI outlet, peringkat di aplikasi kru:** tanpa Kepala Cabang. Rumus dan bobot kru tetap.
2. **Tab "Scorecard Outlet" menjadi "Kepala Cabang":** dibuka dengan peringkat; klik nama untuk scorecard yang sudah ada. Kepala Cabang hanya melihat miliknya sendiri.
3. **Omzet otomatis dari MRIS** (total hari penjualan 02.00-02.00 bulan itu). Biaya tenaga kerja ikut terisi begitu gaji bulan itu ada. Bagian otomatis naik dari 30% menjadi 50% bobot.
   - Bulan berjalan: target dihitung sebanding dengan hari yang sudah selesai; hari ini tidak ikut.
   - MRIS mati atau outlet tidak berpasangan: indikator kosong dengan keterangan, bukan 0. Scorecard tidak bisa divalidasi final sampai omzet terbaca.
   - Angka yang sudah diisi manual tetap dipakai untuk bulan yang sudah Final (salinan nilainya tidak berubah).
4. **Target omzet** per outlet per bulan diisi dari satu layar "Atur target omzet".
5. **Nilai huruf dan peringkat hanya bila data terisi minimal 70% bobot.** Di bawah itu "Belum lengkap".
6. **Catatan pribadi** (disiplin, istirahat, survei 360 dari kru, kasbon) tampil di scorecard, tidak masuk nilai akhir.
7. **Insentif:** Kepala Cabang tidak lagi mendapat insentif KPI kru. Gantinya "Insentif Kepala Cabang nilai A" di Aturan Gaji, dari scorecard **Final** bulan sebelumnya.
   Berlaku mulai gaji Januari 2027 (dari scorecard Desember). Gaji Desember 2026 dan sebelumnya memakai aturan lama.

## Pendekatan
- **Dipilih:** pakai scorecard Kepala Outlet yang sudah ada, tambah sumber omzet otomatis, dan saring Kepala Cabang dari KPI kru.
- Ditolak: satu rumus gabungan kru dan hasil outlet. Nilainya sulit dijelaskan, dan kru tidak bisa dibandingkan adil dengan kepala.

## Tidak termasuk
Penilaian kru per jabatan, bobot suara kepala di survei 360, laba/food cost/stok otomatis dari MRIS.

## Nominal
Insentif Kepala Cabang nilai A: awal Rp100.000, bisa diubah di Aturan Gaji (0 = nonaktif).
