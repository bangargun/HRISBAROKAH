# Backup, pemantauan & pemulihan HRIS

Semua jadwal ada di crontab root VPS dengan tanda `# hris-app-ops` (dipasang ulang otomatis oleh
`deploy/deploy.sh` lewat `deploy/ops/install.sh`). Jadwal aplikasi lain tidak disentuh.

| Jadwal | Skrip | Isi |
|---|---|---|
| Setiap hari 04:30 WIB | `deploy/ops/backup.sh` | Dump database `hris_app` + arsip `backend/storage` & `backend/uploads` |
| Setiap 5 menit | `deploy/ops/monitor.sh` | API + database, web admin, aplikasi kru, umur backup, disk |

Log: `/var/log/hris-ops.log`. Rahasia ops (token bot, chat, kata sandi backup): `/root/.hris-ops.env` (hanya root).

## Di mana backup disimpan

1. **VPS**: `/root/backups/hris-app/`, database 14 hari terakhir (`hris-db-*.dump`), arsip file 3 terbaru (`hris-files-*.tar.gz`, tiap arsip berisi semua foto).
2. **Telegram (di luar VPS)**: bot HRIS mengirim salinan terenkripsi AES-256 ke chat Owner setiap hari.
   Database selalu dikirim lengkap. File: kiriman pertama berisi semuanya, berikutnya hanya file baru,
   dipotong per 45 MB (batas bot Telegram 50 MB). **Jangan hapus kiriman file lama di chat itu**:
   pemulihan memerlukan semuanya. Untuk mengirim ulang semua file, hapus `/var/lib/hris-ops/tg-files*`.

Kata sandi enkripsi dibuat pada backup pertama setelah bot terhubung dan dikirim **sekali** ke chat
Telegram. Simpan di pengelola kata sandi atau kertas di tempat aman, lalu hapus pesannya. Tanpa kata
sandi itu, salinan di Telegram tidak bisa dibuka.

## Menghubungkan bot Telegram (sekali)

Bot yang sama mengirim notifikasi aplikasi (pengajuan, rekening, ringkasan pagi) dan backup/peringatan server.

1. Di Telegram buka **@BotFather** → `/newbot` → beri nama, misalnya `HRIS Barokah`. Salin tokennya.
2. Di Mac: `ssh -t root@187.77.122.142 bash /var/www/hris-app/deploy/ops/telegram-setup.sh`
   lalu tempel token (tidak tampil di layar). Skrip menyimpan token, secret webhook dan alamat publik di
   `backend/.env`, lalu me-restart API.
3. Masuk web admin sebagai Super Admin → **Akun saya → Telegram → Hubungkan Telegram** → tekan **Start**
   di bot. Skrip mendeteksinya dan menjadikan chat itu penerima backup & peringatan server.
4. Coba backup sekarang: `ssh root@187.77.122.142 bash /var/www/hris-app/deploy/ops/backup.sh`
   → di Telegram masuk kata sandi backup lalu file `hris-db-*.dump.enc`.

Mengganti penerima peringatan: jalankan skrip dengan `--ganti-penerima`.
Pengguna lain (HR, Kepala Cabang, kru) menghubungkan Telegram sendiri dari Akun saya (web) atau
Data Diri (aplikasi kru).

## Peringatan yang dikirim bot

- 🚨 API/database, web admin atau aplikasi kru tidak bisa dibuka; backup terakhir > 26 jam; disk ≥ 90%.
  Diulang tiap 2 jam selama belum pulih.
- ✅ saat sudah pulih.
- ⚠️ saat backup harian gagal.

## Memulihkan

Dari salinan VPS (tidak terenkripsi):

```sh
pm2 stop hris-app-api
pg_restore --clean --if-exists --no-owner -d "postgresql://hris_app:...@127.0.0.1:5432/hris_app" \
  /root/backups/hris-app/hris-db-YYYYMMDD-HHMM.dump
tar -xzf /root/backups/hris-app/hris-files-YYYYMMDD-HHMM.tar.gz -C /var/www/hris-app/backend
pm2 start hris-app-api
```

Dari Telegram: unduh file `.enc`, lalu buka dengan kata sandi backup:

```sh
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in hris-db-YYYYMMDD-HHMM.dump.enc -out hris-db.dump
```

lalu `pg_restore` seperti di atas. File: unduh semua bagian dari semua kiriman, lalu untuk tiap kiriman,
dari tanggal terlama ke terbaru:

```sh
cat hris-files-YYYYMMDD-HHMM.tar.gz.enc.* | openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -out f.tar.gz
tar -xzf f.tar.gz -C /var/www/hris-app/backend
```

Uji pemulihan sesekali ke database percobaan (bukan `hris_app`) agar yakin backup bisa dipakai.
