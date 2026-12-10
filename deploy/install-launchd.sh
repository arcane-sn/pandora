#!/bin/sh
# Pasang PANDORA sebagai LaunchAgent (hidup lagi setelah login/restart). Hentikan dulu server manual di :3000.
set -e
SRC="$(cd "$(dirname "$0")" && pwd)/com.pandora.app.plist"
DST="$HOME/Library/LaunchAgents/com.pandora.app.plist"
mkdir -p "$HOME/Library/Logs/pandora"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
sed -e "s|__NODE__|$(command -v node)|g" -e "s|__ROOT__|$ROOT|g" -e "s|__HOME__|$HOME|g" "$SRC" > "$DST"
launchctl bootout "gui/$(id -u)/com.pandora.app" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$DST"
echo "PANDORA aktif. Log: ~/Library/Logs/pandora/pandora.log"
