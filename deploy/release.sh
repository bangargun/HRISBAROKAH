#!/bin/bash
# Bagian deploy yang berjalan di VPS (dikirim deploy.sh lewat ssh).
#   1. Salin database dan versi yang sedang berjalan.
#   2. Pasang versi baru, muat ulang, tunggu API dan web menjawab.
#   3. Gagal di langkah mana pun: versi lama dipasang kembali.
# Database TIDAK dikembalikan otomatis, agar absen yang masuk selama deploy tidak hilang; perubahan skema
# selalu menambah saja sehingga versi lama tetap jalan. Salinannya: /root/backups/hris-app/hris-db-*-sebelum-deploy.dump
set -Eeuo pipefail
APP_DIR=${APP_DIR:-/var/www/hris-app}
OLD=$APP_DIR/.versi-lama
API_URL=http://127.0.0.1:3110/api/v1/health
WEB_URL=http://127.0.0.1:3111/login

reload() { pm2 startOrReload "$APP_DIR/deploy/ecosystem.config.cjs" --update-env; }

healthy() {
  for _ in $(seq 1 "${HEALTH_TRIES:-30}"); do
    if curl -fsS -m 5 -o /dev/null "$API_URL" 2>/dev/null && curl -fsS -m 5 -o /dev/null "$WEB_URL" 2>/dev/null; then return 0; fi
    sleep "${HEALTH_WAIT:-2}"
  done
  return 1
}

keep_current() {
  rm -rf "$OLD"
  mkdir -p "$OLD/backend" "$OLD/web-admin"
  cp -a "$APP_DIR/backend/dist" "$OLD/backend/dist"
  # Tanpa cache build (lebih dari 1 GB, tidak dipakai saat berjalan)
  mkdir "$OLD/web-admin/.next"
  find "$APP_DIR/web-admin/.next" -mindepth 1 -maxdepth 1 ! -name cache -exec cp -a {} "$OLD/web-admin/.next/" \;
  # Hard link: tidak memakan disk; npm ci menghapus lalu membuat ulang folder aslinya
  cp -al "$APP_DIR/backend/node_modules" "$OLD/backend/node_modules"
  cp -al "$APP_DIR/web-admin/node_modules" "$OLD/web-admin/node_modules"
}

rollback() {
  trap - ERR
  set +e
  echo "DEPLOY GAGAL (baris $1). Memasang kembali versi lama ${PREV:0:7}..." >&2
  for d in backend/dist backend/node_modules web-admin/.next web-admin/node_modules; do
    rm -rf "${APP_DIR:?}/$d" && mv "$OLD/$d" "$APP_DIR/$d"
  done
  git -C "$APP_DIR" reset -q --keep "$PREV"
  reload
  if healthy; then
    echo "Versi lama ${PREV:0:7} berjalan kembali. Versi baru TIDAK terpasang." >&2
  else
    echo "PERHATIAN: versi lama juga tidak menjawab. Periksa: pm2 logs hris-app-api" >&2
  fi
  exit 1
}

main() {
  cd "$APP_DIR"
  PREV=$(git rev-parse HEAD)
  (
    . "$APP_DIR/deploy/ops/common.sh"
    FILE="$BACKUP_DIR/hris-db-$(date +%Y%m%d-%H%M%S)-sebelum-deploy.dump"
    pg_dump --format=custom --no-owner --no-privileges --dbname="$(db_url)" --file="$FILE"
    pg_restore --list "$FILE" > /dev/null
    echo "Database disalin: $FILE"
  )
  # Server baru yang masih kosong belum punya versi lama untuk dikembalikan
  if [ -d "$APP_DIR/backend/dist" ]; then
    keep_current
    trap 'rollback $LINENO' ERR
  fi

  # Ditulis ulang oleh next build; tanpa ini git pull bisa menolak
  git checkout -q -- web-admin/next-env.d.ts
  git pull --ff-only
  cd "$APP_DIR/backend"
  npm ci --no-audit --no-fund
  npx prisma generate
  # Bila db push menolak (peringatan data), periksa SQL-nya dengan prisma migrate diff lalu jalankan manual
  npx prisma db push --skip-generate
  npm run build
  cd "$APP_DIR/web-admin"
  npm ci --no-audit --no-fund
  npm run build
  cd "$APP_DIR"
  reload
  healthy

  trap - ERR
  rm -rf "$OLD"
  pm2 save
  bash deploy/ops/install.sh
}
# Skrip ini dibaca dari stdin; tanpa /dev/null, npm bisa ikut memakan isinya
main < /dev/null
