#!/data/data/com.termux/files/usr/bin/bash
set -eu
BASE="$HOME/SHIVAM_AI"
PROJECT="$BASE/SHIVAM-AI-MUSIC-STUDIO"
BACKUP="$BASE/BACKUPS"
mkdir -p "$BACKUP"
STAMP="$(date +%Y%m%d-%H%M%S)"
tar -czf "$BACKUP/SHIVAM-AI-$STAMP.tar.gz" \
  --exclude='node_modules' --exclude='.git' \
  -C "$BASE" SHIVAM-AI-MUSIC-STUDIO
echo "Backup created: SHIVAM-AI-$STAMP.tar.gz"
