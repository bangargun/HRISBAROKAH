# Jadwal dianggap masuk semua + kalender (bagian C1)

## Tujuan
Setiap kru resto dianggap masuk setiap hari dalam periode gaji cabangnya, kecuali ada pengajuan yang disetujui. Tidak masuk tanpa pengajuan dihitung pelanggaran (alpa). Jadwal Kerja ditampilkan sebagai kalender bulanan dengan warna per status.

Sebelumnya jadwal kosong, jadi tidak ada yang tercatat telat atau alpa. Aturan ini menyalakan denda telat dan potongan alpa.

## Keputusan pemilik
- Berlaku untuk cabang resto saja. Cabang kantor tidak ikut.
- Off hanya lewat pengajuan yang disetujui. Kepala cabang tidak bisa memberi off langsung dari jadwal (`PUT /schedules` dengan `working:false` ditolak untuk kru resto). Penugasan ke cabang lain tetap bisa.
- Mulai berlaku besok, tidak mundur. Hari ini dan hari yang sudah lewat tidak diubah, agar kru yang sudah libur hari ini tidak mendadak alpa.

## Yang dibangun
- `ScheduleFillService`:
  - Mengisi baris `ShiftSchedule` untuk kru aktif cabang resto, dari besok sampai akhir periode gaji cabang (`payrollCutoffDay`).
  - Melewati tanggal sebelum tanggal masuk kerja, setelah hari terakhir kerja (keluar yang tidak dibatalkan), dan tanggal yang punya pengajuan disetujui (cuti, izin, sakit, off).
  - Berjalan saat server mulai lalu tiap jam (`createMany skipDuplicates`, aman diulang).
  - `POST /schedules/fill` (HR/Super Admin) menjalankannya sekarang untuk satu cabang.
- Persetujuan pengajuan tetap menghapus jadwal hari itu (sudah ada). Gaji, telat, giliran istirahat, dan tablet otomatis mengikuti, karena semuanya membaca `ShiftSchedule`.
- Kalender Jadwal Kerja:
  - Bulan per cabang, 7 kolom Senin–Minggu.
  - Tiap tanggal berisi jumlah per status: masuk/dijadwalkan (hijau), hadir dan telat, alpa (merah), off disetujui (abu), cuti (biru), izin (ungu), sakit (toska), ditugaskan ke cabang lain (indigo).
  - Klik tanggal untuk melihat nama per status dan menugaskan kru ke cabang lain.
  - Datanya dari `GET /attendance/admin/monthly` (bagian B), ditambah cabang penugasan.

## Pendekatan yang ditolak
"Tanpa baris = masuk" di semua pembaca jadwal: perlu mengubah sekitar 9 tempat (gaji, telat, tablet, giliran istirahat, laporan), lebih rawan.
