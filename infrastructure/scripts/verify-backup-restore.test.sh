#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
unset DATABASE_URL VERIFY_ADMIN_DATABASE_URL
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
check() { bash verify-backup-restore.sh "$@"; }
reject() {
  if check "$@" >/dev/null 2>&1; then
    echo "Unexpected success: $*" >&2
    exit 1
  fi
}

reject
reject "$tmp/missing"
reject '' "$tmp/missing"
mkdir "$tmp/media"
tar -czf "$tmp/empty.tar.gz" -C "$tmp/media" .
reject '' "$tmp/empty.tar.gz"
echo test > "$tmp/media/file.txt"
tar -czf "$tmp/archive.tar.gz" -C "$tmp/media" .
reject "$tmp/missing" "$tmp/archive.tar.gz"
sha256sum "$tmp/archive.tar.gz" > "$tmp/archive.tar.gz.sha256"
mv "$tmp/archive.tar.gz" "$tmp/moved.tar.gz"
mv "$tmp/archive.tar.gz.sha256" "$tmp/moved.tar.gz.sha256"
check '' "$tmp/moved.tar.gz"
echo changed >> "$tmp/media/file.txt"
tar -czf "$tmp/moved.tar.gz" -C "$tmp/media" .
reject '' "$tmp/moved.tar.gz"
echo "Restore verification tests passed"
