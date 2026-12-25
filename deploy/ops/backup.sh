#!/bin/bash
# ==============================================================================
# BACKUP HARIAN HRIS (cron 04:30 WIB, saat VPS sepi; dipasang oleh install.sh)
#
# Isi: database hris_app (pg_dump format custom) + file pribadi (backend/storage:
# foto absen, wajah, dokumen karyawan) + backend/uploads.
#   - Disimpan di VPS: /root/backups/hris-app, database 14 hari, arsip file 3 terbaru.
#   - Dikirim ke Telegram (bot HRIS): database selalu; file hanya yang baru sejak kiriman
#     terakhir (kiriman pertama: semuanya), dipotong per 45 MB karena batas bot 50 MB.
#     Semuanya dienkripsi AES-256 dengan HRIS_BACKUP_PASSPHRASE.
#
# Kata sandi dibuat pada jalan pertama dan dikirim SEKALI ke Telegram. Simpan di
# tempat aman di luar VPS: tanpa itu backup di Telegram tidak bisa dibuka.
#
# Memulihkan: lihat docs/OPERASIONAL-BACKUP.md
# ==============================================================================
set -euo pipefail
. "$(dirname "$0")/common.sh"

trap 'log "Backup GAGAL (baris $LINENO)"; tg_send "⚠️ HRIS: backup harian GAGAL pada $(date "+%d-%m-%Y %H:%M"). Cek /var/log/hris-ops.log di VPS."' ERR

STAMP=$(date +%Y%m%d-%H%M)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# 1. Database
DB_FILE="$BACKUP_DIR/hris-db-$STAMP.dump"
pg_dump --format=custom --no-owner --no-privileges --dbname="$(db_url)" --file="$DB_FILE"
pg_restore --list "$DB_FILE" > /dev/null   # file bisa dibaca kembali

# 2. File pribadi & unggahan (bila sudah ada)
FILES_FILE=""
DIRS=()
for d in storage uploads; do
  if [ -d "$APP_DIR/backend/$d" ]; then DIRS+=("$d"); fi
done
if [ ${#DIRS[@]} -gt 0 ]; then
  FILES_FILE="$BACKUP_DIR/hris-files-$STAMP.tar.gz"
  tar -czf "$FILES_FILE" -C "$APP_DIR/backend" "${DIRS[@]}"
fi

# 3. Database: 14 hari. Arsip file berisi semua foto setiap hari, jadi cukup 3 yang terbaru agar disk tidak penuh.
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'hris-db-*' -mtime +14 -delete
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'hris-files-*.tar.gz' | sort -r | tail -n +4 | xargs -r rm -f --

# 4. Salinan terenkripsi ke Telegram (setelah bot dihubungkan dengan telegram-setup.sh)
DB_SIZE=$(du -h "$DB_FILE" | cut -f1)
NOTE="database $DB_SIZE"
if tg_ready; then
  if [ -z "${HRIS_BACKUP_PASSPHRASE:-}" ]; then
    HRIS_BACKUP_PASSPHRASE=$(openssl rand -base64 33 | tr -d '/+=' | cut -c1-40)
    export HRIS_BACKUP_PASSPHRASE
    ops_set HRIS_BACKUP_PASSPHRASE "$HRIS_BACKUP_PASSPHRASE"
    tg_send "🔑 Kata sandi backup HRIS. Simpan di tempat aman di luar VPS (pesan ini hanya dikirim sekali), lalu boleh hapus pesan ini:
$HRIS_BACKUP_PASSPHRASE"
    log "Kata sandi backup baru dibuat"
  fi
  encrypt() {
    openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:HRIS_BACKUP_PASSPHRASE -in "$1" -out "$2"
  }
  encrypt "$DB_FILE" "$WORK/hris-db-$STAMP.dump.enc"
  tg_file "$WORK/hris-db-$STAMP.dump.enc" "Backup database HRIS $STAMP" || { log "Kirim backup database ke Telegram gagal"; false; }
  # Penanda per chat: penerima baru mendapat semua file dari awal
  MARK="$STATE_DIR/tg-files$HRIS_TG_CHAT_ID"
  touch "$WORK/mark"
  if [ ${#DIRS[@]} -gt 0 ]; then
    NEWER=()
    if [ -f "$MARK" ]; then NEWER=(-newer "$MARK"); fi
    (cd "$APP_DIR/backend" && find "${DIRS[@]}" -type f ${NEWER[@]+"${NEWER[@]}"} -print0) > "$WORK/list"
    if [ -s "$WORK/list" ]; then
      tar -czf "$WORK/new.tar.gz" -C "$APP_DIR/backend" --null -T "$WORK/list"
      encrypt "$WORK/new.tar.gz" "$WORK/new.enc"
      split -b 45m "$WORK/new.enc" "$WORK/hris-files-$STAMP.tar.gz.enc."
      PARTS=("$WORK/hris-files-$STAMP.tar.gz.enc."*)
      for i in "${!PARTS[@]}"; do
        tg_file "${PARTS[$i]}" "Backup file HRIS $STAMP, bagian $((i + 1)) dari ${#PARTS[@]}" || { log "Kirim backup file ke Telegram gagal"; false; }
      done
      NOTE="$NOTE, file baru $(du -h "$WORK/new.tar.gz" | cut -f1) dalam ${#PARTS[@]} bagian"
    fi
  fi
  cp -p "$WORK/mark" "$MARK"
else
  NOTE="$NOTE (Telegram belum dihubungkan: salinan hanya di VPS)"
fi

date +%s > "$STATE_DIR/last-backup-ok"
log "Backup selesai: $NOTE"
