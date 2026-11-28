# قائمة التحقق التنفيذية قبل الإطلاق — BOSLA Academy
**Launch Readiness & Remediation Execution Checklist (Go / No-Go Gate)**

- **الحالة الحالية:** 🔴 **NO-GO (`NOT READY`)**
- **المصدر:** `feat/navy-inline-live-editor` (`6658954e5df79ed2194b93e5a6d68a90d943b6d9`)

---

## المرحلة الأولى: إغلاق الثغرات الحرجة ومانعات الأمان (P0 — حتمية قبل أي إطلاق)

- [ ] **P0-1 (`AUD-SEC-01/02/05`):** تشديد ملكية `instructorId` + `courseId` على جميع مسارات `InstructorService` (`updateDraftLesson`, `deleteDraftLesson`, `reorderDraftLessons`, ربط `videoAssetId`) وجميع نقاط `LmsAdvancedService` (الحضور، بنك الأسئلة، التصحيح اليدوي للواجبات والاختبارات).
- [ ] **P0-2 (`AUD-SEC-03`):** منع `OrganizationsService.bulkEnrollMembers` من إنشاء `DirectPurchase(amountCents: 0)`؛ قصره على وجود `OrganizationContract` نشط يغطي الكورس وضمن حد المقاعد (`seatLimit`)، واشتراط قبول العضو قبل ربطه.
- [ ] **P0-3 (`AUD-SEC-04`):** توحيد `providerKey` ومفتاح التشفير بين `LiveEditorAndPaymobService` (`PAYMOB`) و`PaymobClient` (`paymob`) لكي تعمل مفاتيح Paymob المحفوظة من لوحة الأدمن فعلياً.
- [ ] **P0-4 (`AUD-SEC-08/09`):** تحديث `evaluateCourseAccess` لمنح صاحب `DirectPurchase` النشط حق الوصول حتى عند إيقاف نشر الكورس؛ ومنع `AdminService.deleteCourse` من الحذف عند وجود مشتريات أو طلبات أو عمولات.
- [ ] **P0-5 (`AUD-SEC-06/07`):**
  - منع `saveLessonProgress` من إنشاء `CourseEnrollment` لدروس المعاينة المجانية وحماية `manualMeetingUrl` للمشتركين فقط.
  - التحقق من سجل المشاهدة الفعلي (`VideoWatchEvent`) قبل تعليم الدرس مكتملاً.
  - اشتراط التسجيل الفعلي في `submitProgramInstructorReview`.
- [ ] **P0-6 (`AUD-SEC-10`):** فصل `publicCrmLeadSchema` لمسار `/crm/public/leads` وإجبار `pipelineStageKey = 'NEW'` وإزالة `existingLeadId`/`existingLeadName` من الرد العام.
- [ ] **P0-7 (`AUD-SEC-13` + الأسرار + الترويسات + `zod`):**
  - جعل `SessionAuthGuard` يرفض الجلسة عند `lockedUntil > now` وعدم مسح القفل تلقائياً عبر Passkey إلا بسياسة صريحة.
  - منع الإقلاع في `NODE_ENV=production` عند غياب أو ضعف `SESSION_SECRET`, `RECOVERY_CODE_PEPPER`, `PLAYBACK_TOKEN_SECRET`, ومفتاح Paymob، وإلزام `COOKIE_SECURE=true`.
  - إضافة ترويسات الأمان في `next.config.ts` وتفعيل `CSP` وتعطيل Swagger `/api-docs` في الإنتاج.
  - ترقية `zod` لإغلاق `GHSA-mrhx-c7xc-m3w5` (`CWE-770`).

---

## المرحلة الثانية: إصلاح البوابة الإدارية والفيديو والتشغيل (P1 — قبل تفعيل الخادم الحي)

- [ ] **P1-1 (`AUD-OPS-01`):** جعل `GET /api/v1/health` يُرجع **HTTP `503`** عند تعطل PostgreSQL أو Redis.
- [ ] **P1-2 (تقطيع الفيديو في الحاويات):** نقل إعادة التقطيع `retranscodeVideoAsset` من عملية الـ API إلى طابور BullMQ داخل `Worker` (حيث يتوفر `ffmpeg`) وإضافة `jobId` لمنع التكرار + فحص Magic Bytes عند رفع الفيديو والمرفقات.
- [ ] **P1-3 (`AUD-SEC-12` وRBAC):** مواءمة `@Roles(...)` أو التحقق بالصلاحيات في `AdminController` ليمارس `ACADEMY_MANAGER` صلاحياته المقررة، وسماح `SUPER_ADMIN` في `/api/revalidate`، وإضافة `apps/web/src/middleware.ts` لمنع بقاء غير المصرح لهم في صفحات `/admin/*` و`/instructor/*`، وضبط اختصارات `SUPPORT`.
- [ ] **P1-4 (المعايير والمجتمع CMS):** قفل سباقات إصدار شهادة الدبلومة (`pg_advisory_xact_lock`)، واشتراط الإكمال لـ `requestCompetencyCertificate`، وإغلاق `GET /community/subscribers/questions` على المشتركين فقط (`AUD-SEC-11`)، وتوصيل `cmsPage.bodyAr` لصفحات `/about` و`/privacy` و`/terms`.
- [ ] **P1-5 (الحد من التقييد المفرط على الفيديو وتشغيل Next Standalone):** استثناء/توسيع `Throttler` لمقاطع HLS `.ts` والتأكد من إقلاع `apps/web` بـ `node .next/standalone/server.js`.

---

## المرحلة الثالثة: الجاهزية السحابية والتحقق النهائي (P2 — بوابة الإطلاق النهائي)

- [ ] **P2-1 (البنية والنسخ الاحتياطي وCI):**
  - إنشاء `.github/workflows/` لتشغيل `typecheck` + `test:unit` + `test:integration` قبل النشر.
  - جدولة `backup-db.sh` و`backup-media.sh` يومياً عبر `cron` مع رفع مشفر لنسخ القاعدة والوسائط إلى تخزين خارجي (مثل S3/R2)، وتفعيل حدود الذاكرة وتدوير السجلات على VPS (`2.41 GB RAM`).
- [ ] **P2-2 (حسم قرارات العميل واختبار التكاملات الخارجية):**
  - استلام وإدخال مفاتيح `Paymob Live` وإجراء عملية دفع حقيقية بـ `1 ج.م` + Webhook + استرداد تجريبي في البيئة الإنتاجية.
  - إعداد والتحقق من `SMTP` الفعلي + سجلات `SPF/DKIM/DMARC` وإجراء اختبار إرسال فعلي لرسائل التحقق واستعادة الحساب.
  - التحقق من شهادة SSL/TLS الحية على الدومين عبر Nginx/Coolify (`Cookie Secure`, `HSTS`).
- [ ] **P2-3 (إعادة بناء وتحديث E2E):**
  - تحديث الـ `12` اختبار Playwright المتعطل بسبب تغير محددات `/admin/*` و`/instructor/videos` وزر الشركاء، وإعادة تشغيل كامل المجموعة (`20/20 PASS`) بالإضافة إلى إعادة تشغيل `launch-audit-poc.integration.test.ts` بعد إغلاق الثغرات لتثبيت تحوّل كل إثبات ثغرة إلى رفض آمن (`400`/`403`/`404`).

---

## توقيع القرار (`Go / No-Go Criteria`)

يُسمح بتحويل المنصة إلى `GO (READY)` **فقط** عندما تتحقق البنود:
1. إغلاق `100%` من بنود **P0** و**P1** وإعادة إثبات ذلك باجتياز اختبارات التكامل والـ PoC المعدلة.
2. نجاح `20/20` اختبار Playwright E2E على الـ Build الإنتاجي المحدّث.
3. إتمام **P2-2** (Paymob Live اختباري + SMTP فعلي + TLS حي) وتفعيل النسخ الاحتياطي عن بُعد في **P2-1**.
