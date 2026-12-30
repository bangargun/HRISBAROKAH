# Aturan Perhitungan Gaji (Tahap 1)

Dokumen ini menjelaskan cara sistem menghitung gaji. Angka-angka di bawah adalah nilai awal dan bisa diubah HR di menu **Penggajian → Aturan Gaji** tanpa mengubah kode.

Keputusan pemilik (15 November 2026):

- Gaji pokok mengikuti rumus masa kerja SOP-HR-007.
- Tahap pertama hanya komponen inti. Denda pelanggaran libur, insentif libur tidak diambil, BPJS dan PPh 21 belum dihitung.
- Periode gaji mengikuti tanggal tutup buku masing-masing cabang.
- Menit terlambat memotong gaji per menit dengan tarif yang diisi HR.
- Hari izin dan hari mangkir memotong gaji pokok.
- Karyawan yang mulai bekerja di tengah periode mendapat gaji pokok prorata (yang masuk mulai 25 Desember 2026: lihat Gaji pertama dan kedua).

Keputusan pemilik (17 November 2026), karyawan keluar:

- **Mengundurkan diri**: gaji periode yang memuat hari terakhir kerja tidak dibayar, sesuai kesepakatan kerja. Karyawan itu tidak dimasukkan ke perhitungan gaji periode tersebut.
- **PHK**: gaji periode terakhir dibayar prorata sampai hari terakhir kerja.

## Periode gaji

Setiap cabang punya **tanggal tutup buku** (1–31). Periode bulan M berjalan dari sehari setelah tanggal tutup buku bulan sebelumnya sampai tanggal tutup buku bulan M.

| Tutup buku | Periode November 2026 |
|---|---|
| 31 (akhir bulan) | 1 Nov – 30 Nov |
| 25 | 26 Okt – 25 Nov |

Bila tanggal tutup buku melebihi jumlah hari dalam bulan (misalnya 31 di bulan Februari), dipakai hari terakhir bulan tersebut.

### Gaji pertama dan kedua karyawan baru

Keputusan pemilik 25 Desember 2026 (SOP-HR-004). Berlaku untuk kru resto yang **masuk mulai 25 Desember 2026**
(`FIRST_SALARY_FROM`); yang masuk sebelumnya tetap ikut tutup buku sejak awal, agar gaji yang sudah berjalan tidak berubah.
Staf kantor tidak ikut karena gajinya diisi manual.

1. **Gaji pertama**: tanggal masuk sampai genap 1 bulan, gaji pokok penuh, dibayar hari berikutnya (masuk 5 Mei, dibayar 5 Juni).
   Dicatat di bulan gaji tempat tanggal masuknya jatuh.
2. **Gaji kedua**: hari berikutnya sampai tutup buku outlet. Gaji pokok dan tunjangan keluarga = nominal ÷ 30 × jumlah hari
   (maksimal penuh), tanpa tunjangan full hadir, dibayar di tanggal gajian outlet.
3. Selanjutnya ikut periode outlet.

Outlet boleh difinalkan lebih dulu: draf gaji pertama yang belum genap 1 bulan tetap terbuka dan terus dihitung, lalu
difinalkan (dan ditandai dibayar) menyusul di bulan gaji yang sama. Dasbor mengingatkan begitu periodenya selesai.
Gaji kedua selalu menyambung dari gaji pertama yang sudah final.

## Komponen

Semua nominal dibulatkan ke rupiah terdekat.

### Pendapatan

1. **Gaji pokok**: Rp 1.000.000 bila masa kerja di akhir periode kurang dari 3 bulan penuh, Rp 1.200.000 bila 3 bulan atau lebih.
   - Bila karyawan mulai bekerja setelah awal periode, gaji pokok = gaji pokok ÷ 30 × jumlah hari sejak tanggal masuk sampai akhir periode (maksimal gaji pokok penuh).
   - Karyawan yang di-PHK sebelum akhir periode: gaji pokok **dan tunjangan masa kerja** = nominal ÷ 30 × jumlah hari kerja sampai hari terakhir kerja (maksimal nominal penuh). Hari setelah hari terakhir kerja tidak dihitung hadir, izin, maupun mangkir. Masa kerja dihitung sampai hari terakhir kerja.
   - **Periode berjalan** (keputusan pemilik 16 Desember 2026): gaji pokok = gaji harian (gaji pokok ÷ 30) × hari yang
     sudah lewat (termasuk hari ini). Hari masuk, jatah off dan cuti yang dibayar ikut dihitung; hari tanpa gaji tetap
     dipotong di bawah. Setelah periode selesai gaji pokok digenapkan penuh (juga di bulan 28/31 hari).
2. **Uang makan**: Rp 20.000 × hari masuk **tepat waktu**. Hari telat (1 menit pun) tidak dapat uang makan; rinciannya
   menampilkan tanggal dan lama telat. Supervisor dan Asisten Supervisor tetap dapat uang makan.
3. **Tunjangan masa kerja** (berdasarkan bulan kerja ke-n di akhir periode):

   | Bulan kerja | Tunjangan |
   |---|---|
   | 1–6 | Rp 0 |
   | 7–12 | Rp 100.000 |
   | 13–18 | Rp 200.000 |
   | 19–24 | Rp 250.000 |
   | 25 dst. | Rp 250.000 + Rp 50.000 per 6 bulan berikutnya |
4. **Tunjangan keluarga**: Rp 200.000 per bulan (bisa diubah di Pengaturan, per cabang) untuk karyawan
   berstatus perkawinan **Menikah**, mulai **gajian kedua**: gajian pertama (periode tempat tanggal masuk
   jatuh, termasuk masuk tepat di awal periode) belum dapat. Tidak dipotong karena tidak hadir; prorata
   hanya bila karyawan keluar di tengah periode. Memakai status perkawinan saat draf gaji dihitung.
   Bila nol, slip menulis sebabnya (status belum diisi, bukan Menikah, gajian pertama, atau tarif Rp 0).

5. **Tunjangan full hadir** (SOP Juknis Libur): Rp 75.000 × jatah off reguler (2 hari per periode) yang
   tidak diambil. Semua hari tidak masuk (off, sakit, izin, cuti, mangkir) memakai jatah. Hanya untuk
   karyawan yang bekerja satu periode penuh dan punya jadwal kerja di periode itu. Masuk gaji yang ditransfer.

6. **Lembur**: Rp 7.000 × hari masuk, paling banyak Rp 200.000 per periode. Diatur per cabang (Aturan Gaji); cabang
   tanpa lembur (Ayam Bakar Surabaya) diisi 0. Dihitung otomatis, bukan isian HR.

**Off** = hari dalam periode yang tidak dijadwalkan masuk (Penggajian → Kehadiran), tanpa absen masuk dan tanpa
pengajuan. Bila karyawan tidak punya jadwal sama sekali di periode itu, semua aturan off dilewati.

### Slip gaji

Isi slip disusun sekali di `backend/src/modules/payroll/payslip-view.ts` dan dipakai PDF, web admin, dan aplikasi kru:
kalender kehadiran satu periode beserta akibatnya ke gaji, lalu pendapatan dan potongan dengan cara hitungnya. Tunjangan
yang Rp 0 tetap ditulis bila sebabnya diketahui. PDF menampilkan 4 angka terakhir rekening saja. Gaji yang sudah final
sebelum 22 Desember 2026 tidak menyimpan tanggal hadir, jadi hari hadirnya kosong di kalender.

### Pendapatan di luar gaji

Bonus bulanan dan bonus harian (total periode) diisi HR di tombol **Ubah**. Tidak ikut gaji bersih yang
ditransfer; slip menampilkan A. gaji ditransfer, B. di luar gaji, dan total A + B.

### Lembur akhir pekan dan libur nasional (tunai, di luar gaji)

Keputusan pemilik 25 Desember 2026 untuk Ayam Bakar Surabaya: Rp 5.000 per jam, diserahkan tunai di hari itu. Nominal = hari
masuk di Sabtu, Minggu atau libur nasional × jam per hari × tarif per jam. Diatur per cabang di kartu Lembur (bawaan Rp 0 =
tidak berlaku). Dihitung otomatis dan tampil di Penggajian dan slip pada bagian **di luar gaji**; tidak pernah menambah gaji
bersih. Aplikasi tidak mencatat siapa yang sudah menerima uangnya.

### Lembur tanpa istirahat (tunai, di luar gaji)

Keputusan pemilik 16 Desember 2026. Pada hari ramai, Kepala Cabang atau Supervisor bisa memerintahkan kru
yang sudah absen masuk untuk tidak mengambil istirahat, lewat menu **Lembur tunai** di tablet (pilih nama + PIN;
di mode pengawas tanpa PIN). Lembur = jam × tarif per jam di Aturan Gaji (bawaan Rp 5.000; 0 = tidak berlaku),
jam bawaan = jatah istirahat cabang dibulatkan ke atas.
- Kru itu dikeluarkan dari giliran istirahat hari itu: tidak ada sesi, tidak ada istirahat otomatis, tombol
  Istirahat di tablet disembunyikan. Bila kru tetap mulai istirahat, perintah yang belum dibayar batal.
- Kasir menandai **Sudah dibayar** di tablet dengan PIN-nya; namanya dan jamnya dicatat. Yang sudah dibayar
  tidak bisa diubah atau dibatalkan.
- **Tidak masuk gaji** maupun slip. Rekapnya ada di Penggajian → Kehadiran, klik angka denda istirahat (status bayar per kru)
  dan di Slip Gaji aplikasi kru.
- Hari yang diisi manual di **Penggajian → Kehadiran** memakai centang "Diperintah tidak istirahat" (jam lembur); hari itu
  tidak boleh punya jam istirahat. Nominalnya memakai tarif cabang saat ini.

### Hari yang diisi manual

- Admin HR bisa mengedit tanggal mana pun yang sudah lewat di **Penggajian → Kehadiran**, selama gajinya belum final.
  Alasannya wajib: telat absen, dikonfirmasi kepala cabang, dikonfirmasi admin, atau aplikasi belum update.
- Isian itu **menggantikan** absen tablet/HP tanggal itu (status, menit telat, istirahat) di gaji, slip, Presensi Harian,
  dasbor, rekap tablet, dan daftar Perlu teguran. Absen aslinya tidak dihapus; menghapus isian mengembalikannya.
- Rincian di **Presensi Harian** punya tombol **Ubah presensi dan istirahat** (Super Admin dan HR). Hari yang sudah lewat memakai
  isian manual di atas. **Hari ini** yang diubah absennya sendiri, sehingga kru tetap bisa istirahat dan pulang sesudahnya;
  telat dan denda istirahat dihitung ulang, alasan wajib dan tercatat di catatan absen.
- Isian lama tanpa alasan hanya berlaku untuk tanggal sebelum absen dihitung otomatis.

Tab **Penggajian → Istirahat** menampilkan istirahat tiap karyawan per tanggal selama satu periode gaji, lalu hitungan telat kembali
dan dendanya (angka yang sama dengan gaji). Bisa diunduh sebagai PDF untuk satu atau semua karyawan.

### Potongan

1. **Hari tanpa gaji** = gaji pokok ÷ 30 × (hari izin + sakit tidak dibayar + hari mangkir + off melebihi jatah).
   - *Hari izin*: tanggal di periode itu yang tercakup pengajuan **Izin** yang sudah disetujui HR.
   - *Hari mangkir*: tanggal yang dijadwalkan masuk (Jadwal Kerja), sudah lewat, tidak ada absen masuk, dan tidak tercakup pengajuan apa pun yang disetujui (cuti, sakit, izin, dan sebagainya).
   - *Sakit* (SOP-HR-006): rawat inap dibayar 3 hari pertama per pengajuan, hari ke-4 dst tidak dibayar;
     rawat jalan tidak dibayar. Pengajuan sakit wajib memilih jenisnya; pengajuan lama tanpa jenis dibayar penuh.
   - *Off melebihi jatah*: setiap hari off di atas jatah ikut dipotong gaji pokok ÷ 30.
   - Cuti tahunan, cuti khusus dan sakit rawat inap 3 hari pertama **tidak** memotong gaji.
   - Potongan ini tidak melebihi gaji pokok yang diterima.
2. **Terlambat masuk**: tidak ada denda (keputusan pemilik 16 Desember 2026). Hari telat cukup tidak dapat uang makan (lihat Uang makan), agar tidak dipotong dua kali; telat 1 menit sudah kena. Supervisor dan Asisten Supervisor tetap dapat uang makan (menitnya tetap dicatat). Telat lewat batas jam cabang (awal 12:00, diatur di kartu Istirahat) membuat kru tidak dapat istirahat hari itu dan masuk daftar **Perlu teguran** di menu Kedisiplinan & SP.
   **Terlambat kembali dari istirahat**: menit terlambat per hari = lama istirahat − durasi istirahat cabang. Menit di atas
   5 per hari dipotong; menit yang ditoleransi (maks. 5/hari) dijumlah dan setelah 15 menit per periode sisanya ikut
   dipotong; Rp 1.000 per menit. Istirahat paling lambat dimulai sesuai toleransi cabang (bawaan 15 menit) setelah sesinya (lewat itu dimulai otomatis);
   belum menekan selesai = dianggap masih istirahat sampai pulang atau jam tutup cabang. HR bisa mengubah jamnya di
   Penggajian → Kehadiran.
   **Off** diajukan paling lambat H-3; lebih mendadak ditolak, dan bila tetap tidak masuk dihitung mangkir. Off yang disetujui
   mengosongkan jadwal hari itu dan dihitung sebagai hari off.
   Menit terlambat dihitung dari jam mulai shift (lihat Jadwal Kerja). Tarif awal Rp 0 sampai HR mengisinya.
3. **Denda off** (SOP-HR-003/006), dihitung dari jadwal kerja:
   - off di akhir pekan (Sabtu/Minggu) Rp 200.000/hari; off di libur nasional Rp 250.000/hari;
   - off melebihi jatah Rp 15.000/hari (staf) atau Rp 25.000/hari (leader: peran Kepala Cabang, atau
     jabatan berisi "Kepala"/"Leader"), di samping potongan gaji harian.
   - Catatan: Juknis Libur menyebut Rp 75.000/hari tambahan dan Rp 100.000/hari untuk off berturut-turut;
     yang dipakai adalah SOP-HR-003/006 karena dirujuk kontrak kerja (keputusan 1 Desember 2026).
4. **Denda SOP pilihan HR** (tombol Ubah, per kejadian): off mendadak < H-3 Rp 50.000; sakit di
   weekend/libur nasional tanpa surat dokter Rp 50.000; masuk 25–50% jam kerja di weekend/libur nasional
   Rp 100.000; masuk < 25% Rp 200.000 (dan SP1).
5. **Cicilan kasbon** = cicilan bulanan setiap kasbon yang sudah dicairkan dan belum lunas (maksimal sisa pinjamannya).
   - Total cicilan maksimal 50% gaji pokok (SOP-HR-002/004).
   - Kasbon dipotong paling akhir, setelah penyesuaian manual HR. Cicilan tidak membuat gaji bersih minus; sisa yang belum terpotong tetap tercatat sebagai sisa kasbon.
   - Pengajuan kasbon hanya diterima dari *N* hari setelah tanggal gajian cabang sampai *M* hari sebelum gajian berikutnya (awal 10 dan 7), dan setelah masa kerja minimal (awal 1 bulan sejak tanggal masuk). Diatur per cabang di kartu Kasbon.

### Gaji bersih

Gaji bersih = (gaji pokok + uang makan + tunjangan masa kerja + tunjangan keluarga + tunjangan full hadir + lembur + tunjangan prestasi KPI) − (hari tanpa gaji + telat istirahat + denda off + denda stok + potongan lain) − cicilan kasbon, minimal Rp 0.

Penyesuaian manual HR di draf (tombol **Ubah**): service charge dan bonus lain ditambahkan;
denda stok, denda/sanksi, BPJS Kesehatan, BPJS Ketenagakerjaan dan potongan lain dikurangkan, dengan catatan wajib.
Gaji bersih tidak boleh minus. Penyesuaian bertahan saat hitung ulang.

Tombol yang sama bisa **mengganti angka otomatis** (gaji pokok, uang makan, semua tunjangan, lembur, hari tanpa gaji,
telat istirahat, denda off, cicilan kasbon). Angka yang diganti tidak ikut dihitung otomatis lagi sampai dikembalikan;
slip menulis "Diubah HR" beserta hitungan aslinya. Cicilan kasbon paling banyak sebesar sisa kasbonnya. Hari kehadiran
di dialog itu diubah lewat isian manual yang sama dengan Penggajian → Kehadiran, lalu gaji dihitung ulang. Karyawan yang **dihapus** dari
draf tidak ikut dihitung ulang sampai dikembalikan.

## Alur kerja

1. **Rekap berjalan**: begitu periode dimulai, draf gaji semua karyawan aktif cabang dihitung ulang otomatis setiap kali dibuka (paling sering sekali per menit), di web maupun di Slip Gaji aplikasi kru. Isian manual HR tetap tersimpan. Tombol "Hitung ulang sekarang" memaksa hitung saat itu juga.
2. **Finalkan** (mulai sehari setelah periode berakhir): draf dikunci. Saat itu juga cicilan kasbon dicatat dan sisa kasbon berkurang. Gaji yang sudah final tidak bisa dihitung ulang.
3. **Tandai dibayar**: Finance menandai gaji periode itu sudah ditransfer.

Yang bisa menjalankan penggajian: Super Admin, Admin HR dan Admin Keuangan. Supervisor hanya melihat semua kru di cabang yang dipegangnya. Kru melihat gajinya sendiri di aplikasi HP. Kepala Cabang tidak melihat gaji.

## Belum termasuk

- Service charge dan BPJS dihitung otomatis; saat ini diisi HR lewat tombol Ubah. PPh 21 belum.
- Pengajuan off lewat aplikasi (untuk denda off mendadak otomatis); saat ini dipilih HR.
- Ketentuan resign di tengah periode. Aturan "gaji berjalan hangus" di SOP lama sengaja **tidak** diotomatiskan karena berpotensi bertentangan dengan aturan pengupahan; mohon dikonfirmasi ke HR atau konsultan ketenagakerjaan.
- Tunjangan masa kerja saat ini dibayar penuh walau karyawan tidak hadir sama sekali di periode itu, karena SOP tidak mengaitkannya dengan kehadiran. Mohon dikonfirmasi apakah ini memang dikehendaki.
- Catatan: gaji pokok Rp 1–1,2 juta per bulan berada jauh di bawah UMK di sebagian besar daerah. Pastikan angka ini memang hanya sebagian dari total upah, atau sesuaikan di Aturan Gaji.

## KPI kru dan insentif

Keputusan pemilik (17 November 2026): KPI dihitung otomatis dari data, dan insentif nilai A masuk ke gaji.

### Rumus baru (disetujui 24 Desember 2026)

Berlaku mulai bulan yang dipilih di Penilaian Kinerja → Bobot KPI Kru. Selama belum dipilih, dan untuk semua periode sebelumnya, rumus lama di bawah tetap dipakai. Pada bulan **percobaan** nilai baru ditampilkan, tetapi insentif masih memakai rumus lama. Mulai bulan **dipakai untuk insentif**, nilai A rumus baru yang menentukan insentif.

| Indikator | Bobot awal | Cara hitung |
|---|---|---|
| Tugas berfoto | 30% | Rata-rata nilai 1-5 × 20. Tidak dilaporkan sampai batas = 0. Belum dinilai tidak dihitung. Kurang dari 8 tugas = tidak dihitung. |
| Survei 360° | 20% | Rekan 75%, kepala cabang 25%, minimal 3 rekan. Mulai 5 penilai, tertinggi dan terendah dibuang. |
| Disiplin masuk / istirahat | 15% / 10% | Sama dengan rumus lama. |
| Kuis mingguan | 10% | Rata-rata skor kuis untuk jabatannya; tidak ikut = 0. |
| Al-Qur'an | 5% | Juz selesai (dan sudah direkam) ÷ target sampai hari itu. |
| Shalat | 5% | Tercatat di tablet ÷ waktu shalat yang jatuh di jam kerja. |
| Pelatihan | 5% | Hadir ÷ undangan. |

Indikator tanpa data tidak dihitung dan bobotnya dibagi ke yang lain. Nilai huruf butuh minimal 70% bobot terisi. Al-Qur'an dan shalat hanya untuk kru Muslim; hari berhalangan (maksimal 10 per periode) tidak dihitung. Izin shalat tidak memotong jatah istirahat.

### Rumus lama

KPI dihitung per periode gaji yang sama dengan perhitungan gaji, untuk setiap kru (tanpa Kepala Cabang, lihat bagian berikutnya):

| Komponen | Bobot | Cara hitung |
|---|---|---|
| Disiplin masuk | 30% | Hari tepat waktu ÷ (hari masuk + hari mangkir) × 100. Hari tidak dijadwalkan dan hari cuti tidak dihitung. |
| Disiplin istirahat | 25% | Hari istirahat yang tidak melewati batas cabang ÷ hari ada istirahat × 100. |
| Sikap | 35% | Rata-rata survei 360° (skala 1–5) × 20. |
| Bebas kasbon | 10% | 100 bila tidak ada sisa kasbon, 0 bila masih ada. |

- Komponen yang belum punya data (misalnya belum pernah istirahat) tidak dihitung dan bobotnya dibagi ulang ke komponen lain.
- Nilai huruf hanya diberikan bila disiplin masuk dan sikap sudah ada datanya: A ≥ 90, B ≥ 80, C ≥ 70, D di bawahnya.
- Nilai A mendapat **insentif KPI** (awal Rp 100.000, bisa diubah di Aturan Gaji) yang ditambahkan ke gaji periode itu sebelum potongan.

### Kepala Cabang

Keputusan pemilik (24 Desember 2026): Kepala Cabang dinilai dari hasil outletnya, terpisah dari kru.

- Kepala Cabang adalah karyawan yang tercatat sebagai kepala di data Cabang; bila kosong, karyawan cabang itu dengan peran Kepala Cabang. Leader shift tetap kru.
- Tidak ikut KPI Kru, rata-rata KPI outlet, dan peringkat kru. Nilainya dari scorecard di Penilaian Kinerja → Kepala Cabang.
- Omzet scorecard otomatis dari MRIS (hari penjualan 02.00 sampai 02.00). Bulan berjalan dibandingkan dengan target sampai hari terakhir yang selesai.
- Nilai huruf dan peringkat baru diberikan bila data terisi minimal 70% bobot. Final hanya setelah bulannya selesai dan omzetnya terbaca.
- Mulai gaji Januari 2027 tidak ada insentif KPI kru untuk Kepala Cabang. Gantinya **Insentif Kepala Cabang nilai A** (awal Rp 100.000, bisa diubah di Aturan Gaji) dari scorecard final bulan sebelumnya, untuk orang yang menjadi kepala saat scorecard difinalkan. Gaji Desember 2026 dan sebelumnya memakai aturan lama.
- Finalkan scorecard sebelum gaji difinalkan; gaji yang sudah final tidak dihitung ulang.

### Survei 360°

- Diisi dari aplikasi HP oleh rekan satu cabang dan kepala cabang, 15 pertanyaan sikap kerja, skala 1–5.
- Dibuka H-7 sampai H-3 sebelum tanggal tutup buku cabang. Satu kali per rekan per periode; tidak bisa menilai diri sendiri.
- Nama penilai tidak ditampilkan di hasil survei.

## Cabang Kantor (staf admin)

Cabang bertipe **Kantor** (Daftar Cabang → Tipe cabang) tidak memakai aturan resto. Desain lengkap: `docs/superpowers/specs/2026-12-09-office-attendance-design.md`.

### Absensi

- Staf absen masuk dan pulang lewat aplikasi HP dengan selfie yang dicocokkan dengan wajah terdaftar. Lokasi HP tidak diperiksa. Tidak memakai tablet.
- Wajah didaftarkan sendiri lewat HP, sekali saja; ditolak bila mirip wajah karyawan lain. HR dan kepala cabang diberi tahu. Ganti wajah lewat HR.
- Jam masuk dan pulang diatur per karyawan (Data Karyawan → Jam masuk/pulang kantor) dan berlaku Senin–Sabtu.
- Libur: setiap Minggu dan tanggal merah yang ditandai **Keagamaan** di daftar Libur nasional. Libur nasional lain tetap hari kerja.
- **Pengecualian: Asisten SPV Pelayanan** di Kantor masuk setiap hari seperti resto (jam pribadinya berlaku juga Minggu dan tanggal merah). Libur lewat pengajuan Off (paling lambat H-3) yang disetujui; bebas potongan sebanyak jatah off di aturan gaji Kantor (bawaan 2 hari per periode), lebihnya dipotong seperti alpa. Denda off akhir pekan resto tidak berlaku.
- Terlambat hanya dicatat, tanpa denda. Tidak ada istirahat, giliran istirahat, jatah off, denda off, atau tunjangan kehadiran.
- Pengajuan Off tidak tersedia, kecuali untuk Asisten SPV Pelayanan. Sakit, cuti, dan izin yang disetujui tidak dihitung alpa. Bila kantor tidak punya kepala cabang, pengajuan langsung ke HR.

### Gaji

- Komponen: gaji pokok, tunjangan lama bekerja, tunjangan transportasi, insentif, dan kasbon. Semuanya diisi manual di Hitung Gaji (ikon pensil).
- Angka bulan lalu menjadi templat draf bulan berikutnya. Draf pertama memakai gaji pokok dari aturan masa kerja; komponen lain 0. Kasbon tidak dipotong otomatis.
- Potongan tidak masuk tanpa keterangan (alpa): Rp 50.000 per hari kerja yang sudah lewat tanpa absen masuk dan tanpa pengajuan disetujui (Aturan Gaji → Staf kantor). Tanpa prorata otomatis.
- Gaji bersih = gaji pokok + tunjangan lama bekerja + transportasi + insentif − kasbon − potongan alpa (paling kecil 0).

### Tidak mengurus data sendiri

Semua admin kecuali Super Admin tidak bisa menyetujui pengajuannya sendiri, dan tidak bisa mengubah, mengeluarkan, atau memfinalkan gajinya sendiri. Periode yang memuat gaji admin tersebut difinalkan oleh admin lain.

## KPI admin kantor

Permintaan pemilik (26 Desember 2026). Untuk staf Kantor yang ditugasi mengawasi resto di Penilaian Kinerja → Atur KPI Kantor; Asisten SPV Pelayanan tidak termasuk. Dihitung per periode gaji, mulai tanggal yang diatur (awal 1 Januari 2027), dan **belum memengaruhi gaji**. Bobot masih usulan dan bisa diubah; bobot baru juga menghitung ulang bulan yang lewat.

| Bagian | Bobot awal | Cara menghitung |
|---|---|---|
| Kunjungan resto | 25% | Tiap hari kerja (Senin-Sabtu, bukan tanggal merah keagamaan, tidak sedang cuti) satu kunjungan per resto, minimal 60 menit sekali datang. Absen masuk dan pulang dengan selfie dan lokasi HP paling jauh 150 m. Lupa absen pulang = tidak dihitung; HR bisa mencatat dengan alasan. |
| Laporan harian | 25% | Laporan harian MRIS tiap hari resto berjualan, diterima paling lambat hari kerja berikutnya 23.59. Laporan ditolak = belum ada. Bila hari batasnya admin cuti, tidak dihitung. |
| Stok opname | 15% | Opname MRIS tiap hari resto berjualan, dilihat sesudah batas yang sama lewat. |
| Kehadiran | 15% | Hadir tepat waktu 1, telat 0,5, tidak hadir 0. Isian manual HR yang dipakai bila ada. |
| Tertib absen HRIS | 5% | Hari dengan absen masuk dan pulang lengkap; diisi HR karena telat absen = tidak lengkap. |
| Tanpa kasbon | 5% | 100 bila tidak ada kasbon dicairkan di periode itu, selain itu 0. |
| Al-Qur'an, Shalat | 5% + 5% | Sama dengan kru. Shalat dicatat dari HP. |

MRIS tidak menyimpan nama admin per laporan, jadi laporan dinilai ke admin yang mengawasi resto itu. Bagian tanpa data tidak dihitung; nilai huruf butuh 70% bobot terisi.
