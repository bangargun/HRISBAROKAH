# Jam istirahat per cabang dan pembagian istirahat otomatis

## Sekarang
- Cabang hanya menyimpan **jatah istirahat** (`breakLimitMins`, mis. 60 menit).
- Kru bebas mulai istirahat kapan saja di tablet; lewat jatah ditandai "lewat batas".
- Belum ada aturan kapan boleh istirahat, dan belum ada pembagian giliran, sehingga bisa
  banyak kru istirahat bersamaan saat restoran ramai.

## 1. Pengaturan istirahat di cabang
Di **Cabang → ubah cabang**, bagian baru **Istirahat**:

| Isian | Contoh | Keterangan |
|---|---|---|
| Durasi istirahat | 60 menit | jatah tiap kru (isian yang sudah ada) |
| Istirahat boleh mulai | 14:00 | awal jendela istirahat |
| Istirahat harus selesai | 17:00 | akhir jendela istirahat |
| Bagi giliran otomatis | aktif / mati | bila mati, kru bebas istirahat seperti sekarang |

- Satu jendela per cabang, berlaku untuk hari kerja, akhir pekan dan libur nasional.
- Pengaturan disimpan lewat form cabang (Super Admin, HR, Area Manager). Giliran tersimpan dilihat,
  dibagi ulang dan dipindah lewat tombol **Istirahat** di daftar cabang (juga Kepala Cabang).
- Validasi: jendela harus di dalam jam kerja hari itu dan minimal sepanjang satu durasi.
- Data baru di tabel `Outlet` (kolom tambahan, boleh kosong): `breakWindowStart`, `breakWindowEnd`,
  `breakRosterEnabled`. Cabang lama tetap seperti sekarang sampai diisi.

## 2. Pembagian giliran otomatis
Untuk setiap cabang dengan giliran aktif, sistem membagi kru yang **dijadwalkan masuk hari itu**
ke beberapa giliran:

- Jumlah giliran = panjang jendela ÷ durasi. Contoh 14:00–17:00, 60 menit → 3 giliran:
  14:00–15:00, 15:00–16:00, 16:00–17:00.
- Kru dibagi **rata** ke semua giliran (selisih paling banyak 1 orang per giliran).
- **Jabatan disebar**: kru dengan jabatan sama (mis. dua juru masak) ditaruh di giliran berbeda
  sejauh memungkinkan, supaya setiap pos tetap ada yang jaga.
- **Bergiliran adil**: urutan diputar tiap hari, jadi kru yang kemarin dapat giliran pertama
  hari ini dapat giliran berikutnya.
- Dibuat otomatis setiap pagi pukul **07:00 WIB** dan disimpan (tabel baru `BreakRoster`: cabang,
  tanggal, kru, jam mulai, jam selesai). Kru yang dijadwalkan setelah itu ditambahkan ke giliran
  yang paling sedikit orangnya. Kepala Cabang dan HR bisa menekan **Bagi ulang** atau
  **memindahkan satu kru** ke giliran lain.

## 3. Melihat di Telegram
- **Kepala Cabang** menerima pesan pagi per cabang (Super Admin, HR, Area Manager dan Keuangan tidak
  dikirimi satu pesan per cabang setiap pagi; mereka mengetik /istirahat untuk melihat semua cabang):

  ```
  ☕ Giliran istirahat · Cabang Sudirman · Sen, 1 Des
  14:00–15:00  Andi (Kasir), Budi (Juru Masak)
  15:00–16:00  Citra (Pelayan), Dedi (Juru Masak)
  16:00–17:00  Eka (Kasir), Fajar (Pelayan)
  ```
- **Kru** menerima giliran mereka sendiri: "Istirahat hari ini: 15:00–16:00 (60 menit)". Pesan ini
  juga masuk ke kotak masuk aplikasi kru, walau Telegram belum dihubungkan.
- Perintah bot **/istirahat** menampilkan giliran hari ini kapan saja: semua cabang untuk Super Admin,
  HR, Area Manager dan Keuangan; daftar lengkap cabangnya untuk Kepala Cabang; giliran sendiri untuk kru.
- Bila giliran diubah (bagi ulang / pindah kru), kru yang terdampak menerima pesan perubahan.

## 4. Simulasi
Di bagian Istirahat pada form cabang:
- Tombol **Simulasi** memperlihatkan pembagian untuk tanggal yang dipilih (dari jadwal kru yang
  sudah ada) **tanpa menyimpan apa pun**. Perubahan jendela/durasi langsung terlihat hasilnya.
- Tombol **Kirim contoh ke Telegram saya** mengirim pesan seperti di atas ke akun Telegram
  yang sedang login, diberi tanda "SIMULASI", tidak dikirim ke kru.
- Bila jadwal hari itu belum disusun, simulasi memberi tahu "jadwal belum dibuat" dan tidak
  memakai data karangan.

## 5. Aplikasi kru dan tablet
- Kartu **Hari ini** di beranda menambah baris "Giliran istirahat 15:00–16:00".
- Kartu juga memberi tanda: "mulai N menit lagi", "giliran Anda sekarang", atau "giliran sudah lewat".
- Tablet tetap mengizinkan istirahat kapan saja (tidak memblokir pelayanan). Istirahat yang
  dimulai di luar giliran (lebih dari 10 menit sebelum mulai, atau setelah giliran selesai) ditandai
  **di luar giliran** dan terlihat di Pantau Tablet, kartu Hari ini dan riwayat kehadiran kru.

## Pengujian
- Uji pembagian: rata, jabatan tersebar, berputar antar hari, kru tambahan masuk ke giliran
  tersepi, jendela tidak muat untuk satu durasi ditolak.
- Uji API: pengaturan istirahat mengikuti hak ubah cabang (Super Admin, HR, Area Manager); Kepala
  Cabang bisa melihat, bagi ulang dan pindah kru di cabangnya,
  simulasi tidak menyimpan, tanda "di luar giliran".
- Uji Telegram dengan server Telegram palsu yang sudah ada: pesan pagi, pesan kru, /istirahat,
  pesan simulasi hanya ke pengirim.
- Uji di browser: form cabang + simulasi, kartu Hari ini.
