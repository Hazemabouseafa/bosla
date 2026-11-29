#!/usr/bin/env bash
set -euo pipefail

MEDIA_ROOT="${MEDIA_ROOT:-/var/bosla/media}"
BACKUP_DEST="${BACKUP_DEST:-/var/bosla/backups/media}"
ARCHIVE_DIR="${MEDIA_ARCHIVE_DIR:-/var/bosla/backups/media-archives}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%d_%H%M%SZ)"
OUT_ARCHIVE="${ARCHIVE_DIR}/bosla_media_${TIMESTAMP}.tar.gz"
SHA_FILE="${OUT_ARCHIVE}.sha256"

notify_failure() {
  local exit_code=$?
  rm -f "${OUT_ARCHIVE}.tmp" 2>/dev/null || true
  if [ -n "${BACKUP_ALERT_WEBHOOK_URL:-}" ]; then
    curl -fsS -X POST -H "Content-Type: application/json" \
      -d "{\"service\":\"bosla-media-backup\",\"status\":\"FAILED\",\"exitCode\":${exit_code},\"timestamp\":\"${TIMESTAMP}\"}" \
      "${BACKUP_ALERT_WEBHOOK_URL}" >/dev/null 2>&1 || true
  fi
  echo "[bosla-backup-media] FAILED (exit=${exit_code})" >&2
  exit "${exit_code}"
}
trap notify_failure ERR

mkdir -p "${BACKUP_DEST}" "${ARCHIVE_DIR}"
chmod 700 "${ARCHIVE_DIR}"

if command -v rsync >/dev/null 2>&1; then
  rsync -a --delete --exclude="uploads-tmp/" "${MEDIA_ROOT}/" "${BACKUP_DEST}/"
fi

# Build point-in-time portable media archive (sources, hls, attachments, thumbnails) excluding transient uploads-tmp
tar --exclude="uploads-tmp" --exclude=".tmp-*" -czf "${OUT_ARCHIVE}.tmp" -C "${MEDIA_ROOT}" .
gzip -t "${OUT_ARCHIVE}.tmp"
mv -f "${OUT_ARCHIVE}.tmp" "${OUT_ARCHIVE}"
chmod 600 "${OUT_ARCHIVE}"

if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "${OUT_ARCHIVE}" > "${SHA_FILE}"
else
  shasum -a 256 "${OUT_ARCHIVE}" > "${SHA_FILE}"
fi
chmod 600 "${SHA_FILE}"

# Optional offsite replication (S3 / Cloudflare R2 / rclone)
if [ -n "${AWS_S3_BACKUP_BUCKET:-}" ] && command -v aws >/dev/null 2>&1; then
  aws s3 cp "${OUT_ARCHIVE}" "${AWS_S3_BACKUP_BUCKET}/media/$(basename "${OUT_ARCHIVE}")" --sse AES256
  aws s3 cp "${SHA_FILE}" "${AWS_S3_BACKUP_BUCKET}/media/$(basename "${SHA_FILE}")" --sse AES256
fi

if [ -n "${OFFSITE_RCLONE_DEST:-}" ] && command -v rclone >/dev/null 2>&1; then
  rclone copy "${OUT_ARCHIVE}" "${OFFSITE_RCLONE_DEST}/media/"
  rclone copy "${SHA_FILE}" "${OFFSITE_RCLONE_DEST}/media/"
fi

find "${ARCHIVE_DIR}" \( -name "bosla_media_*.tar.gz" -o -name "bosla_media_*.sha256" \) -type f -mtime +"${RETENTION_DAYS}" -delete

echo "[bosla-backup-media] Media synchronized (${BACKUP_DEST}) and archive verified (${OUT_ARCHIVE})"
