# Penggajian: rekap semua cabang, dan aksi Lihat / Ubah / Hapus

## 1. Rekap semua cabang per bulan
- Pilihan cabang di Penggajian → Hitung Gaji mendapat opsi pertama **Semua cabang**, beserta
  pilihan bulan dan tahun yang sudah ada.
- Tampilan **Semua cabang**:
  - Kartu total seluruh resto: jumlah karyawan, total pendapatan, total potongan, cicilan kasbon,
    total gaji bersih.
  - Tabel per cabang: cabang, periode, jumlah karyawan, pendapatan, potongan, kasbon, gaji bersih,
    status (Belum dihitung / Draf / Final / Sudah dibayar).
  - Tekan nama cabang untuk membuka gaji cabang itu (bulan yang sama).
- Hanya membaca; hitung, finalkan dan tandai dibayar tetap dilakukan per cabang.

## 2. Aksi di setiap baris gaji karyawan (tampilan satu cabang)
- **Lihat**: slip gaji lengkap dalam jendela: periode, dasar perhitungan (hari hadir, izin,
  mangkir, menit terlambat, bulan kerja), semua pendapatan dan potongan, KPI, gaji bersih,
  catatan penyesuaian. Ada tombol **Cetak** (cetak browser / simpan PDF).
- **Ubah** (hanya draf): isi penyesuaian manual
  - pendapatan: **Lembur**, **Service charge**, **Bonus lain**
  - potongan: **Denda / sanksi**, **BPJS Kesehatan**, **BPJS Ketenagakerjaan**, **Potongan lain**
  - **Catatan** (wajib bila ada penyesuaian), misalnya "lembur 17 Agustus".
  - Gaji bersih dihitung ulang. Ditolak bila potongan membuat gaji bersih minus.
  - Komponen otomatis (gaji pokok, uang makan, tunjangan, KPI, izin/mangkir, terlambat, kasbon)
    tidak diubah manual; untuk itu perbaiki datanya (absen, pengajuan) lalu **Hitung ulang**.
  - **Hitung ulang** tetap menyimpan penyesuaian manual dan catatannya.
- **Hapus** (hanya draf, dengan konfirmasi): mengeluarkan satu karyawan dari draf periode ini,
  misalnya karyawan yang gajinya dibayar terpisah. Karyawan yang dihapus tetap tidak ikut saat
  **Hitung ulang** dan bisa dikembalikan lewat tombol **Kembalikan** di daftar
  "Dikeluarkan dari periode ini".
- Gaji yang sudah **Final**: hanya **Lihat**; Ubah dan Hapus tidak tersedia.

## Hak akses
- Sama dengan Penggajian sekarang: Super Admin, HR, Finance.

## Data (tambahan saja, tidak ada yang dihapus)
- `Payroll`: `otherEarning`, `otherDeduction` (bawaan 0), `adjustmentNote` (teks). Kolom lembur,
  service charge, denda dan BPJS sudah ada dan mulai dipakai.
- Tabel baru `PayrollExclusion` (karyawan, tahun, bulan, dicatat oleh, waktu) untuk karyawan yang
  dikeluarkan dari periode.

## Pengujian
- API: rekap semua cabang sesuai jumlah per cabang; ubah penyesuaian mengubah gaji bersih dan
  bertahan setelah hitung ulang; potongan berlebih ditolak; hapus dan kembalikan; aksi ditolak
  untuk gaji final dan untuk peran lain.
- Browser: tampilan semua cabang, jendela Lihat, Ubah, Hapus.
