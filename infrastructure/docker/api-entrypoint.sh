#!/usr/bin/env sh
set -eu

MEDIA_DIR="${MEDIA_ROOT:-/var/bosla/media}"
SECRETS_DIR="${BOSLA_SECRETS_DIR:-/var/bosla/secrets}"

mkdir -p \
  "${MEDIA_DIR}/uploads-tmp" \
  "${MEDIA_DIR}/sources" \
  "${MEDIA_DIR}/hls" \
  "${MEDIA_DIR}/attachments" \
  "${MEDIA_DIR}/thumbnails" \
  "${MEDIA_DIR}/captions" \
  "${MEDIA_DIR}/private-cvs" \
  "${SECRETS_DIR}"

chmod 700 "${SECRETS_DIR}"

if [ "$(id -u)" = "0" ]; then
  if [ "$(stat -c '%u' "${MEDIA_DIR}" 2>/dev/null || echo 0)" != "1000" ]; then
    chown -R node:node "${MEDIA_DIR}"
  fi
  chown -R node:node "${SECRETS_DIR}"

  RESOLVED_SECRET_EXPORTS="$(gosu node node /usr/local/bin/bosla-ensure-runtime-secrets.cjs)"
  eval "${RESOLVED_SECRET_EXPORTS}"

  if [ "${SKIP_DB_MIGRATIONS:-false}" != "true" ] && [ "$#" -eq 0 ]; then
    echo "[bosla-api] Running Prisma migrations (migrate deploy)..."
    gosu node node ./node_modules/prisma/build/index.js migrate deploy --schema=packages/db/prisma/schema.prisma
  fi

  if [ "${AUTO_SEED_ON_EMPTY:-false}" = "true" ] && [ "${NODE_ENV:-production}" != "production" ] && [ "$#" -eq 0 ]; then
    echo "[bosla-api] Checking initial dev seed state..."
    gosu node node packages/db/scripts/ensure-seeded.cjs
  fi

  if [ "$#" -gt 0 ]; then
    exec gosu node "$@"
  fi

  echo "[bosla-api] Starting NestJS API as non-root user (node)..."
  exec gosu node node apps/api/dist/main.js
fi

RESOLVED_SECRET_EXPORTS="$(node /usr/local/bin/bosla-ensure-runtime-secrets.cjs)"
eval "${RESOLVED_SECRET_EXPORTS}"

if [ "${SKIP_DB_MIGRATIONS:-false}" != "true" ] && [ "$#" -eq 0 ]; then
  echo "[bosla-api] Running Prisma migrations (migrate deploy)..."
  node ./node_modules/prisma/build/index.js migrate deploy --schema=packages/db/prisma/schema.prisma
fi

if [ "${AUTO_SEED_ON_EMPTY:-false}" = "true" ] && [ "${NODE_ENV:-production}" != "production" ] && [ "$#" -eq 0 ]; then
  echo "[bosla-api] Checking initial dev seed state..."
  node packages/db/scripts/ensure-seeded.cjs
fi

if [ "$#" -gt 0 ]; then
  exec "$@"
fi

echo "[bosla-api] Starting NestJS API..."
exec node apps/api/dist/main.js
