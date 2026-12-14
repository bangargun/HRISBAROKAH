# Tanggal mulai hitung absensi otomatis + isian manual harian

## Tujuan
Aplikasi baru diluncurkan. Hari-hari sebelum aplikasi dipakai tidak boleh dihitung otomatis
(tidak ada data absen, jadi semua tampak alpa dan kena denda). Bagian itu diisi HR secara manual
per orang per hari. Sejak tanggal mulai, sistem menghitung sendiri seperti sekarang.

## Keputusan pemilik
- Ada satu tanggal "Mulai hitung absensi otomatis", bisa diubah.
- Karyawan dihitung otomatis sejak tanggal yang lebih akhir antara tanggal mulai dan tanggal bergabung.
- Sebelum tanggal mulai, data diisi manual per orang per hari (bukan rekap jumlah).

## Pendekatan
- Disimpan sebagai data terpisah (bukan baris absen palsu): isian manual tidak bercampur dengan
  absen tablet/HP yang punya foto dan jam.
- Satu fungsi bersama mengubah bahan hitung (absen, jadwal, pengajuan) sebelum dihitung: dipakai
  oleh gaji, rekap Kehadiran bulanan, dan Dashboard, sehingga ketiganya selalu sama.
- Ditolak: rekap jumlah per orang (pilihan pemilik: harian); Koreksi Absen (per hari, batas 3/bulan).

## Data (tambahan saja)
- `PayrollSetting.attendanceAutoStart` (tanggal, boleh kosong). Kosong = semua dihitung otomatis seperti sekarang.
- Tabel baru `ManualAttendanceDay`: karyawan, tanggal, jenis (`HADIR`, `TELAT`, `ALPA`, `OFF`),
  menit telat (untuk TELAT), diisi oleh, waktu. Satu baris per karyawan per tanggal.
  Hanya boleh untuk tanggal sebelum tanggal mulai.

## Aturan hitung
Untuk tanggal sebelum tanggal mulai:
- Hanya isian manual yang dipakai. Absen tablet/HP, jadwal, dan denda istirahat di tanggal itu diabaikan.
- HADIR = hadir tepat waktu (uang makan). TELAT = hadir + telat (potongan telat per hari seperti biasa).
  ALPA = mangkir (potong gaji harian). OFF = hari off (masuk jatah off, denda off weekend/libur/kelebihan seperti biasa).
- Sel kosong = tidak dihitung apa pun (bukan alpa, bukan off).
- Cuti/izin/sakit yang disetujui tetap berlaku seperti biasa.
Sejak tanggal mulai: tidak berubah.
Staf kantor: HADIR/TELAT dihitung hadir, ALPA dipotong seperti alpa kantor, OFF/kosong tidak dipotong.

## Tampilan
- Tab baru di Presensi & Shift: **Isian Manual**.
  - Atas: "Absensi dihitung otomatis sejak [tanggal]" + tombol ubah (Super Admin dan HR).
  - Pilih cabang dan bulan; tabel karyawan × tanggal (hanya tanggal sebelum tanggal mulai).
  - Tiap sel: kosong / H / T + menit / A / O. Tombol Simpan sekaligus.
  - Periode gaji yang sudah final tidak bisa diubah.
- Presensi Harian: tanggal sebelum tanggal mulai menampilkan isian manual dengan tanda "manual";
  tanpa isian tertulis "Belum diisi".
- Kehadiran bulanan dan Dashboard memakai hitungan yang sama.
- Hak akses: lihat = yang bisa melihat presensi; isi dan ubah tanggal = Super Admin dan HR.

## Yang diserahkan ke pembuat
Bentuk API, tata letak tabel, dan cara isi cepat (misalnya isi satu kolom sekaligus).
