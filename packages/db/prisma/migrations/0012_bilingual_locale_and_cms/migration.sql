-- 0012_bilingual_locale_and_cms
-- Additive safe migration preserving all existing data:
-- 1. User preferredLocale + bilingual instructor profile fields
-- 2. Bilingual optional English columns across Catalog, Programs, Events, CMS, Notifications, and Careers

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "preferredLocale" TEXT NOT NULL DEFAULT 'ar';
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "headlineEn" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "bioEn" TEXT;

ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "nameEn" TEXT;
ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "descriptionEn" TEXT;

ALTER TABLE "CourseVersion" ADD COLUMN IF NOT EXISTS "titleEn" TEXT;
ALTER TABLE "CourseVersion" ADD COLUMN IF NOT EXISTS "subtitleEn" TEXT;
ALTER TABLE "CourseVersion" ADD COLUMN IF NOT EXISTS "descriptionEn" TEXT;
ALTER TABLE "CourseVersion" ADD COLUMN IF NOT EXISTS "learningObjectivesEn" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "CourseVersion" ADD COLUMN IF NOT EXISTS "requirementsEn" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "CourseSection" ADD COLUMN IF NOT EXISTS "titleEn" TEXT;
ALTER TABLE "CourseSection" ADD COLUMN IF NOT EXISTS "descriptionEn" TEXT;

ALTER TABLE "Lesson" ADD COLUMN IF NOT EXISTS "titleEn" TEXT;
ALTER TABLE "Lesson" ADD COLUMN IF NOT EXISTS "descriptionEn" TEXT;
ALTER TABLE "Lesson" ADD COLUMN IF NOT EXISTS "articleContentEn" TEXT;

ALTER TABLE "LearningPath" ADD COLUMN IF NOT EXISTS "titleEn" TEXT;
ALTER TABLE "LearningPath" ADD COLUMN IF NOT EXISTS "subtitleEn" TEXT;
ALTER TABLE "LearningPath" ADD COLUMN IF NOT EXISTS "descriptionEn" TEXT;
ALTER TABLE "LearningPath" ADD COLUMN IF NOT EXISTS "learningObjectivesEn" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "Diploma" ADD COLUMN IF NOT EXISTS "titleEn" TEXT;
ALTER TABLE "Diploma" ADD COLUMN IF NOT EXISTS "subtitleEn" TEXT;
ALTER TABLE "Diploma" ADD COLUMN IF NOT EXISTS "descriptionEn" TEXT;

ALTER TABLE "MembershipPlan" ADD COLUMN IF NOT EXISTS "nameEn" TEXT;
ALTER TABLE "MembershipPlan" ADD COLUMN IF NOT EXISTS "descriptionEn" TEXT;
ALTER TABLE "MembershipPlan" ADD COLUMN IF NOT EXISTS "discountLabelEn" TEXT;

ALTER TABLE "OfflineEvent" ADD COLUMN IF NOT EXISTS "titleEn" TEXT;
ALTER TABLE "OfflineEvent" ADD COLUMN IF NOT EXISTS "subtitleEn" TEXT;
ALTER TABLE "OfflineEvent" ADD COLUMN IF NOT EXISTS "descriptionEn" TEXT;
ALTER TABLE "OfflineEvent" ADD COLUMN IF NOT EXISTS "categoryLabelEn" TEXT;
ALTER TABLE "OfflineEvent" ADD COLUMN IF NOT EXISTS "cityEn" TEXT;
ALTER TABLE "OfflineEvent" ADD COLUMN IF NOT EXISTS "venueNameEn" TEXT;
ALTER TABLE "OfflineEvent" ADD COLUMN IF NOT EXISTS "venueAddressEn" TEXT;
ALTER TABLE "OfflineEvent" ADD COLUMN IF NOT EXISTS "speakerNameEn" TEXT;

ALTER TABLE "CmsPage" ADD COLUMN IF NOT EXISTS "titleEn" TEXT;
ALTER TABLE "CmsPage" ADD COLUMN IF NOT EXISTS "seoTitleEn" TEXT;
ALTER TABLE "CmsPage" ADD COLUMN IF NOT EXISTS "seoDescriptionEn" TEXT;

ALTER TABLE "CmsTestimonial" ADD COLUMN IF NOT EXISTS "studentNameEn" TEXT;
ALTER TABLE "CmsTestimonial" ADD COLUMN IF NOT EXISTS "roleTitleEn" TEXT;
ALTER TABLE "CmsTestimonial" ADD COLUMN IF NOT EXISTS "companyEn" TEXT;
ALTER TABLE "CmsTestimonial" ADD COLUMN IF NOT EXISTS "quoteEn" TEXT;

ALTER TABLE "CmsPartner" ADD COLUMN IF NOT EXISTS "nameEn" TEXT;
ALTER TABLE "CmsPartner" ADD COLUMN IF NOT EXISTS "descriptionEn" TEXT;

ALTER TABLE "CmsFaq" ADD COLUMN IF NOT EXISTS "questionEn" TEXT;
ALTER TABLE "CmsFaq" ADD COLUMN IF NOT EXISTS "answerEn" TEXT;
ALTER TABLE "CmsFaq" ADD COLUMN IF NOT EXISTS "categoryEn" TEXT;

ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "titleEn" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "bodyEn" TEXT;

ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "titleEn" TEXT;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "departmentEn" TEXT;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "locationEn" TEXT;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "employmentTypeEn" TEXT;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "summaryEn" TEXT;
