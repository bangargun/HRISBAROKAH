# Bot Telegram: laporan kehadiran dan jadwal istirahat per cabang

## Siapa yang memakai
- **Super Admin, HR, Supervisor, Asisten SPV Produksi/Pelayanan**: memilih cabang dari semua cabang.
- **Kepala Cabang**: langsung ke cabangnya sendiri (tanpa pilihan cabang).
- **Kru**: tidak mendapat menu ini; /istirahat tetap menampilkan sesinya sendiri.
- Hanya akun yang sudah menghubungkan Telegram (Akun → Telegram / Data Diri → Hubungkan Telegram).

## Alur di bot (tombol, tanpa mengetik)
Ketik **/menu** (atau tekan tombol Menu):

1. **Pilih cabang**: satu tombol per cabang aktif. Kepala Cabang melewati langkah ini.
2. **Menu cabang** "AYAM PECAK 2001 SEAFOOD KISARAN":
   - Kehadiran hari ini
   - Kehadiran bulan ini
   - Jadwal istirahat
   - Rekap istirahat
   - Ganti cabang
3. Setiap layar punya tombol **Kembali** dan **Muat ulang**; pesan yang sama diperbarui, tidak menumpuk.

## Kehadiran hari ini
```
📋 Kehadiran · AYAM PECAK 2001 SEAFOOD KISARAN · Sen, 30 Nov
Dijadwalkan 12
✅ Hadir 9 (tepat waktu 7, terlambat 2)
🤒 Sakit 1 · 📝 Izin 0 · 🏖 Cuti 1
⏳ Belum absen 1: Dedi Pratama (jam masuk 09:00, lewat 47 menit)
Sakit: Rina Kusuma
Terlambat: Budi (12 mnt), Eka (5 mnt)
```
- Hadir dari absen tablet hari ini; sakit, izin dan cuti dari pengajuan yang sudah disetujui.
- "Belum absen" = dijadwalkan, tidak sakit/izin/cuti, belum absen masuk.

## Kehadiran bulan ini (tanggal 1 sampai hari ini)
```
📊 Kehadiran November · AYAM PECAK 2001 SEAFOOD KISARAN
Hari kerja kru (jadwal) 312
✅ Hadir 290 · ⏰ Terlambat 21 kali (186 menit)
🤒 Sakit 6 · 📝 Izin 4 · 🏖 Cuti 8 · ❌ Tidak hadir 4
Per kru (H · T · S · I · C · A):
Rina Kusuma  24 · 1 · 2 · 0 · 0 · 0
...
```

## Jadwal istirahat
- Sesi istirahat mengikuti pengaturan cabang (jendela istirahat dan durasi). Durasi:
  **Ayam Bakar Surabaya 2 jam**, **cabang lain 3 jam** (Pecel Lele diubah dari 60 menit
  menjadi 3 jam saat rilis). Contoh jendela 12:00–18:00 dengan sesi 3 jam = 2 sesi.
- Layar **Jadwal istirahat** (pilih **Hari ini** atau **Besok**) menampilkan setiap sesi dan
  isinya. Pembagian awal tetap otomatis (rata, jabatan disebar, bergeser tiap hari).
- Tekan sebuah sesi → muncul daftar kru yang dijadwalkan sebagai tombol; kru yang sudah di sesi
  itu bertanda ✅. Tekan nama kru → kru pindah ke sesi itu. Tombol **Bagi ulang otomatis**.
- Kru yang dipindah mendapat pesan (kotak masuk + Telegram), sama seperti di web.
- Cabang yang belum mengatur jendela istirahat atau belum punya jadwal kru mendapat keterangan,
  bukan daftar kosong.

## Rekap istirahat
- **Hari ini**: setiap kru dengan sesinya, jam mulai dan selesai istirahat sebenarnya, lamanya,
  tanda lewat batas, dan yang belum istirahat.
- **Bulan ini**: per kru jumlah istirahat, berapa kali lewat batas dan total menit lewat batas.

## Tablet absen
- Data tablet (diperbarui tiap 5 menit dan setiap kali tersambung) memuat jadwal istirahat hari ini.
- Papan tablet menampilkan **Jadwal istirahat hari ini** per sesi.
- Saat kru menekan **Istirahat**:
  - di dalam sesinya (boleh mulai 10 menit lebih awal): diterima, tablet menyebut sesinya;
  - di luar sesinya: **ditolak** dengan pesan "Sesi istirahat Anda 15:00–18:00", tidak ada absen
    istirahat yang tercatat. Kepala Cabang yang ingin mengizinkan memindahkan kru itu lewat bot
    atau web; tablet mengikuti setelah tersambung.
  - Kru tanpa sesi (cabang tidak membagi giliran, atau kru tidak dijadwalkan) tetap bebas.
- Server tetap menerima istirahat dari tablet yang sempat offline (kejadian nyata) dan menandainya
  **di luar giliran**, supaya data tidak hilang.

## Teknis singkat
- Webhook Telegram ditambah penanganan tombol (callback); pesan diperbarui dengan editMessageText.
- Hak akses di bot memakai aturan yang sama dengan web (Kepala Cabang hanya cabangnya).
- Bootstrap tablet menambah `breakRoster` (sesi + kru); pemeriksaan di tablet memakai jam tablet
  yang sudah dikoreksi.
- Data baru: tidak ada tabel baru. Satu perubahan data: durasi istirahat Pecel Lele 60 → 180 menit.

## Pengujian
- Uji API dengan Telegram palsu: pilih cabang sesuai peran, Kepala Cabang tidak bisa membuka cabang
  lain lewat tombol palsu, angka kehadiran hari ini/bulan ini dari data uji, pindah kru lewat tombol,
  rekap istirahat.
- Uji tablet: istirahat di luar sesi ditolak di tablet, di dalam sesi diterima, kru tanpa sesi bebas.
- Uji di browser: papan tablet menampilkan jadwal istirahat.
