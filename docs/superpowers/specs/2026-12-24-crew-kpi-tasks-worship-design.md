# Rancangan: KPI kru baru (tugas berfoto, kuis, Al-Qur'an, shalat, pelatihan) dan tugas Kepala Cabang

Status: **disetujui pemilik 24 Desember 2026** dan sudah dibangun. Ibadah ikut skor yang menentukan insentif (setelah masa percobaan), dan bebas kasbon dihapus. Gambar: `docs/mockups/tugas-ibadah/` (angka contoh).

## Bobot kru (skala 0-100, bobot bisa diubah di aplikasi)
| Indikator | Bobot | Cara hitung |
|---|---|---|
| Tugas berfoto | 30 | Rata-rata nilai 1-5 × 20. Tidak dilaporkan sampai batas = 0 |
| Survei 360° | 20 | Rekan 75%, kepala cabang 25%. Minimal 3 rekan penilai; mulai 5 penilai, nilai tertinggi dan terendah dibuang |
| Disiplin masuk | 15 | Rumus sekarang |
| Disiplin istirahat | 10 | Rumus sekarang |
| Kuis mingguan | 10 | Rata-rata skor semua kuis untuk divisinya. Tidak ikut = 0. Di bawah 60 = tidak lolos, skornya tetap dihitung |
| Al-Qur'an | 5 | Juz selesai ÷ target (awal 30 juz per periode gaji) |
| Shalat | 5 | Waktu shalat tercatat ÷ waktu shalat yang jatuh di jam kerjanya |
| Pelatihan | 5 | Hadir ÷ undangan |

Bebas kasbon (sekarang 10) dihapus dari nilai: mengukur keuangan, bukan kinerja.
Indikator tanpa data tidak dihitung dan bobotnya dibagi ulang. Nilai huruf butuh data minimal 70% bobot (sama dengan Kepala Cabang).

## Tugas
- Menu sendiri "Tugas" di web dan aplikasi HP. Kepala cabang memberi tugas ke kru outletnya; SPV memberi dan menilai tugas kepala cabang.
- Daftar pilihan jenis tugas dikelola HR/SPV: nama, divisi, petunjuk foto, contoh foto, arti nilai 1, 3, 5. Kepala cabang memilih, dan boleh menulis tugas sendiri asalkan mengisi petunjuk foto.
- Awal: kebersihan toilet, lantai dapur, chiller, area makan, etalase, area cuci, tempat sampah, area parkir, isi ulang saus dan tisu.
- Sekali atau berulang, satu orang atau bergantian, dengan batas waktu. Yang off, cuti, sakit, atau tidak masuk dilewati.
- Foto hanya dari kamera aplikasi; jam dari server, lokasi dicek terhadap titik outlet. Lokasi jauh atau tidak terbaca ditandai, bukan ditolak.
- Penilai bisa minta foto ulang satu kali. Tugas yang belum dinilai tidak merugikan kru: tidak ikut dihitung, dan setelah 2 hari muncul di Dasbor SPV.
- Tabel beban tugas supaya pembagian adil. Kurang dari 8 tugas dalam satu periode: indikator tidak dihitung.
- Foto dihapus setelah 3 bulan; nilainya tetap ada.

## Kepala Cabang
Indikator baru "Tugas dari SPV" 20%, menggantikan empat indikator @5%: Kebersihan outlet, Produktivitas tim, Penyelesaian keluhan (ketiganya diisi manual), dan Ketepatan laporan harian (menjadi salah satu tugasnya). Bobot keuangan tetap 45.
Tugas tetap dan fotonya:
1. **Outlet buka tepat waktu**: dari seberang pintu masuk, paling lambat tepat jam buka; pintu terbuka penuh, papan nama terbaca, lampu dan tanda BUKA menyala, meja depan rapi, minimal satu kru siap di kasir.
2. **Briefing dan kerapian kru**: semua kru shift berbaris, seragam terlihat sampai sepatu.
3. **Laporan harian lengkap**: memakai foto Laporan Harian yang sudah ada, tidak memotret dua kali.
4. **Tutup outlet**: kompor dan gas mati, dapur bersih, pintu terkunci.
5. **Perbaikan temuan sidak**: sebelum dan sesudah.
Saat kepala cabang off, tugas hariannya tidak dihitung untuknya.

## Al-Qur'an
Aplikasi tidak bisa membuktikan orang membaca; yang bisa dibuat adalah curang lebih repot daripada membaca.
- Mode baca per halaman mushaf (604 halaman, 30 juz). Perlu tambahan data batas halaman dan juz; kemajuan disimpan di server, bukan hanya di HP seperti sekarang.
- Tombol "Selesai halaman ini" aktif setelah digulir sampai akhir, terbuka minimal 45 detik dengan layar aktif, dan berurutan.
- Setiap selesai 1 juz: rekam satu ayat acak, sekitar 30 detik. Kepala cabang mendengarkan sebagian; bila tidak sesuai, juz itu dibatalkan. Rekaman dihapus setelah 1 bulan.
- Satu khatam sebulan berarti sekitar 20 halaman atau 20-30 menit sehari. Kru yang belum lancar diberi target sendiri (misalnya 5 juz) oleh kepala cabang.
- Ditolak: pengenalan suara otomatis untuk seluruh bacaan. Mahal dan sering salah menilai pembaca yang benar.

## Shalat
- Hanya waktu shalat yang jatuh di jam kerjanya. Shalat di rumah tidak dinilai.
- Tekan "Shalat" di tablet outlet (wajah atau PIN seperti absen) di dalam waktunya, lalu "Kembali". Batas awal 15 menit, Jumat 60 menit. Tidak memotong jatah istirahat.
- Ini membuktikan kru izin shalat tepat waktu dan kembali, bukan shalatnya. Pengenalan lewat foto orang shalat ditolak: mengganggu ibadah dan privasi.
- "Berhalangan": hari itu tidak dihitung dan target juz ikut turun, awal maksimal 10 hari per periode. Kepala cabang hanya melihat target yang sudah disesuaikan, bukan alasannya.

## Yang bukan Muslim
Al-Qur'an dan shalat tidak dihitung; bobotnya dibagi ke indikator lain. Data agama sudah ada di Data Karyawan; yang kosong diminta dilengkapi dulu.

## Kuis per divisi
Kuis ditujukan ke divisi, misalnya Dapur atau Pelayanan (sekarang per jabatan). Batas lulus awal 60 (sekarang 80), bisa diubah per kuis. Kru yang cuti sepanjang masa kuis tidak dihitung.

## Mulai berlaku
Satu periode gaji percobaan: nilai baru tampil, insentif masih memakai rumus lama. Setelah itu rumus baru dipakai untuk insentif. Periode lama tidak dihitung ulang.

## Urutan bangun
1. Tugas berfoto kru dan Kepala Cabang.
2. Bobot baru, kuis per divisi, survei, pelatihan.
3. Al-Qur'an dan shalat.
Rumus baru dipakai untuk insentif setelah ketiganya selesai dan satu periode percobaan lewat.

## Pendekatan
- **Dipilih:** tugas sebagai bagian sendiri dengan pemberi, penerima, foto, dan penilai.
- Ditolak: menambah nilai ke Laporan Harian. Laporan itu milik outlet, bukan per orang, jadi tidak bisa menjadi nilai kru.

## Keputusan pemilik (sudah dijawab, lihat Status)
1. Bobot ibadah masuk nilai yang menentukan insentif gaji, atau hanya tampil sebagai penghargaan terpisah. Risikonya: orang mencatat ibadah demi uang, dan perbedaan perlakuan karena agama bisa dipersoalkan.
2. Bebas kasbon dihapus dari nilai.
