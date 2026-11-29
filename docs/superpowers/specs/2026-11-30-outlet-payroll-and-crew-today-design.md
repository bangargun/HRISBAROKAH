# Pengaturan gaji per cabang dan ringkasan hari ini di aplikasi kru

## 1. Pengaturan gaji per cabang

Sekarang satu set angka gaji berlaku untuk semua cabang: gaji pokok percobaan/tetap, batas masa
percobaan, uang makan per hari, tunjangan masa kerja (bulan 7, 13, 19, kenaikan tiap 6 bulan),
potongan terlambat per menit, batas kasbon (%), insentif KPI nilai A.
(Jam kerja, batas istirahat, tanggal tutup buku dan tanggal gajian sudah per cabang.)

Usulan:
- Tiap cabang punya **set angka gajinya sendiri**, diatur di **Cabang → ubah cabang → bagian
  "Pengaturan gaji"** (hanya Super Admin dan HR; Kepala Cabang tidak melihat bagian ini).
- Angka yang sekarang menjadi **Standar**: dipakai cabang yang belum punya pengaturan sendiri dan
  disalin sebagai isian awal saat cabang diatur pertama kali. Penggajian → Pengaturan Gaji menjadi
  "Standar" plus tabel perbandingan semua cabang (cabang mana memakai standar, mana yang khusus).
- Tombol **"Kembalikan ke standar"** di cabang menghapus pengaturan khusus cabang itu.
- Dipakai di semua perhitungan sesuai cabang: hitung gaji (cabang tempat gaji dihitung), KPI dan
  insentif, gaji berjalan di aplikasi kru, batas kasbon (cabang asal kru).
- Setiap perubahan dicatat siapa dan kapan (sama seperti sekarang).
- Data baru: tabel `OutletPayrollSetting` (satu baris per cabang, kolom sama dengan pengaturan
  sekarang). Tidak mengubah data lama; semua cabang tetap memakai Standar sampai diatur.

## 2. Ringkasan hari ini di beranda aplikasi kru

Kartu jam di beranda diganti kartu **Hari ini**:

| Baris | Isi |
|---|---|
| Jadwal | "Masuk 09:00 · Pulang 17:00 (hari kerja / akhir pekan / libur nasional)" dari jam kerja cabang tempat bertugas hari ini; "Libur" bila tidak dijadwalkan; "Jadwal belum dibuat" bila cabang belum menyusun jadwal |
| Masuk | Jam absen masuk + **Tepat waktu** atau **Terlambat N menit**; sebelum absen: "Belum absen" (setelah jam masuk lewat: "Belum absen, sudah lewat N menit") |
| Istirahat | Jatah istirahat cabang (mis. 60 menit); mulai dan selesai tiap istirahat dengan lamanya; saat sedang istirahat: "sejak 12:01, sisa 37 menit"; tanda **lewat batas N menit** |
| Pulang | Jam absen pulang, atau "Belum" dengan jam pulang terjadwal |

- Data dari absen tablet yang sudah diterima server; diperbarui saat beranda dibuka dan ditarik ke bawah.
- Server menambah keterangan jadwal (jenis hari, jam masuk/pulang, jatah istirahat) ke data
  `attendance/today` yang sudah dipakai beranda.

## Pengujian

- Uji API: cabang tanpa pengaturan memakai standar; pengaturan cabang mengubah gaji, KPI insentif,
  batas kasbon dan gaji berjalan hanya untuk cabang itu; kembalikan ke standar; hanya SA/HR.
- Uji API ringkasan hari ini: jenis hari, jam jadwal, terlambat, istirahat berjalan dan lewat batas.
- Uji di browser: form cabang dan kartu Hari ini di aplikasi kru.
