#!/usr/bin/env bash
set -euo pipefail

# Isolated verification script for PostgreSQL dump/restore + Media/HLS tarball restore & SHA-256 checks.
# Never modifies live/production databases or live media directories.

POSTGRES_BACKUP_FILE="${1:-}"
MEDIA_ARCHIVE_FILE="${2:-}"
ADMIN_DB_URL="${VERIFY_ADMIN_DATABASE_URL:-${DATABASE_URL:-}}"
if [[ -z "$POSTGRES_BACKUP_FILE" && -z "$MEDIA_ARCHIVE_FILE" ]]; then
  echo "Provide a PostgreSQL dump or media archive" >&2
  exit 2
fi
for artifact in "$POSTGRES_BACKUP_FILE" "$MEDIA_ARCHIVE_FILE"; do
  [[ -n "$artifact" ]] || continue
  if [[ ! -f "$artifact" || ! -s "$artifact" ]]; then
    echo "Backup file missing or empty: $artifact" >&2
    exit 2
  fi
  gzip -t -- "$artifact"
  # Check the supplied file even if the original backup path no longer exists.
  if [[ -f "$artifact.sha256" ]]; then
    expected="$(awk 'NR == 1 { print $1 }' "$artifact.sha256")"
    [[ "$expected" =~ ^[[:xdigit:]]{64}$ ]] || { echo "Invalid checksum" >&2; exit 1; }
    actual="$(sha256sum < "$artifact")"
    [[ "${actual%% *}" == "$expected" ]] || { echo "Checksum mismatch" >&2; exit 1; }
  fi
done

VERIFY_DB_NAME="bosla_restore_verify_$(date +%s)_${BASHPID}_${RANDOM}"
created=false
TMP_MEDIA_RESTORE="$(mktemp -d)"

cleanup() {
  rm -rf "${TMP_MEDIA_RESTORE}" 2>/dev/null || true
  if [[ "$created" == true ]]; then
    psql "${ADMIN_DB_URL}" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"${VERIFY_DB_NAME}\";" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

if [ -n "${POSTGRES_BACKUP_FILE}" ]; then
  : "${ADMIN_DB_URL:?Set VERIFY_ADMIN_DATABASE_URL or DATABASE_URL for DB restore check}"
  psql "${ADMIN_DB_URL}" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${VERIFY_DB_NAME}\";"
  created=true
  RESTORE_DB_URL="$(node -e "const u = new URL(process.argv[1]); u.pathname='/${VERIFY_DB_NAME}'; console.log(u.toString());" "${ADMIN_DB_URL}")"
  gzip -dc "${POSTGRES_BACKUP_FILE}" | psql "${RESTORE_DB_URL}" -v ON_ERROR_STOP=1 >/dev/null
  USERS_CNT="$(psql "${RESTORE_DB_URL}" -tAc 'SELECT COUNT(*) FROM "User";')"
  echo "[bosla-verify-restore] PostgreSQL restore verified cleanly (${VERIFY_DB_NAME}, users=${USERS_CNT})"
fi

if [ -n "${MEDIA_ARCHIVE_FILE}" ]; then
  tar -xzf "${MEDIA_ARCHIVE_FILE}" -C "${TMP_MEDIA_RESTORE}"
  RESTORED_FILES="$(find "${TMP_MEDIA_RESTORE}" -type f | wc -l | tr -d ' ')"
  (( RESTORED_FILES > 0 )) || { echo "Media archive contains no files" >&2; exit 1; }
  echo "[bosla-verify-restore] Media/HLS archive restore verified cleanly (files=${RESTORED_FILES})"
fi
