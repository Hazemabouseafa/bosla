#!/usr/bin/env bash
set -euo pipefail

# Isolated verification script for PostgreSQL dump/restore + Media/HLS tarball restore & SHA-256 checks.
# Never modifies live/production databases or live media directories.

POSTGRES_BACKUP_FILE="${1:-}"
MEDIA_ARCHIVE_FILE="${2:-}"
ADMIN_DB_URL="${VERIFY_ADMIN_DATABASE_URL:-${DATABASE_URL:-}}"
VERIFY_DB_NAME="bosla_restore_verify_$(date +%s)"
TMP_MEDIA_RESTORE="$(mktemp -d)"

cleanup() {
  rm -rf "${TMP_MEDIA_RESTORE}" 2>/dev/null || true
  if [ -n "${ADMIN_DB_URL}" ]; then
    psql "${ADMIN_DB_URL}" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"${VERIFY_DB_NAME}\";" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

if [ -n "${POSTGRES_BACKUP_FILE}" ] && [ -f "${POSTGRES_BACKUP_FILE}" ]; then
  : "${ADMIN_DB_URL:?Set VERIFY_ADMIN_DATABASE_URL or DATABASE_URL for DB restore check}"
  gzip -t "${POSTGRES_BACKUP_FILE}"
  if [ -f "${POSTGRES_BACKUP_FILE}.sha256" ]; then
    sha256sum -c "${POSTGRES_BACKUP_FILE}.sha256"
  fi
  psql "${ADMIN_DB_URL}" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${VERIFY_DB_NAME}\";"
  RESTORE_DB_URL="$(node -e "const u = new URL(process.argv[1]); u.pathname='/${VERIFY_DB_NAME}'; console.log(u.toString());" "${ADMIN_DB_URL}")"
  gzip -dc "${POSTGRES_BACKUP_FILE}" | psql "${RESTORE_DB_URL}" -v ON_ERROR_STOP=1 >/dev/null
  USERS_CNT="$(psql "${RESTORE_DB_URL}" -tAc 'SELECT COUNT(*) FROM "User";')"
  echo "[bosla-verify-restore] PostgreSQL restore verified cleanly (${VERIFY_DB_NAME}, users=${USERS_CNT})"
fi

if [ -n "${MEDIA_ARCHIVE_FILE}" ] && [ -f "${MEDIA_ARCHIVE_FILE}" ]; then
  gzip -t "${MEDIA_ARCHIVE_FILE}"
  if [ -f "${MEDIA_ARCHIVE_FILE}.sha256" ]; then
    sha256sum -c "${MEDIA_ARCHIVE_FILE}.sha256"
  fi
  tar -xzf "${MEDIA_ARCHIVE_FILE}" -C "${TMP_MEDIA_RESTORE}"
  RESTORED_FILES="$(find "${TMP_MEDIA_RESTORE}" -type f | wc -l | tr -d ' ')"
  echo "[bosla-verify-restore] Media/HLS archive restore verified cleanly (files=${RESTORED_FILES})"
fi
