# Aturan Perhitungan Gaji (Tahap 1)

Dokumen ini menjelaskan cara sistem menghitung gaji. Angka-angka di bawah adalah nilai awal dan bisa diubah HR di menu **Penggajian → Aturan Gaji** tanpa mengubah kode.

Keputusan pemilik (15 November 2026):

- Gaji pokok mengikuti rumus masa kerja SOP-HR-007.
- Tahap pertama hanya komponen inti. Denda pelanggaran libur, insentif libur tidak diambil, BPJS dan PPh 21 belum dihitung.
- Periode gaji mengikuti tanggal tutup buku masing-masing cabang.
- Menit terlambat memotong gaji per menit dengan tarif yang diisi HR.
- Hari izin dan hari mangkir memotong gaji pokok.
- Karyawan yang mulai bekerja di tengah periode mendapat gaji pokok prorata.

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

## Komponen

Semua nominal dibulatkan ke rupiah terdekat.

### Pendapatan

1. **Gaji pokok**: Rp 1.000.000 bila masa kerja di akhir periode kurang dari 3 bulan penuh, Rp 1.200.000 bila 3 bulan atau lebih.
   - Bila karyawan mulai bekerja setelah awal periode, gaji pokok = gaji pokok ÷ 30 × jumlah hari sejak tanggal masuk sampai akhir periode (maksimal gaji pokok penuh).
   - Karyawan yang di-PHK sebelum akhir periode: gaji pokok **dan tunjangan masa kerja** = nominal ÷ 30 × jumlah hari kerja sampai hari terakhir kerja (maksimal nominal penuh). Hari setelah hari terakhir kerja tidak dihitung hadir, izin, maupun mangkir. Masa kerja dihitung sampai hari terakhir kerja.
2. **Uang makan**: Rp 20.000 × jumlah hari karyawan absen masuk di periode itu.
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

### Potongan

1. **Hari tanpa gaji** = gaji pokok ÷ 30 × (hari izin + hari mangkir).
   - *Hari izin*: tanggal di periode itu yang tercakup pengajuan **Izin** yang sudah disetujui HR.
   - *Hari mangkir*: tanggal yang dijadwalkan masuk (Jadwal Kerja), sudah lewat, tidak ada absen masuk, dan tidak tercakup pengajuan apa pun yang disetujui (cuti, sakit, izin, dan sebagainya).
   - Cuti tahunan, cuti khusus dan sakit yang disetujui **tidak** memotong gaji.
   - Potongan ini tidak melebihi gaji pokok yang diterima.
2. **Potongan terlambat** = tarif per menit × total menit terlambat di periode itu. Menit terlambat dihitung dari jam mulai shift (lihat Jadwal Kerja). Tarif awal Rp 0 sampai HR mengisinya.
3. **Cicilan kasbon** = cicilan bulanan setiap kasbon yang sudah dicairkan dan belum lunas (maksimal sisa pinjamannya).
   - Total cicilan maksimal 50% gaji pokok (SOP-HR-002/004).
   - Cicilan tidak membuat gaji bersih minus; sisa yang belum terpotong tetap tercatat sebagai sisa kasbon.

### Gaji bersih

Gaji bersih = (gaji pokok + uang makan + tunjangan masa kerja + tunjangan keluarga + insentif KPI) − (hari tanpa gaji + terlambat) − cicilan kasbon, minimal Rp 0.

Penyesuaian manual HR di draf (tombol **Ubah**): lembur, service charge dan bonus lain ditambahkan;
denda/sanksi, BPJS Kesehatan, BPJS Ketenagakerjaan dan potongan lain dikurangkan, dengan catatan wajib.
Gaji bersih tidak boleh minus. Penyesuaian bertahan saat hitung ulang. Karyawan yang **dihapus** dari
draf tidak ikut dihitung ulang sampai dikembalikan.

## Alur kerja

1. **Hitung**: HR/Finance memilih cabang dan bulan, lalu sistem membuat draf gaji untuk semua karyawan aktif cabang itu. Draf boleh dihitung ulang kapan saja, misalnya setelah memperbaiki absen atau jadwal.
2. **Finalkan**: draf dikunci. Saat itu juga cicilan kasbon dicatat dan sisa kasbon berkurang. Gaji yang sudah final tidak bisa dihitung ulang.
3. **Tandai dibayar**: Finance menandai gaji periode itu sudah ditransfer.

Yang bisa melihat dan menjalankan penggajian: Super Admin, Admin HR dan Admin Keuangan. Kepala Cabang dan Supervisor tidak.

## Belum termasuk

- Denda pelanggaran libur dan insentif libur tidak diambil (SOP-HR-003, SOP-001/006).
- Lembur, service charge, BPJS, PPh 21.
- Slip gaji PDF.
- Ketentuan resign di tengah periode. Aturan "gaji berjalan hangus" di SOP lama sengaja **tidak** diotomatiskan karena berpotensi bertentangan dengan aturan pengupahan; mohon dikonfirmasi ke HR atau konsultan ketenagakerjaan.
- Tunjangan masa kerja saat ini dibayar penuh walau karyawan tidak hadir sama sekali di periode itu, karena SOP tidak mengaitkannya dengan kehadiran. Mohon dikonfirmasi apakah ini memang dikehendaki.
- Catatan: gaji pokok Rp 1–1,2 juta per bulan berada jauh di bawah UMK di sebagian besar daerah. Pastikan angka ini memang hanya sebagian dari total upah, atau sesuaikan di Aturan Gaji.

## KPI kru dan insentif

Keputusan pemilik (17 November 2026): KPI dihitung otomatis dari data, dan insentif nilai A masuk ke gaji.

KPI dihitung per periode gaji yang sama dengan perhitungan gaji, untuk setiap karyawan:

| Komponen | Bobot | Cara hitung |
|---|---|---|
| Disiplin masuk | 30% | Hari tepat waktu ÷ (hari masuk + hari mangkir) × 100. Hari tidak dijadwalkan dan hari cuti tidak dihitung. |
| Disiplin istirahat | 25% | Hari istirahat yang tidak melewati batas cabang ÷ hari ada istirahat × 100. |
| Sikap | 35% | Rata-rata survei 360° (skala 1–5) × 20. |
| Bebas kasbon | 10% | 100 bila tidak ada sisa kasbon, 0 bila masih ada. |

- Komponen yang belum punya data (misalnya belum pernah istirahat) tidak dihitung dan bobotnya dibagi ulang ke komponen lain.
- Nilai huruf hanya diberikan bila disiplin masuk dan sikap sudah ada datanya: A ≥ 90, B ≥ 80, C ≥ 70, D di bawahnya.
- Nilai A mendapat **insentif KPI** (awal Rp 100.000, bisa diubah di Aturan Gaji) yang ditambahkan ke gaji periode itu sebelum potongan.

### Survei 360°

- Diisi dari aplikasi HP oleh rekan satu cabang dan kepala cabang, 15 pertanyaan sikap kerja, skala 1–5.
- Dibuka H-7 sampai H-3 sebelum tanggal tutup buku cabang. Satu kali per rekan per periode; tidak bisa menilai diri sendiri.
- Nama penilai tidak ditampilkan di hasil survei.
