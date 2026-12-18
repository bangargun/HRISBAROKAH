# Draf rancangan: Modul KPI 2027 di HRIS

Status: **draf, menunggu persetujuan pemilik**. Belum ada kode.
Sumber: `KPI_Detail_Bisnis_Kuliner_2027_Draf_Manajemen.pdf` dan `Template_Implementasi_KPI_Bulanan_Bisnis_Kuliner_2027.xlsx`.
Tampilan: `docs/mockups/kpi/*.png` (bisa dibuka ulang dari `kpi-mockup.html`). Angka di gambar hanya contoh.

## Keputusan pemilik (18 Desember 2026)

1. Skala nilai **0–100**. Huruf: A ≥90, B ≥80, C ≥70, D di bawahnya, sama dengan KPI kru sekarang.
2. **Bobot dan target bisa diubah di aplikasi**, tidak dikunci di kode.
3. Urutan mengikuti dokumen. Tahap 1: KPI Perusahaan, Departemen, dan Kepala Outlet. Tahap 2: KPI semua kru per jabatan.

## Kenapa masuk HRIS, bukan aplikasi sendiri

Data karyawan, cabang, atasan, login, presensi, sidak SPV, pelatihan, survei 360°, coaching, karyawan keluar, dan penggajian sudah ada di HRIS. Aplikasi terpisah berarti semua itu dibuat dua kali.

Angka omzet, laba, food cost, dan selisih stok/kas ada di MRIS. Di tahap 1 angka ini diisi manual oleh PIC. Di tahap 2 angkanya diambil otomatis dari MRIS.

## Yang berubah di layar

Menu **Penilaian Kinerja** mendapat 4 tab baru. Tab "KPI Kru" dan "Sidak SPV" tetap ada.

| Tab | Isi | Gambar |
|---|---|---|
| Ringkasan KPI | Nilai perusahaan, rata-rata Kepala Outlet, progres penilaian, grafik Jan–Des, nilai departemen, peringkat outlet, indikator paling merah dengan tombol "Buat coaching" | `ringkasan.png` |
| Scorecard Outlet | Isian bulanan per cabang (Target/Capaian), sumber tiap indikator, nilai dan tertimbang, alur Diisi PIC → Dikunci atasan → Validasi HR → Final | `outlet.png` |
| Perusahaan & Departemen | Scorecard C01–C12 dan scorecard HR, Finance, Operasional, Purchasing, Marketing, dengan format sama seperti Excel | `perusahaan.png` |
| Indikator & Bobot | Daftar indikator per scorecard; nama, arah, sumber data, dan bobot bisa diubah; total bobot harus 100%; tambah indikator | `bobot.png` |

**Dasbor** mendapat kartu "KPI bulan ini" dan "Tugas KPI saya" di bawah kartu yang sudah ada (`dasbor.png`).

## Aturan hitung

- Nilai per indikator dalam 0–100:
  - makin tinggi makin baik: capaian ÷ target × 100;
  - makin rendah makin baik: target ÷ capaian × 100;
  - maksimal 100.
- Indikator selisih (target Rp 0) memakai batas toleransi yang diatur per indikator: 0 = 100, sama dengan atau di atas toleransi = 0, di antaranya turun lurus.
- Nilai akhir = Σ(nilai × bobot) ÷ Σ bobot indikator yang sudah terisi. Indikator yang belum diisi tidak dihitung sampai diisi, sama seperti KPI kru sekarang.
- Perubahan bobot hanya berlaku untuk bulan yang belum Final. Bulan yang sudah Final menyimpan salinan bobotnya sendiri.

## Sumber data otomatis dari HRIS (tahap 1)

| Indikator | Sumber |
|---|---|
| Disiplin karyawan / kehadiran | Presensi (hadir tepat waktu ÷ jadwal; cuti dan izin disetujui tidak dihitung) |
| Kepatuhan SOP | Rata-rata skor Sidak SPV yang selesai bulan itu |
| Kebersihan outlet | Manual (skor audit kebersihan), karena Sidak belum memisahkan skor kebersihan |
| Pengembangan karyawan / pelatihan | Training dan kuis |
| Labor cost | Total biaya gaji dari penggajian ÷ omzet (omzet diisi manual) |
| Turnover | Karyawan keluar ÷ rata-rata jumlah karyawan |
| Pelaksanaan review KPI | Scorecard yang Final ÷ yang wajib |
| Jumlah outlet | Cabang aktif |
| Ketepatan laporan | Laporan harian outlet |

Indikator lain diisi manual oleh PIC.

## Hak akses

| Peran | Akses |
|---|---|
| Owner, Super Admin, HR | Lihat semua, ubah bobot, validasi |
| Area Manager | Lihat cabangnya, isi, dan kunci sebagai atasan |
| Kepala Outlet | Lihat scorecard sendiri, tidak bisa mengubah nilai |

## Tidak termasuk tahap 1

- Sambungan otomatis ke MRIS.
- KPI per kru per jabatan. KPI kru sekarang tetap berjalan dan tetap tersambung ke insentif gaji.
- Hitung baseline pertumbuhan omzet; untuk sementara diisi sebagai angka manual.

Termasuk: tombol "Unduh Excel" di Scorecard Outlet dan Perusahaan & Departemen, dengan kolom yang sama seperti template Excel.


## Catatan pembangunan

- Bobot Kepala Outlet di dokumen KPI 2027 hanya berjumlah 95%. Sisa 5% ditambahkan ke Pencapaian omzet (15% → 20%). Bobot bisa diubah di tab Indikator & Bobot.
