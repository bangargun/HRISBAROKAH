# Formulir data karyawan lewat link

## Tujuan

HR membagikan satu link (mis. di grup WhatsApp). Kru, baik yang baru maupun yang sudah terdaftar,
mengisi data pribadi, kontak darurat, data pekerjaan, rekening gaji dan foto wajah dari HP tanpa login.
Isian masuk ke antrean **Formulir Masuk**; HR memeriksa lalu **Terima** (menjadi data karyawan) atau
**Tolak**. Tidak ada isian yang langsung mengubah data karyawan.

## Link

- Alamat: `https://DOMAIN/daftar?k=<kode>`. Kode acak 24 karakter disimpan di database.
- Data Karyawan → tab **Formulir Masuk** → tombol **Salin link** dan **Ganti link** (link lama langsung
  mati, untuk link yang tersebar ke orang yang tidak semestinya). Hanya Super Admin dan HR.
- Tanpa kode yang berlaku, halaman menampilkan "Link tidak berlaku, minta link terbaru ke HR".

## Isian formulir (halaman publik, ramah HP)

| Bagian | Isian | Wajib |
|---|---|---|
| Data pribadi | Nama lengkap, NIK (16 digit), tempat lahir, tanggal lahir, jenis kelamin, agama, status pernikahan, jumlah tanggungan, no HP, email | semua kecuali email |
| Alamat | Alamat sesuai KTP, alamat domisili (centang "sama dengan KTP") | ya |
| Kontak darurat | Nama, hubungan, no HP | ya |
| Data pekerjaan | Cabang (pilihan), jabatan (pilihan), tanggal mulai kerja | ya |
| Rekening gaji | Nama bank, nomor rekening, nama pemilik | ya |
| Foto wajah | Selfie dari kamera depan (tidak bisa pilih dari galeri) | ya |
| Persetujuan | Centang persetujuan pemakaian data pribadi (UU PDP) | ya |

Setelah terkirim: "Terima kasih, data dikirim ke HR untuk diperiksa." Halaman tidak pernah menampilkan
data yang sudah ada di sistem (orang yang tahu NIK orang lain tidak bisa melihat datanya).

## Data baru di database (tambahan saja, aman untuk deploy)

- Kolom baru di `EmployeeProfile` (semua boleh kosong): `birthPlace`, `religion`, `maritalStatus`,
  `dependents`, `domicileAddress`, `emergencyName`, `emergencyRelation`, `emergencyPhone`, `photoPath`.
  `address` yang sudah ada dipakai sebagai alamat KTP.
- Tabel `EmployeeRegistration`: semua isian formulir, `selfiePath` (penyimpanan privat), `nik`,
  `status` (PENDING / ACCEPTED / REJECTED), `employeeId` (karyawan yang dibuat/diperbarui), catatan
  penolakan, siapa & kapan memutuskan, IP pengirim, waktu kirim.
- Tabel kecil `AppState` (sudah ada) menyimpan kode link.

## Pemeriksaan HR (Data Karyawan → Formulir Masuk, angka di tab)

- Daftar isian menunggu: nama, NIK, cabang, jabatan, waktu kirim, label **Baru** atau **Sudah terdaftar**.
- Detail: foto selfie besar, semua isian. Untuk NIK yang sudah terdaftar, kolom yang berbeda dari data
  sekarang ditandai (lama → baru), termasuk peringatan bila rekening berubah.
- HR bisa membetulkan cabang, jabatan, status kerja dan tanggal masuk sebelum menerima.
- **Terima**:
  - NIK baru → karyawan + akun login dibuat (username = NIK, password acak ditampilkan sekali,
    sama seperti impor Excel). Peran selalu Kru.
  - NIK terdaftar → data karyawan diperbarui dengan isian formulir; cabang/jabatan/status tidak
    berubah kecuali HR mengubahnya di layar ini.
  - Selfie menjadi foto profil karyawan.
- **Tolak** dengan alasan.
- Isian yang sama dari NIK yang sama (dikirim ulang) menggantikan isian yang masih menunggu.
- HR menerima notifikasi Telegram setiap ada isian baru (bot yang sudah ada).

## Pengaman halaman publik

- Kode link wajib dan dicek di server; kode diganti = semua link lama mati.
- Batas 20 kiriman per IP per jam (banyak kru berbagi wifi cabang / IP operator seluler), maksimal
  1 isian menunggu per NIK, dan antrean menunggu maksimal 500.
- Foto dicek format/ukurannya (maks 2 MB) dan disimpan di folder privat, hanya bisa dilihat HR.
- Bila kamera tidak bisa dibuka langsung dari halaman (izin ditolak, browser bawaan aplikasi), tombol
  kamera bawaan HP dipakai (`capture="user"`).
- Validasi sama dengan form karyawan (NIK, no HP, rekening angka, tanggal).

## Ikut diperbarui

- Form ubah karyawan (web) menampilkan isian baru dan foto profil.
- Data Diri di aplikasi kru menampilkan & bisa mengubah data pribadi baru dan kontak darurat.
- Impor/unduh Excel karyawan mendapat kolom baru yang sama.

## Foto wajah dan absen tablet

Selfie dari link **tidak** langsung dipakai untuk absen wajah di tablet. Foto dari link tidak bisa
memastikan yang berfoto benar orang itu (orang lain bisa mengisi formulir untuknya), dan absen wajah
perlu beberapa foto plus persetujuan tertulis. Pendaftaran wajah untuk absen tetap lewat Kepala Cabang /
HR (alur yang sudah ada); selfie formulir dipakai HR untuk mencocokkan wajah saat pendaftaran itu.

## Pengujian

- Uji API: kode link salah/diganti, isian tidak lengkap/salah format, batas per IP, NIK baru →
  terima → karyawan & akun dibuat, NIK lama → selisih ditampilkan → terima → data terbarui, tolak,
  kirim ulang menggantikan yang menunggu, halaman publik tidak membocorkan data.
- Uji di browser: isi formulir di ukuran HP (dengan kamera palsu), lalu terima di web admin.
