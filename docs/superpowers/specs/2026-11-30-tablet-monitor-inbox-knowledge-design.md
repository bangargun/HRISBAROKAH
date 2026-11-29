# Pantau tablet, jadwal sholat, Knowledge, Al-Qur'an, kotak masuk dan teks berjalan

## 1. Pantau tablet (Presensi & Shift → tab baru "Pantau Tablet")

Untuk Super Admin, HR, Area Manager dan Kepala Cabang (cabangnya sendiri). Pilih cabang, halaman
memperbarui sendiri tiap 15 detik.

- **Status tablet**: nama tablet, Terhubung (lapor dalam 10 menit terakhir) / Terputus sejak …,
  jumlah absen yang belum terkirim menurut tablet.
- **Tampilan tablet**: papan absen yang sama dengan layar tablet cabang (siapa sudah masuk, istirahat,
  pulang, belum datang, terlambat), dalam bingkai seukuran tablet, memakai data server. Hanya tampilan:
  tombol absen dimatikan. Catatan jelas: absen yang masih tertahan di tablet (belum terkirim) belum terlihat.
- **Absen terbaru**: 30 absen terakhir yang diterima server: jam, nama, masuk/istirahat/pulang, cara
  (wajah / PIN), foto, dan tanda bila perlu ditinjau.
- Data baru: tidak ada. Memakai tabel tablet dan absen yang sudah ada; satu rute server baru untuk papan
  (data papan tablet tanpa data wajah dan PIN).

## 2. Jadwal sholat di aplikasi kru (hanya di aplikasi)

- Kartu **Jadwal Sholat** di beranda: lima waktu hari ini untuk lokasi cabang kru, waktu berikutnya
  disorot dengan hitung mundur.
- Dihitung di server dari koordinat cabang dengan metode Kemenag (Subuh 20°, Isya 18°, ihtiyat 2 menit),
  bukan tabel tetap per kota.
- **Alarm saat aplikasi terbuka**: 10 menit sebelum Dzuhur, Ashar dan Maghrib, dan saat masuk waktu:
  bunyi + spanduk di layar. Bisa dimatikan di layar Jadwal Sholat (tersimpan di HP).
- Alarm tidak berbunyi bila aplikasi tertutup (keterbatasan PWA).
- Kode jadwal sholat lama di web admin (jam tetap per kota) dihapus.

## 3. Knowledge dan Al-Qur'an

**Knowledge** (diisi dari web admin, menu SOP → tab baru "Knowledge"):
- Artikel: judul, kategori, isi teks (paragraf, daftar, tebal), gambar sampul opsional, tampil/sembunyi.
- Aplikasi kru: kartu **Knowledge** → daftar per kategori, pencarian, baca artikel.
- Tabel baru `KnowledgeArticle`.

**Al-Qur'an** (teks + terjemahan, tanpa audio):
- Kartu **Al-Qur'an**: daftar 114 surah (nama, arti, jumlah ayat), baca surah: teks Arab, latin,
  terjemahan Indonesia (Kemenag). Ayat terakhir yang dibaca diingat di HP.
- Data diambil server sekali dari equran.id lalu disimpan di server kita (tabel `QuranSurah`), jadi aplikasi
  tidak bergantung pada situs luar setelah itu.

## 4. Kotak masuk

- Ikon kotak masuk di beranda aplikasi kru dengan angka belum dibaca.
- Isinya:
  - **Pengumuman HR** dari web admin (menu baru "Pengumuman"): judul, isi, untuk semua kru / cabang tertentu,
    tanggal mulai-selesai.
  - **Pemberitahuan sistem** yang sekarang dikirim lewat Telegram, juga masuk ke kotak masuk kru penerimanya:
    kasbon/cuti disetujui atau ditolak, rekening disetujui/ditolak, dicairkan. Tetap terkirim walau kru
    belum menghubungkan Telegram.
- Dibuka = tandai dibaca. Web admin menampilkan berapa kru yang sudah membaca tiap pengumuman.
- Tabel baru `InboxMessage` (pengumuman dan pesan pribadi) dan `InboxRead`.

## 5. Teks berjalan

- Pengumuman bisa dicentang **"Tampilkan di teks berjalan"**. Selama masa tayangnya, judulnya berjalan di
  bagian atas beranda aplikasi kru; ketuk = buka pengumuman.
- Juga tampil di papan tablet absen cabang (yang dilihat semua kru saat absen).

## Pengujian

- Uji API: status tablet dan papan pratinjau hanya cabang sendiri untuk Kepala Cabang, tanpa data wajah/PIN;
  jadwal sholat cocok dengan jadwal Kemenag untuk satu kota (selisih ≤ 2 menit); Knowledge hanya yang
  tampil untuk kru; pengumuman hanya untuk sasaran yang benar dan masa tayang; pemberitahuan sistem masuk
  kotak masuk; hitung belum dibaca.
- Uji di browser: Pantau Tablet, kartu-kartu baru dan teks berjalan di aplikasi kru, layar web admin.
