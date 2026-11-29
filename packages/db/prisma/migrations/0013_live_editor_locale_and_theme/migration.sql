-- 0013_live_editor_locale_and_theme
-- Additive safe migration preserving all existing data:
-- 1. Persistent user UI theme preference (light / dark) synced across sessions & devices
-- 2. Independent per-locale (pageKey, locale) Live Editor revisions, drafts, publishes & rollbacks

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "preferredTheme" TEXT NOT NULL DEFAULT 'light';

ALTER TABLE "SiteLayoutRevision" ADD COLUMN IF NOT EXISTS "locale" TEXT NOT NULL DEFAULT 'ar';

-- Replace legacy single-locale composite indexes with locale-scoped unique & query indexes
DROP INDEX IF EXISTS "SiteLayoutRevision_pageKey_status_versionNumber_idx";
DROP INDEX IF EXISTS "SiteLayoutRevision_pageKey_createdAt_idx";

CREATE UNIQUE INDEX IF NOT EXISTS "SiteLayoutRevision_pageKey_locale_versionNumber_key"
  ON "SiteLayoutRevision"("pageKey", "locale", "versionNumber");

CREATE INDEX IF NOT EXISTS "SiteLayoutRevision_pageKey_locale_status_versionNumber_idx"
  ON "SiteLayoutRevision"("pageKey", "locale", "status", "versionNumber");

CREATE INDEX IF NOT EXISTS "SiteLayoutRevision_pageKey_locale_createdAt_idx"
  ON "SiteLayoutRevision"("pageKey", "locale", "createdAt");

-- Seed initial independent 'en' baseline revisions from existing active 'ar' PUBLISHED & DRAFT revisions
-- ONLY when no 'en' revision exists yet for that pageKey, preserving existing bilingual fields cleanly
-- while decoupling future AR and EN edits forever.
INSERT INTO "SiteLayoutRevision" (
  "id",
  "pageKey",
  "locale",
  "versionNumber",
  "status",
  "config",
  "summaryAr",
  "editedById",
  "editedByName",
  "publishedById",
  "publishedByName",
  "publishedAt",
  "createdAt",
  "updatedAt"
)
SELECT
  CONCAT(r."id", '_en'),
  r."pageKey",
  'en',
  r."versionNumber",
  r."status",
  r."config",
  COALESCE(r."summaryAr", 'Initial independent English baseline'),
  r."editedById",
  r."editedByName",
  r."publishedById",
  r."publishedByName",
  r."publishedAt",
  r."createdAt",
  CURRENT_TIMESTAMP
FROM "SiteLayoutRevision" r
WHERE r."locale" = 'ar'
  AND r."status" IN ('PUBLISHED', 'DRAFT')
  AND NOT EXISTS (
    SELECT 1
    FROM "SiteLayoutRevision" en_r
    WHERE en_r."pageKey" = r."pageKey"
      AND en_r."locale" = 'en'
  )
ON CONFLICT ("pageKey", "locale", "versionNumber") DO NOTHING;
