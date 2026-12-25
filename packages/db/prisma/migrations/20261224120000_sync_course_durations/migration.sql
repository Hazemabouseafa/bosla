-- Reconcile known video timings only. Preserve manually timed non-video content.
UPDATE "Lesson" l SET "durationSeconds" = v."durationSeconds"
FROM "VideoAsset" v WHERE l."videoAssetId" = v.id AND v."durationSeconds" > 0
AND l."durationSeconds" <> v."durationSeconds";

WITH totals AS (
 SELECT s."courseVersionId" AS id, CEIL(SUM(l."durationSeconds") / 60.0)::integer AS minutes
 FROM "CourseSection" s JOIN "Lesson" l ON l."sectionId" = s.id
 GROUP BY s."courseVersionId" HAVING SUM(l."durationSeconds") > 0
)
UPDATE "CourseVersion" c SET "durationMinutes" = totals.minutes
FROM totals WHERE c.id = totals.id AND c."durationMinutes" <> totals.minutes;
