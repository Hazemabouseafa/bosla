#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/bosla/backups/postgres}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%d_%H%M%SZ)"
TMP_FILE="${BACKUP_DIR}/.bosla_academy_${TIMESTAMP}.sql.gz.tmp"
OUT_FILE="${BACKUP_DIR}/bosla_academy_${TIMESTAMP}.sql.gz"
SHA_FILE="${OUT_FILE}.sha256"

notify_failure() {
  local exit_code=$?
  rm -f "${TMP_FILE}" "${TMP_FILE}.enc" 2>/dev/null || true
  if [ -n "${BACKUP_ALERT_WEBHOOK_URL:-}" ]; then
    curl -fsS -X POST -H "Content-Type: application/json" \
      -d "{\"service\":\"bosla-db-backup\",\"status\":\"FAILED\",\"exitCode\":${exit_code},\"timestamp\":\"${TIMESTAMP}\"}" \
      "${BACKUP_ALERT_WEBHOOK_URL}" >/dev/null 2>&1 || true
  fi
  echo "[bosla-backup-db] FAILED (exit=${exit_code})" >&2
  exit "${exit_code}"
}
trap notify_failure ERR

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

echo "[bosla-backup-db] Starting PostgreSQL logical backup..."
pg_dump "${DATABASE_URL:?DATABASE_URL must be set}" --no-owner --no-privileges | gzip -9 > "${TMP_FILE}"

# Verify gzip stream integrity before committing final artifact
gzip -t "${TMP_FILE}"
mv -f "${TMP_FILE}" "${OUT_FILE}"
chmod 600 "${OUT_FILE}"

if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "${OUT_FILE}" > "${SHA_FILE}"
else
  shasum -a 256 "${OUT_FILE}" > "${SHA_FILE}"
fi
chmod 600 "${SHA_FILE}"

UPLOAD_ARTIFACT="${OUT_FILE}"
if [ -n "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]; then
  ENC_FILE="${OUT_FILE}.enc"
  openssl enc -aes-256-cbc -pbkdf2 -salt -in "${OUT_FILE}" -out "${ENC_FILE}" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
  chmod 600 "${ENC_FILE}"
  UPLOAD_ARTIFACT="${ENC_FILE}"
fi

# Optional offsite encrypted replication (S3 / Cloudflare R2 / rclone)
if [ -n "${AWS_S3_BACKUP_BUCKET:-}" ] && command -v aws >/dev/null 2>&1; then
  aws s3 cp "${UPLOAD_ARTIFACT}" "${AWS_S3_BACKUP_BUCKET}/postgres/$(basename "${UPLOAD_ARTIFACT}")" --sse AES256
  aws s3 cp "${SHA_FILE}" "${AWS_S3_BACKUP_BUCKET}/postgres/$(basename "${SHA_FILE}")" --sse AES256
fi

if [ -n "${OFFSITE_RCLONE_DEST:-}" ] && command -v rclone >/dev/null 2>&1; then
  rclone copy "${UPLOAD_ARTIFACT}" "${OFFSITE_RCLONE_DEST}/postgres/"
  rclone copy "${SHA_FILE}" "${OFFSITE_RCLONE_DEST}/postgres/"
fi

find "${BACKUP_DIR}" \( -name "bosla_academy_*.sql.gz" -o -name "bosla_academy_*.sha256" -o -name "bosla_academy_*.enc" \) -type f -mtime +"${RETENTION_DAYS}" -delete

echo "[bosla-backup-db] Backup verified & stored: ${OUT_FILE} (sha256 written)"
