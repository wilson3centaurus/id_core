#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/idcore"
BACKUP_ROOT="/opt/idcore-backups"
STAMP="$(date +%Y%m%d-%H%M%S)"
ARCHIVE="$BACKUP_ROOT/idcore-$STAMP.tar.gz"
TMP_STAGE="$(mktemp -d)"
TMP_DB="$TMP_STAGE/id_core.sqlite3"
RCLONE_REMOTE="${RCLONE_REMOTE:-}"

mkdir -p "$BACKUP_ROOT"

if command -v sqlite3 >/dev/null 2>&1 && [ -f "$APP_DIR/data/id_core.sqlite3" ]; then
  sqlite3 "$APP_DIR/data/id_core.sqlite3" ".backup '$TMP_DB'"
fi

cp -a "$APP_DIR/configs" "$TMP_STAGE/configs"
cp -a "$APP_DIR/data" "$TMP_STAGE/data"
cp -a "$APP_DIR/outputs" "$TMP_STAGE/outputs"
cp -a "$APP_DIR/templates" "$TMP_STAGE/templates"
cp -a "$APP_DIR/uploads" "$TMP_STAGE/uploads"

if [ -f "$TMP_DB" ]; then
  cp "$TMP_DB" "$TMP_STAGE/data/id_core.sqlite3.backup"
fi

tar -czf "$ARCHIVE" -C "$TMP_STAGE" .

find "$BACKUP_ROOT" -type f -mtime +20 -delete

if [ -n "$RCLONE_REMOTE" ] && command -v rclone >/dev/null 2>&1; then
  rclone copy "$ARCHIVE" "$RCLONE_REMOTE"
fi

rm -rf "$TMP_STAGE"
