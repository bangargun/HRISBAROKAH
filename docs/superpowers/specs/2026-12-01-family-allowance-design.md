# Tunjangan keluarga di penggajian

## Aturan
- **Nominal:** Rp 200.000 per bulan. Bisa diubah HR di **Penggajian → Pengaturan**, baik untuk Standar
  maupun per cabang (sama seperti uang makan dan tunjangan masa kerja).
- **Siapa:** karyawan dengan status perkawinan **Menikah** di Data Diri saat gaji dihitung.
  "Belum menikah", "Cerai hidup" dan "Cerai mati" tidak mendapat.
- **Mulai kapan:** mulai **gajian kedua** karyawan. Gajian pertama (periode tempat tanggal masuknya
  jatuh, termasuk yang masuk tepat di awal periode) tidak mendapat. Contoh tutup buku tanggal 25:
  masuk 20 Nov → gajian pertama periode 26 Okt–25 Nov (tanpa tunjangan), gajian kedua 26 Nov–25 Des
  (dapat Rp 200.000).
- **Besaran:** dibayar penuh; ikut prorata hanya bila karyawan keluar di tengah periode
  (sama seperti tunjangan masa kerja).
- Tidak dipotong karena tidak hadir; masuk ke total pendapatan sebelum potongan.

## Yang berubah
- Kolom baru **Tunjangan keluarga** di tabel gaji web admin, di Aturan Gaji (Standar, per cabang, dan
  tabel perbandingan cabang), dan di slip gaji aplikasi kru. (Aplikasi belum punya ekspor atau slip PDF.)
- Gaji bersih = gaji pokok + uang makan + tunjangan masa kerja + **tunjangan keluarga** + insentif KPI
  − potongan.
- Status perkawinan diubah HR di data karyawan atau kru di Data Diri; draf gaji mengikuti status
  terbaru saat dihitung ulang. Gaji yang sudah final tidak berubah.

## Data
- Tambahan kolom (aman): `Payroll.familyAllowance`, `PayrollSetting.familyAllowance` (bawaan 200000),
  `OutletPayrollSetting.familyAllowance` (bawaan 200000). Tidak ada data yang dihapus.
- Saat ini di produksi: 1 karyawan berstatus Menikah, 23 Belum menikah, 3 Cerai hidup.

## Pengujian
- Uji perhitungan: menikah di gajian pertama = 0, gajian kedua = 200.000, belum menikah = 0,
  keluar di tengah periode = prorata, nominal per cabang dipakai.
- Uji API: buat draf gaji, kolom tunjangan keluarga dan gaji bersih sesuai.
- Cek di browser: kolom tampil di tabel gaji dan di pengaturan.
