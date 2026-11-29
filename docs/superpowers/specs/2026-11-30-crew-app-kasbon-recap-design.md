# Aplikasi kru: kasbon, rekap kehadiran, slip berjalan, kinerja, kedisiplinan, SOP

## 1-4. Kasbon

- Judul layar dan kartu: **Pengajuan Kasbon** (bukan "Kasbon Darurat").
- **Tenor dihapus.** Semua kasbon dipotong sekaligus di gaji periode berikutnya setelah dicairkan.
  Server selalu menyimpan tenor 1 bulan (isian tenor dari aplikasi lama diabaikan).
- **Tanggal kebutuhan** wajib: hari ini sampai 60 hari ke depan. Kolom baru `KasbonLoan.neededDate`
  (boleh kosong untuk kasbon lama). Tampil di aplikasi kru, di daftar Persetujuan web admin dan di pesan Telegram.
- **Batas 50% gaji pokok.** Gaji pokok = gaji pokok masa percobaan atau tetap dari Pengaturan Gaji,
  sesuai masa kerja karyawan; persennya memakai "Batas kasbon" di Pengaturan Gaji (sekarang 50%).
  - Aplikasi menampilkan batas maksimal ("Maksimal Rp 600.000") dan peringatan saat nominal melebihi.
  - Bila tetap dikirim, pengajuan tersimpan langsung berstatus **Ditolak** dengan keterangan
    "Melebihi 50% gaji pokok (maksimal Rp …)". Tidak masuk antrean Kepala Cabang/HR.
- **Persetujuan tetap di web admin** (menu Persetujuan): Kepala Cabang lalu HR, lalu Keuangan mencairkan.
  Status di aplikasi kru: Menunggu Kepala Cabang → Menunggu HR → **Disetujui** → Dicairkan, atau Ditolak
  dengan alasan. Daftar dimuat ulang tiap layar dibuka dan bisa ditarik ke bawah.

## 5. Kartu Riwayat dihapus

Isinya sama dengan tab riwayat di Cuti & Izin.

## 6. Riwayat kehadiran (kartu baru "Kehadiran")

- Per bulan (pilih bulan): ringkasan hadir, terlambat (kali dan total menit), tidak hadir.
- Daftar per hari: tanggal, jam masuk, jam pulang, terlambat N menit, status.
- Data dari `GET /attendance/history` yang sudah ada (absen tablet).

## 7. Kartu SOP

Sekarang SOP hanya ada sebagai naskah di web admin dan daftar "Pustaka SOP" masih berisi angka contoh.
Usulan:
- HR mengunggah SOP (PDF, judul, kategori) di menu SOP web admin. Tabel `SopDocument` yang sudah ada dipakai.
  Daftar contoh di Pustaka SOP diganti data asli.
- Kru membuka kartu SOP → daftar SOP aktif → baca PDF → tekan **Sudah saya baca** (dicatat di `SopSignature`).
- Web admin menampilkan berapa kru yang sudah membaca tiap SOP.

## 8. Slip gaji berjalan

- Di atas daftar slip final: **Gaji bulan ini (berjalan)**, dihitung ulang setiap dibuka dari absen,
  cuti, kasbon dan sanksi sampai hari ini, dengan rumus yang sama dengan hitung gaji HR.
- Label jelas "Perkiraan sampai hari ini, belum final". Slip final tetap seperti sekarang.

## 9. Penilaian kinerja dan peringkat

- Kartu baru **Kinerja**: nilai KPI bulan berjalan (huruf A-D bila lengkap), rincian disiplin masuk,
  disiplin istirahat, sikap (survei 360°), bebas kasbon, dan insentif bila nilai A.
- **Peringkat di cabang**: urutan semua kru cabang yang sama (nama dan nilai), posisi sendiri disorot.
  Kru yang datanya belum lengkap ditaruh di bawah tanpa nomor peringkat.
- Angka sama persis dengan layar KPI di web admin.

## 10. Kartu Kedisiplinan

- Hanya sanksi milik kru itu sendiri: jenis (teguran lisan, SP1-3, skorsing), nomor surat,
  tanggal kejadian, pelanggaran, tindakan, berlaku sampai, dan label **Masih berlaku / Sudah berakhir**.
- Ringkasan atas: jumlah terlambat bulan ini dan sanksi yang masih berlaku.

## Pengujian

- Uji API: tenor diabaikan, tanggal kebutuhan wajib, tolak otomatis di atas batas, slip berjalan dan KPI
  sama dengan perhitungan HR, peringkat hanya cabang sendiri, kru hanya melihat sanksinya sendiri,
  SOP unggah/baca.
- Uji di browser: aplikasi kru (web preview) untuk setiap kartu.
