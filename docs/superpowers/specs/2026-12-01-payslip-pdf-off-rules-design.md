# Slip gaji PDF, aturan off, denda SOP, bonus di luar gaji

Keputusan pemilik (1 Desember 2026): kerjakan seluruhnya. Pilihan yang diambil untuk pertanyaan
yang belum dijawab (semua nominal bisa diubah di Aturan Gaji):
- Off melebihi jatah mengikuti SOP-HR-003/006 (dirujuk kontrak kerja): gaji pokok ÷ 30 per hari
  ditambah denda Rp 15.000/hari (staf) atau Rp 25.000/hari (leader).
- Sakit mengikuti SOP-HR-006: rawat inap dibayar penuh 3 hari pertama per pengajuan, hari ke-4 dst
  tidak dibayar; rawat jalan tidak dibayar. Pengajuan sakit lama (tanpa jenis) tetap dibayar penuh.

## Off dihitung dari jadwal kerja
- Off = hari dalam periode (selama bekerja) yang tidak dijadwalkan masuk dan tidak ada absen masuk.
- Hanya dihitung bila karyawan punya jadwal di periode itu; tanpa jadwal sama sekali, semua aturan
  off dilewati dan slip menulis "jadwal belum dibuat".
- Jatah off reguler: 2 hari per periode.

## Aturan otomatis baru
| Aturan | Besaran awal | Masuk |
|---|---|---|
| Tunjangan kehadiran: jatah off tidak diambil | Rp 75.000 × (jatah − hari tidak masuk), hari tidak masuk = off + sakit + izin + cuti + mangkir; hanya karyawan yang bekerja satu periode penuh | pendapatan, ditransfer |
| Denda off di akhir pekan (Sabtu/Minggu) | Rp 200.000/hari | potongan |
| Denda off di libur nasional | Rp 250.000/hari | potongan |
| Off melebihi jatah | gaji pokok ÷ 30 per hari lebih + denda Rp 15.000 (staf) / Rp 25.000 (leader) per hari | potongan |
| Sakit rawat inap hari ke-4 dst, sakit rawat jalan | gaji pokok ÷ 30 per hari | potongan "hari tanpa gaji" |

Leader = peran Kepala Cabang, atau jabatan yang mengandung "Kepala" atau "Leader".

## Denda SOP yang dipilih HR (tombol Ubah)
Daftar dengan jumlah kejadian; nominal dari Aturan Gaji:
- Pengajuan off mendadak (< H-3): Rp 50.000
- Sakit di weekend/libur nasional tanpa surat dokter: Rp 50.000
- Masuk 25–50% jam kerja di weekend/libur nasional: Rp 100.000
- Masuk < 25% jam kerja di weekend/libur nasional: Rp 200.000 (dan SP1 lewat menu Kedisiplinan)
Denda / sanksi lain (mis. denda stok) tetap isian bebas dengan catatan.

## Pendapatan di luar gaji
- Bonus bulanan dan bonus harian (total periode), diisi HR lewat Ubah. Tidak menambah gaji yang
  ditransfer.

## Slip gaji PDF
- Isi: identitas; rincian pendapatan dan potongan; rincian off dan tidak masuk per tanggal (off,
  sakit, izin, cuti, mangkir; tanda weekend/libur nasional); rincian terlambat (tanggal, jam masuk,
  menit); ringkasan A. gaji ditransfer, B. pendapatan di luar gaji, total A + B; catatan HR;
  ringkasan jenis potongan.
- Rincian disimpan saat gaji dihitung, jadi slip final tidak berubah.
- Web admin: Unduh PDF di jendela Lihat, dan Unduh semua slip per cabang.
- Aplikasi kru: Unduh slip PDF untuk slip yang sudah final (tautan bertanda tangan, 10 menit).

## Aturan Gaji
- Bagian baru "Kehadiran & off" dan "Denda SOP" (nominal bisa diubah, Standar dan per cabang).
- Bagian "Jenis potongan": penjelasan semua potongan dan sumber SOP-nya.

## Pengajuan sakit
- Jenis sakit wajib dipilih (Rawat inap / Rawat jalan) di aplikasi kru dan tablet; tampil di
  persetujuan.

## Data (tambahan saja)
- Payroll: attendanceAllowance, offFine, offExcessDays, sopFineDeduction, sopFines (JSON),
  monthlyBonus, dailyBonus, breakdown (JSON).
- PayrollSetting / OutletPayrollSetting: angka aturan baru.
- EmployeeRequest: sickType (RAWAT_INAP / RAWAT_JALAN, boleh kosong).
