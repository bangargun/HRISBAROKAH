# Kehadiran bulanan dengan koreksi langsung (bagian B)

## Tujuan
"Kehadiran" adalah rekap presensi sebulan per cabang. Koreksi absen dilakukan dari sel hari itu, sehingga tab Koreksi Absen dan Perlu ditinjau dihapus.

## Yang dibangun
- Tabel kru × tanggal 1–akhir bulan. Kode sel: H hadir, T telat, A alpa (mangkir), C cuti, I izin, S sakit, L libur/off, · belum lewat, kosong = jadwal belum disusun. Tiap kode berwarna. Sel dengan koreksi yang menunggu diberi garis kuning.
- Kolom ringkasan: Hadir, Telat, Alpa, Cuti/Izin/Sakit, Libur.
- Klik sel untuk melihat rincian hari: jam masuk/pulang, telat, istirahat dan denda (dari bagian A), tanda tablet, dan catatan koreksi.
- Formulir "Ubah absen" di rincian, dengan jenis yang sama seperti koreksi lama (lupa absen pulang / lupa masuk & pulang), jam, dan alasan:
  - **HR dan Super Admin:** langsung berlaku. Tetap tercatat sebagai koreksi yang disetujui, atas nama HR.
  - **Kepala cabang:** menjadi koreksi yang menunggu. HR menyetujui atau menolak dari rincian sel.
- Tetap berlaku: koreksi tercatat dengan urutan ke-N per bulan (SOP-HR-008), dan tanggal yang gajinya sudah final tidak bisa diubah.
- Penilaian H/A/L memakai aturan yang sama dengan gaji (`classifyDays` di sebelah `calculatePayroll`, diuji agar jumlah alpa dan off sama).
- Tab Perlu ditinjau dihapus:
  - Absen tablet yang sudah tercatat tetap dihitung.
  - Absen yang ditolak sistem tampil sebagai A dan diperbaiki lewat "Ubah absen".
  - Notifikasi tinjauan dan koreksi diarahkan ke Kehadiran.

## Pendekatan
Endpoint baru `GET /attendance/admin/monthly?outletId&month=YYYY-MM` mengembalikan status per hari yang sudah dihitung di server. Pendekatan yang ditolak: menghitung status di browser seperti Presensi Harian, karena hasilnya bisa berbeda dengan gaji.

## Di luar cakupan
- Mengubah jam absen yang sudah lengkap. Jenis koreksi tetap dua seperti sekarang.
- Aturan "jadwal dianggap masuk sampai ada pengajuan", yang masuk bagian C.
