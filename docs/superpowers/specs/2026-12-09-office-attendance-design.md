# Absensi & Gaji Kantor (cabang bertipe Kantor)

Tanggal: 2026-12-09 · Status: draf, menunggu persetujuan Bang Argun

## Maksud dan alasan

Barokah Grup punya staf **admin kantor**. Kantor adalah salah satu cabang (outlet), tetapi aturannya
berbeda dari resto: admin tidak bekerja dalam shift resto, tidak absen di tablet, tidak kena denda
resto, dan gajinya disusun manual oleh HR. Sistem sekarang memperlakukan semua cabang sebagai resto
(absen hanya lewat tablet sejak commit `402b9e2`, aturan gaji resto otomatis), sehingga admin kantor
belum bisa diurus dengan benar.

## Tujuan

1. Cabang punya **tipe**: `RESTO` (bawaan, semua cabang yang ada) atau `KANTOR`.
2. Karyawan yang ditempatkan di cabang `KANTOR` (selanjutnya "staf kantor"):
   - **Absen Masuk/Pulang dari HP sendiri** lewat aplikasi kru `/kru/`, hanya bila HP berada dalam
     radius geofence titik kantor (`Outlet.latitude/longitude/geofenceRadius`, bawaan 50 m) dan
     dengan **selfie yang dicocokkan dengan wajah terdaftar**.
   - Punya **jam masuk dan jam pulang pribadi** (diatur HR per orang).
   - **Libur otomatis** setiap hari **Minggu** dan setiap **tanggal merah keagamaan**. Tidak perlu
     mengajukan Off. Libur nasional non-keagamaan (mis. 17 Agustus) tetap hari kerja.
   - **Terlambat dicatat** (menit telat terlihat di rekap) tetapi **tanpa denda**.
   - **Tidak ada** istirahat (giliran maupun denda), **tidak ada** tunjangan kehadiran, **tidak ada**
     denda Off.
   - Cuti, izin, dan sakit tetap lewat pengajuan yang sudah ada.
   - **Alpa** (hari kerja tanpa absen dan tanpa pengajuan yang disetujui) dipotong **Rp 50.000 per hari**.
3. **Gaji staf kantor** hanya terdiri dari:
   - pendapatan: gaji pokok, tunjangan lama bekerja, tunjangan transportasi, insentif
   - potongan: kasbon, potongan alpa (otomatis, Rp 50.000 × hari alpa)

   Semua komponen kecuali potongan alpa **diisi manual oleh HR**. Angka bulan lalu menjadi
   **template** bulan berikutnya: draf baru otomatis terisi angka periode sebelumnya, dan HR hanya
   mengubah yang berbeda.

## Bukan tujuan

- Absen HP untuk kru resto tetap tertutup. Rute HP hanya terbuka untuk staf kantor.
- Tidak ada lembur, service charge, BPJS otomatis, atau PPh 21 untuk kantor.
- Tidak ada jadwal mingguan yang bervariasi per hari (lihat "Keputusan saya").

## Hal yang harus dihindari

- Staf kantor terhitung oleh aturan resto: muncul di papan tablet, ikut giliran istirahat, kena
  denda telat/Off, atau dihitung "Belum absen" di dashboard tablet resto.
- Absen HP bisa dilakukan dari luar kantor, atau oleh orang lain (tanpa cocok wajah).
- Cicilan kasbon dari pengajuan kasbon **juga** dipotong otomatis sehingga kasbon terpotong dua kali.
- Mengubah data atau perilaku cabang resto yang sudah ada.

## Batasan

- Skema hanya **ditambah** (additive), sehingga data lama aman.
- Zero Mock Policy: semua angka dari basis data.
- VPS bersama: tidak menyentuh aplikasi lain.
- Pengujian: `deploy/check.sh` lulus, ditambah suite e2e baru untuk kantor, ditambah uji unit kalkulator.

## Pendekatan yang dipertimbangkan

| | Pendekatan | Untung/rugi |
|---|---|---|
| **A (dipilih)** | Tipe cabang `KANTOR`; semua aturan mengikuti tipe cabang tempat karyawan ditempatkan | Sesuai cara pemilik melihatnya ("Kantor itu salah satu outlet"); HR cukup memindah karyawan ke cabang Kantor |
| B | Tanda "aturan kantor" per karyawan | Lebih fleksibel (admin di resto), tetapi bukan yang diminta dan HR harus mencentang satu per satu |
| C | Aplikasi/halaman absen terpisah | Lebih banyak kerja dan login ganda, tanpa keuntungan |

Bang Argun memilih **A**.

## Rancangan

### Data (tambahan saja)

- `enum OutletKind { RESTO KANTOR }`; `Outlet.kind OutletKind @default(RESTO)`.
- `EmployeeProfile.officeWorkStart String?` dan `officeWorkEnd String?` (HH:mm). Hanya dipakai staf kantor.
- `PublicHoliday.religious Boolean @default(false)`. HR menandai tanggal merah keagamaan di halaman
  hari libur yang ada.
- `Payroll.transportAllowance Decimal @default(0)` dan `Payroll.officeAbsentDeduction Decimal @default(0)`.
  Gaji pokok, tunjangan lama bekerja (`tenureAllowance`), insentif (`bonusIncentive`), dan kasbon
  (`kasbonDeduction`) memakai kolom yang sudah ada. Jumlah hari alpa memakai `absentDays`.
- `PayrollSetting.officeAbsentFine Decimal @default(50000)`, agar nominal bisa diubah HR tanpa rilis.

### Absen HP staf kantor (backend)

- `POST /attendance/clock-in` dan `/attendance/clock-out` tetap menjawab 410 "Absen hanya lewat
  tablet cabang" untuk semua orang **kecuali** staf kantor aktif.
- Untuk staf kantor, alur lama dari riwayat git (`402b9e2^`) dipulihkan secukupnya:
  - jarak HP ke titik kantor dihitung (`geofence.util`); di luar radius → ditolak dengan pesan jarak
  - selfie diverifikasi dengan wajah terdaftar (`verifyForAttendance`); tanpa wajah terdaftar →
    ditolak dengan arahan mendaftar wajah dulu
  - foto, jarak, dan skor wajah disimpan di kolom `Attendance` yang sudah ada; `source = MOBILE`
- **Telat**: `lateMinutes` = menit sesudah `officeWorkStart` (ditambah toleransi 0). Hanya dicatat.
- Masuk dua kali di hari yang sama ditolak. Pulang tanpa Masuk ditolak.
- Absen pada hari Minggu/tanggal merah keagamaan tetap diterima dan dicatat, tetapi tidak
  mempengaruhi gaji.
- Rute istirahat tetap 410 untuk semua orang.
- Staf kantor tanpa `officeWorkStart/End` → absen diterima, telat tidak dihitung, dan web admin
  menandai "Jam kerja belum diatur".

### Peran akun staf kantor

Staf kantor bisa berperan **Karyawan (EMPLOYEE)**, **HR Admin**, atau **Finance Admin** (keputusan Bang Argun).
Aturan kantor mengikuti tipe cabang, bukan peran. Karena itu:
- Absen HP, `today`, dan login aplikasi `/kru/` berlaku untuk staf kantor apa pun perannya. Daftar
  pengecualian `ADMIN_ROLES` yang ada tidak boleh menghalangi mereka.
- **Larangan urusan sendiri**: pengguna web admin tidak bisa menyetujui atau menolak pengajuan
  miliknya sendiri, dan tidak bisa mengubah, mengecualikan, atau memfinalisasi baris gaji miliknya
  sendiri (tombol dinonaktifkan dan server menolak). SUPER_ADMIN tetap bisa melakukan semuanya.
  Aturan ini berlaku umum, tidak hanya untuk kantor.

### Daftar wajah staf kantor (lewat HP sendiri)

Keputusan Bang Argun: staf kantor mendaftarkan wajah sendiri lewat HP. Pengamannya:
- Hanya bila karyawan itu **belum punya wajah terdaftar** dan cabangnya bertipe Kantor. Mengganti
  wajah yang sudah ada tetap hanya bisa dilakukan HR di web admin.
- Ditolak bila wajahnya cocok dengan wajah karyawan lain, memakai pemeriksaan yang sama dengan
  pendaftaran mandiri di tablet (`enrollSelf`).
- HR/Kepala cabang mendapat notifikasi berisi foto pendaftaran, sehingga bisa menghapus wajah yang salah.
- Layar `face_enrollment_screen` yang sudah ada di aplikasi kru dipakai, dengan rute backend
  pendaftaran mandiri baru yang berbasis JWT, bukan PIN tablet.

### Aplikasi kru (`mobile_user`, PWA `/kru/`)

- Respons profil atau `today` membawa `outletKind`. Bila `KANTOR`: kartu Hari Ini menampilkan jam
  kerja pribadi dan tombol **Masuk** / **Pulang**, yang membuka kamera selfie (layar
  `face_camera_screen` yang sudah ada) lalu mengirim foto dan lokasi.
- Bila wajah belum terdaftar: arahkan ke pendaftaran wajah mandiri (lihat di atas).
- Pengajuan cuti/izin/sakit memakai layar Pengajuan yang sudah ada di aplikasi (`POST /requests/general`).
- Untuk kru resto tidak ada yang berubah.

### Pengecualian dari aturan resto

Staf kantor dikecualikan dari:
- bootstrap/roster tablet, papan tablet, dan Rekapan tablet
- pembagian giliran istirahat (`break-roster`)
- dashboard "Belum absen" resto
- semua aturan gaji resto (denda telat, Off, istirahat, tunjangan kehadiran, makan, keluarga,
  service charge, lembur, kasbon otomatis)

Cabang Kantor tidak perlu tablet. Halaman cabang di web admin menyembunyikan pengaturan resto
(jam buka, jendela istirahat, giliran) bila tipenya Kantor.

### Gaji kantor

- `computePeriod` untuk cabang `KANTOR` memakai kalkulator murni baru `office.calculator.ts`:
  - **hari kerja** = tanggal dalam periode gaji (sesuai `payrollCutoffDay` cabang), dalam masa kerja,
    yang bukan Minggu dan bukan `PublicHoliday.religious`
  - **alpa** = hari kerja tanpa `Attendance` dengan `clockInTime` dan tanpa pengajuan
    cuti/izin/sakit yang disetujui di tanggal itu
  - potongan alpa = `absentDays × officeAbsentFine`
- Komponen manual (gaji pokok, tunjangan lama bekerja, transportasi, insentif, kasbon), saat draf dibuat:
  - Diambil dari **payroll periode sebelumnya** karyawan itu (status apa pun selain dikecualikan).
  - Bila belum ada: gaji pokok dari data karyawan, dan komponen lain 0.
  - Saat **hitung ulang** draf, angka yang sudah diubah HR dipertahankan (sama seperti penyesuaian
    manual yang ada sekarang); hanya hari alpa dan potongannya yang dihitung ulang.
- Total = gaji pokok + tunjangan lama bekerja + transportasi + insentif − kasbon − potongan alpa.
- Dialog **Ubah** di Penggajian untuk baris kantor hanya menampilkan lima kolom manual itu.
- Slip PDF untuk staf kantor hanya menampilkan komponen kantor dan jumlah hari alpa, tanpa
  halaman panduan denda resto.
- Pengajuan kasbon dari staf kantor tetap bisa diajukan dan disetujui, tetapi **tidak** dipotong
  otomatis. HR mengisi potongannya manual.

### Web admin

- Form cabang: pilihan **Tipe cabang (Resto/Kantor)**.
- Form/detail karyawan: **Jam masuk** dan **Jam pulang kantor** (tampil bila cabangnya Kantor).
- Hari libur: centang **Keagamaan**.
- Presensi & Shift / rekap: staf kantor tampil dengan jam pribadi, menit telat, lokasi dan selfie, dan
  status alpa.
- Penggajian: baris kantor memakai kolom kantor (lihat di atas).

## Keputusan saya (silakan koreksi saat membaca)

- Jam kerja pribadi **sama untuk Senin sampai Sabtu**; tidak ada jam khusus Sabtu.
- Toleransi telat 0 menit (hanya dicatat, jadi tidak ada efek pada gaji).
- Lupa absen pulang: hari tetap dihitung hadir, dan rekap menandai "Tidak absen pulang".
- Pengajuan **Off** tidak ditawarkan kepada staf kantor, karena liburnya otomatis.
- Nominal Rp 50.000 bisa diubah di Aturan Gaji.
- Sakit (termasuk Sakit tanpa surat), izin, dan cuti yang **disetujui** tidak dihitung alpa.
- Gaji pokok draf pertama diambil dari aturan gaji yang berlaku untuk cabang Kantor
  (`OutletPayrollSetting` atau `PayrollSetting`), lalu HR mengubahnya. Tidak ada field gaji per karyawan baru.
- Bulan pertama dan bulan terakhir tidak diprorata otomatis; HR menyesuaikan angkanya manual. Hari alpa
  hanya dihitung dalam masa kerja.
- Karyawan yang pindah antara resto dan kantor di tengah periode dihitung menurut cabangnya saat draf
  gaji dibuat (sama seperti sekarang). Hari sebelum pindah tidak dipisah; HR menyesuaikan manual bila perlu.

## Diserahkan ke pembangun

Nama rute dan berkas, susunan tampilan, pesan galat yang tepat, dan pembagian uji, selama semua
perilaku di atas teruji.
