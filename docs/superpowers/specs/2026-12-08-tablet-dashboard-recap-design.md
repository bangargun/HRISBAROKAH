# Tablet absen: Dashboard dan Rekapan

Keputusan pemilik (8 Desember 2026): tablet punya dua menu, Dashboard dan Rekapan. Rekapan berisi
sub tab Kehadiran, Istirahat, Off & cuti; terbuka untuk semua kru tanpa login; Kehadiran bisa dilihat
hari ini dan periode gaji ini; sakit tanpa surat menjadi pilihan baru di pengajuan.

## Menu tablet
Bilah atas tablet mendapat dua tombol besar: **Dashboard** dan **Rekapan**. Tablet kembali ke
Dashboard sendiri setelah 60 detik tidak disentuh.

### 1. Dashboard (yang sekarang)
Jam, tombol absen, tukar giliran, daftar wajah, kehadiran hari ini, jadwal istirahat. Tidak berubah.

### 2. Rekapan
Data diambil dari server saat dibuka (butuh internet; offline: pesan "Rekapan butuh internet").
Hanya kru cabang tablet ini. Tidak memuat gaji.

**a. Kehadiran** dengan pilihan **Hari ini / Periode ini**
- Hari ini, dikelompokkan:
  - **Hadir tepat waktu**: nama, jam masuk.
  - **Hadir telat**: nama, jam masuk, menit terlambat.
  - **Tidak masuk**, dengan alasan:
    - Sakit rawat inap (surat RS)
    - Sakit rawat jalan (surat dokter)
    - Sakit tanpa surat
    - Izin
    - Cuti (tahunan / khusus)
    - Off
    - **Tanpa keterangan**: dijadwalkan, belum absen, tanpa pengajuan disetujui. Sebelum jam pulang
      cabang ditulis "Belum absen", sesudahnya "Tanpa keterangan".
- Periode ini (sejak awal periode gaji sampai kemarin, plus hari ini): tabel per kru
  Hadir · Telat (kali / menit) · Sakit inap · Sakit jalan · Sakit tanpa surat · Izin · Cuti · Off ·
  Tanpa keterangan, dengan total di bawah.

**b. Istirahat** dengan pilihan **Hari ini / Periode ini**
- Hari ini: per sesi, setiap kru dengan jam mulai dan kembali sebenarnya, lama, menit terlambat
  kembali, tanda mulai otomatis / belum kembali.
- Periode ini: per kru jumlah istirahat, total terlambat kembali, ditoleransi, dipotong.

**c. Off & cuti**
- Per kru: off terpakai dari jatah periode ini, sisa cuti tahunan.
- Pengajuan off / cuti / izin / sakit 14 hari ke depan dan yang menunggu persetujuan, dengan status.

## Sakit tanpa surat (pilihan baru)
- Jenis sakit di aplikasi kru dan tablet: **Rawat inap (surat RS)**, **Rawat jalan (surat dokter)**,
  **Tanpa surat**.
- Gaji: sama dengan rawat jalan, tidak dibayar (gaji pokok ÷ 30). Denda Rp 50.000 untuk sakit di
  akhir pekan / libur nasional tanpa surat tetap dipilih HR di tombol Ubah gaji.
- Persetujuan dan slip menampilkan jenisnya.

## Data
- Tambahan: nilai enum SickType `TANPA_SURAT`. Tidak ada tabel baru.
- Endpoint baru untuk tablet (token tablet): rekap cabang hari ini dan periode ini.

## Pengujian
- API: rekap hari ini mengelompokkan tepat waktu, telat, setiap jenis tidak masuk, tanpa keterangan;
  periode ini menjumlah per kru; hanya kru cabang tablet; tanpa angka gaji.
- Perhitungan gaji: sakit tanpa surat tidak dibayar.
- Browser: menu Dashboard / Rekapan dan ketiga sub tab di ukuran tablet.
