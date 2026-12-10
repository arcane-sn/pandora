#!/bin/sh
# Backup sederhana PANDORA: salin database (konsisten, aman saat server jalan) + uploads ke folder bertimestamp.
# Pemakaian: deploy/backup.sh [folder-tujuan]   (default: ~/PANDORA-backups)
# Env: DATA_DIR (default: <repo>/data)
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA="${DATA_DIR:-$ROOT/data}"
DEST_ROOT="${1:-$HOME/PANDORA-backups}"
DEST="$DEST_ROOT/pandora-$(date +%Y%m%d-%H%M%S)"
[ -f "$DATA/pandora.db" ] || { echo "Tidak ada $DATA/pandora.db" >&2; exit 1; }
mkdir -p "$DEST"
sqlite3 "$DATA/pandora.db" ".backup '$DEST/pandora.db'"
[ -d "$DATA/uploads" ] && cp -R "$DATA/uploads" "$DEST/uploads"
echo "Backup selesai: $DEST ($(du -sh "$DEST" | cut -f1))"
