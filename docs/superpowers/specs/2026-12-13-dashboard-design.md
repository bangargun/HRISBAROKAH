# Dashboard baru (bagian D)

## Tujuan
Satu layar bagi pemilik, HR, dan kepala cabang untuk melihat kesehatan SDM resto: kecukupan karyawan, kehadiran, turnover, disiplin istirahat, training, dan KPI. Semuanya bisa disaring per rentang tanggal dan resto. Tampilan harus terasa dirancang, bukan template AI. Dikerjakan dengan agen anti-slop milik pemilik. Aturan KPI kantor menyusul, jadi di luar cakupan.

## Keputusan pemilik
- Jumlah ideal karyawan diisi **per jabatan di tiap resto**.

## Yang dibangun
### Data baru
- Model `OutletPositionTarget { outletId, positionId, target Int }` dengan unik (outletId, positionId). Skema hanya ditambah.
- Diisi di menu Cabang, bagian "Jumlah ideal per jabatan": daftar jabatan dengan angka target. Diisi oleh HR/Super Admin.

### Endpoint `GET /dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD&outletId=`
- Kepala cabang otomatis hanya melihat cabangnya. HR/Super Admin melihat semua cabang resto atau satu cabang. Maksimal rentang 93 hari.
- Isi respons:
  - `headcount`: per resto per jabatan, `{ actual, ideal }`. Actual = karyawan aktif saat ini.
  - `absence`: jumlah hari alpa (mangkir), cuti/izin/sakit, dan off dalam rentang. Memakai `classifyDays` yang sama dengan Kehadiran. Ada pembanding rentang sebelumnya dengan panjang sama.
  - `turnover`: jumlah karyawan keluar (hari terakhir kerja di rentang, tidak dibatalkan), dibagi rata-rata jumlah karyawan, dalam persen. Ada pembanding rentang sebelumnya.
  - `breaksOver`: jumlah hari istirahat telat kembali dan total denda (`BreakRecapService.dayFines`), plus 5 kru terbanyak.
  - `trainings`: sesi training dari hari ini ke depan (maksimal 8), dengan jumlah peserta.
  - `kpi`: per periode gaji yang bersinggungan dengan rentang, termasuk periode berjalan (dihitung seperti gaji/HP kru). Isinya rata-rata skor per resto, ranking 10 kru teratas dan 5 terbawah. Hanya KPI lengkap yang diberi nomor peringkat.
### Tampilan
- Filter: rentang tanggal (bawaan: awal bulan ini s.d. hari ini; pilihan cepat Bulan ini, Bulan lalu, 30 hari terakhir) dan resto (bawaan: semua).
- Daftar "Menunggu tindakan Anda" tetap ada.
- Panel: Karyawan vs ideal (batang per jabatan, kekurangan merah), Tidak hadir, Turnover, Istirahat lewat batas, Training mendatang, KPI & ranking.
- Rancangan visual dan audit akhir dikerjakan agen anti-slop.

## Pendekatan yang ditolak
- Menghitung semua di browser dari endpoint yang ada: lambat dan angkanya bisa berbeda dengan gaji.
- Menyimpan angka dashboard harian di tabel: data lama tidak berubah otomatis saat ada koreksi.

## Catatan
Sebelum bagian C1 di-deploy, angka alpa hampir nol karena jadwal masih kosong.
