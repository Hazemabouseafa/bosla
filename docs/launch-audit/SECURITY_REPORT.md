# تقرير مراجعة الأمان والامتثال — منصة BOSLA Academy
**Security & OWASP ASVS L2 Audit Report**

- **تاريخ التقرير:** 2026-11-28
- **المرجع المصدري:** الفرع `feat/navy-inline-live-editor` — نقطة الفحص `6658954e5df79ed2194b93e5a6d68a90d943b6d9` (`checkpoint-pre-launch-audit`)
- **المعيار المرجعي:** OWASP ASVS v4.0.3 (المستوى الثاني Level 2)
- **بيئة التنفيذ:** بيئة معزولة محلية (`EmbeddedPostgreSQL` + `FFmpeg/FFprobe` + `Next.js` Production Build `65` مساراً + `Chromium Playwright`) دون لمس الإنتاج أو بوابة Paymob الحية أو البريد الفعلي.
- **حكم الجاهزية الأمنية:** **غير جاهز للإطلاق (`NOT READY`)** — تم إثبات ثغرات حرجة ومؤثرة بالاستغلال الفعلي المعزول (`PoC`) قبل الإطلاق.

---

## 1. ملخص تنفيذي وحصيلة الفحص

| التصنيف | العدد المؤكد | أبرز الأمثلة |
|---|---|---|
| **Critical / حرج** | 3 | كسر عزل المدربين IDOR على الدروس والفيديو ومهام LMS (`AUD-SEC-01`, `AUD-SEC-02`, `AUD-SEC-05`)، ومنح B2B دورات مدفوعة مجاناً دون عقد (`AUD-SEC-03`) |
| **High / مرتفع** | 6 | تعارض تخزين مفاتيح Paymob (`AUD-SEC-04`)، تسريب بيانات CRM وحقن المراحل (`AUD-SEC-10`)، قفل المشتري الدافع/حذف مشترياته (`AUD-SEC-08`, `AUD-SEC-09`)، استمرار الجلسة النشطة مع القفل (`AUD-SEC-13`)، استغلال المعاينة المجانية والإكمال الصوري (`AUD-SEC-06`, `AUD-SEC-07`)، غياب فرض أسرار الإنتاج والـ HTTP Security Headers في Next.js |
| **Medium / متوسط** | 6 | حظر `ACADEMY_MANAGER` من `/admin/*` بـ 403 (`AUD-SEC-12`)، رفض `SUPER_ADMIN` في `/api/revalidate`، قراءة مجتمع المشتركين دون تسجيل (`AUD-SEC-11`)، قبول بايتات نصية كفيديو وملفات `.html` كمرفقات (`AUD-SEC-14`)، ثغرة `zod` runtime DoS (`GHSA-mrhx-c7xc-m3w5`)، OAuth `state` بدون ربط كوكي/nonce أحادي الاستخدام |
| **Low / ملاحظات تشغيلية** | 3 | مقارنة غير ثابتة التوقيت لرمز CSRF مع `opt-in` فقط، إتاحة Swagger `/api-docs` دون بوابة بيئة في `main.ts`، عودة `/health` برمز `200` عند سقوط قاعدة البيانات (`AUD-OPS-01`) |
| **False Positives / مخاطر منفيّة بالفحص** | 4 | انظر القسم (4) أدناه |

---

## 2. مصفوفة الامتثال لـ OWASP ASVS v4.0.3 — Level 2

> ملاحظة: بعض متطلبات البنية التحتية السحابية الفعلية (TLS الحي على الدومين، مفاتيح Paymob الحية، SMTP الفعلي) مُصنّفة `NOT TESTED (Blocked Scope)` لعدم السماح بفحص الخادم الحي أو الأطراف الخارجية.

| معرف ASVS v4.0.3 | المتطلب (مختصر) | الحالة | الدليل / الملف المرجعي |
|---|---|---|---|
| **V1.2.1 / V1.4.1** | اتساق بوابة التحكم بالوصول على الخادم (Trusted Enforcement) | **FAIL** | عدم تطابق `DEFAULT_ROLE_PERMISSIONS` (`ACADEMY_MANAGER` في `packages/shared/src/rbac.ts`) مع `AdminController` (`@Roles('ADMIN')` -> `AUD-SEC-12`) وغياب `apps/web/src/middleware.ts` |
| **V2.1.5 / V2.4.1** | تجزئة كلمات المرور بخوارزمية قوية ومقاومة للتخمين | **PASS** | `Argon2id` (`memoryCost: 65536`, `timeCost: 3`) في `apps/api/src/modules/auth/auth.service.ts:549` |
| **V2.2.1 / V2.2.2** | الحماية ضد هجمات القوة الغاشمة وإيقاف الحساب عند القفل | **FAIL** | `loginWithPhone` يقفل `lockedUntil` بعد 5 محاولات فاشلة، لكن `SessionAuthGuard` في `apps/api/src/core/guards.ts:54` لا يفحص `lockedUntil` للجلسات القائمة (`AUD-SEC-13`)، كما أن تسجيل الدخول بـ Passkey (`auth.service.ts:988`) يزيل القفل (`LOCKED -> ACTIVE`) |
| **V2.8.1 / V2.8.4** | المصادقة متعددة العوامل / المفاتيح الفيزيائية (FIDO2 WebAuthn) وأكواد الاسترداد | **PASS** | تم التحقق منها فعلياً في Playwright (`bosla.spec.ts` Test 2) + تخزين hashed لرموز الاسترداد أحادية الاستخدام |
| **V2.10.4** | أمان تدفقات OAuth (`state`، منع الاستيلاء على الحساب بالبريد غير الموثق) | **PARTIAL** | منع `email_verified=false` ومنع دمج بريد قائم دون إعادة مصادقة نجح في integration tests (`platform-expansion`), لكن `auth.service.ts:242` يعتمد على `state` بلا كوكي/nonce أحادي الاستخدام ومقترن بسلسلة احتياطية ثابتة `'bosla-oauth-state-secret-2026'` |
| **V3.2.1 / V3.2.3** | عشوائية وتخزين معرفات الجلسة والأسرار التشفيرية | **FAIL** | `hashSessionToken` (`apps/api/src/core/guards.ts:26`) ومفتاح التشفير في `LiveEditorAndPaymobService` يستخدمان سلاسل تطوير احتياطية ثابتة عند غياب متغيرات البيئة؛ ولا يوجد فحص إجباري في `packages/config/src/index.ts` يمنع التشغيل الإنتاجي بالقيم الافتراضية |
| **V3.4.1 / V3.4.2 / V3.4.3** | خصائص كوكيز الجلسة (`HttpOnly`, `Secure`, `SameSite`) | **PARTIAL** | `isRequestHttps` (`apps/api/src/core/http-security.helper.ts`) تفحص `COOKIE_SECURE` و`x-forwarded-proto`؛ ولكن `.env.example` و`packages/config/src/index.ts:13-16` يضبطان الافتراضي على `false` دون قفل إجباري لـ `COOKIE_SECURE=true` في `NODE_ENV=production` |
| **V3.5.3** | إبطال الجلسات عند تغيير كلمة المرور أو قفل الحساب | **PARTIAL** | تغيير كلمة المرور الإداري يبطل الجلسات، لكن قفل الحساب التلقائي (`lockedUntil`) لا يعطل `SessionAuthGuard` (`AUD-SEC-13`) |
| **V4.1.1 / V4.1.3** | تطبيق التحقق من الصلاحيات على مستوى كل endpoint وفرض مبدأ أقل صلاحية | **FAIL** | غياب فحص الصلاحية على `GET /community/subscribers/questions` (`AUD-SEC-11`), وتعارض `@Roles('ADMIN')` مع `ACADEMY_MANAGER` (`AUD-SEC-12`), ورفض `SUPER_ADMIN` في `apps/web/src/app/api/revalidate/route.ts` |
| **V4.2.1 / V4.2.2** | منع الوصول المباشر للكائنات غير المصرح بها (IDOR / BOLA) والـ CSRF | **FAIL** | كوارث IDOR مؤكدة في `InstructorService` و`LmsAdvancedService` (`AUD-SEC-01`, `AUD-SEC-02`, `AUD-SEC-05`) و`OrganizationsService` (`AUD-SEC-03`). كما أن `CsrfGuard` (`apps/api/src/core/guards.ts`) اختياري (opt-in) بمقارنة `!==` غير ثابتة التوقيت |
| **V4.3.2** | حماية حدود الأدوار الوظيفية وتقييد التسجيل/التقييمات/العقود | **FAIL** | ثغرة `bulkEnrollMembers` (`AUD-SEC-03`), و`submitProgramInstructorReview` بدون تسجيل (`AUD-SEC-06`), وإلغاء النشر/الحذف المدمّر لمشتريات الدافعين (`AUD-SEC-08`, `AUD-SEC-09`) |
| **V5.1.1 / V5.1.3 / V5.1.4** | تقييد الحقول المسموح بإدخالها عبر schemas لكل endpoint (Mass Assignment Prevention) | **FAIL** | `/crm/public/leads` يستخدم `crmLeadCreateSchema` الكامل مما يسمح بضبط `pipelineStageKey: "WON"` و`leadScore` (`AUD-SEC-10`) |
| **V5.2.1** | تنظيف المدخلات من XSS في المحتوى المحرر | **PASS (for Live Editor)** | تم التحقق في `ux-live-editor-paymob.integration.test.ts` (Slice 2)؛ وملفات المرفقات تُقدَّم مع `Content-Disposition: attachment` و`X-Content-Type-Options: nosniff` |
| **V6.2.1 / V6.4.1** | إدارة المفاتيح وتشفير أسرار البوابات المخزنة في قاعدة البيانات | **FAIL** | اختلال كامل بين `LiveEditorAndPaymobService` (`providerKey: 'PAYMOB'`, مفتاح `PAYMOB_CONFIG_ENCRYPTION_KEY`) و`PaymobClient` (`providerKey: 'paymob'`, مفتاح `PAYMENT_GATEWAY_ENCRYPTION_KEY`) أدى لفشل قراءة الإعدادات (`AUD-SEC-04`) |
| **V7.1.3 / V7.4.1** | عدم تسريب معلومات حساسة أو PII في رسائل الخطأ/الردود العامة | **FAIL** | `/crm/public/leads` يكشف `existingLeadId` و`existingLeadName` للمهاجم غير المسجل عند تطابق الهاتف/البريد (`AUD-SEC-10`) |
| **V12.1.1 / V12.3.1 / V12.5.1** | التحقق من نوع الملف الحقيقي (Magic Bytes) وتأمين تنزيل الملفات | **PARTIAL** | رفع صور الغلاف يفحص Magic Bytes (`400` عند التزوير) وتنزيل المرفقات يفرض `attachment` و`nosniff`؛ لكن رفع الفيديو يقبل ملف نصي كـ `.mp4`، والمرفقات تقبل `.html` (`AUD-SEC-14`) |
| **V13.1.1 / V13.2.2** | تقييد مستهلكات الـ API والتوثيق في الإنتاج | **PARTIAL** | Swagger UI (`/api-docs`) مفتوح دون تقييد `NODE_ENV !== 'production'` في `apps/api/src/main.ts` |
| **V14.2.1** | خلو الاعتماديات (Dependencies) من ثغرات معروفة عالية/حرجة في الإنتاج | **FAIL** | ثغرة `high` مباشرة في `zod` (تشغيلية في الإنتاج `GHSA-mrhx-c7xc-m3w5` — CWE-770 Memory Exhaustion) ضمن `17` ثغرة في `npm audit` |
| **V14.4.1 / V14.4.3 / V14.4.4** | ترويسات الأمان HTTP (`CSP`, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `HSTS`) | **FAIL** | خادم API يعطل `contentSecurityPolicy` (`helmet({ contentSecurityPolicy: false })`), وخادم Next.js (`next.config.ts`) لا يضبط أياً من الترويسات الأمنية الخمس (`web-ux-perf-audit.json` كلها `null`) |
| **Live Infra (TLS / Live Paymob / Live Mail)** | شهادات الدومين، بريد الإنتاج، مفاتيح الإنتاج الحقيقية | **NOT TESTED** | خارج نطاق بيئة المراجعة المحلية (Blocked Scope per Instructions) |

---

## 3. تفاصيل الثغرات والأعطال المؤكدة (PoC & Code Verified)

> جميع الاختبارات التالية نُفذت فعلياً في `apps/api/test/launch-audit-poc.integration.test.ts` مع تنظيف وتأمين المخرجات في `docs/launch-audit/evidence/active-audit-poc-results.json`.

### [CRITICAL] `AUD-SEC-01` — تعديل وحذف دروس أي مدرب عبر IDOR
- **ASVS Ref:** V4.2.1, V4.1.1
- **Preconditions:** حساب أي مستخدم يملك دور `INSTRUCTOR` ومسجل له دورة يملكها.
- **Root Cause:** في `apps/api/src/modules/instructor/instructor.service.ts` (`updateDraftLesson`, `deleteDraftLesson`, `reorderDraftLessons`)، يتم تحديث أو حذف `Lesson` عبر `lessonId` أو `sectionId` دون التحقق من انتماء السجل لدورة يملكها المدرب الحالي (`course.instructorId === user.id`).
- **Safe Repro & Observed Output:**
  1. المدرب B (المهاجم) يمتلك Course B، والمدرب A يمتلك Course A ودرساً داخله.
  2. يرسل المدرب B طلبي `PATCH` و`DELETE` لمسار إدارة دروس دورته B مع تمرير `lessonId` الخاص بالمدرب A.
  3. **النتيجة الفعلية (`active-audit-poc-results.json`):** `updateHttpStatus: 200`، تم تعديل عنوان درس المدرب A في قاعدة البيانات إلى `"تم اختراق وتعديل درس المدرب الأول عبر IDOR"`، ثم `deleteHttpStatus: 200` و`existsInDbAfterDelete: false`.
- **Impact:** يستطيع أي مدرب تخريب أو مسح مناهج جميع المدربين الآخرين على المنصة.
- **Recommended Fix:** إقران جميع استعلامات `lesson` و`courseSection` بشرط `{ id: lessonId, section: { courseVersion: { course: { id: courseId, instructorId: actorId } } } }` قبل أي تعديل أو حذف.

### [CRITICAL] `AUD-SEC-02` — ربط أصول فيديو خاصة بمدرب آخر داخل دروس المهاجم (IDOR)
- **ASVS Ref:** V4.2.1, V4.2.2
- **Root Cause:** `addDraftLesson` و`updateDraftLesson` و`attachVideo` في `instructor.service.ts` لا يتحققون من أن `videoAssetId` مملوك لنفس المدرب (`videoAsset.instructorId === actorId`) أو معتمد للمشاركة.
- **Observed Output:** المدرب B ربط `victimVideoAssetId` (`cmx0dqlza000yuo0w94cknsjr`) بدورته بنجاح (`attachedVideoAssetId === victimVideoAssetId`).
- **Impact:** سرقة المحتوى المرئي المدفوع/الخاص بالمدربين الآخرين أو الإدارة وعرضه تحت دورة المهاجم.
- **Recommended Fix:** التحقق من ملكية `VideoAsset` (`instructorId === actorId` ما لم يكن الدور `ADMIN`/`SUPER_ADMIN`).

### [CRITICAL] `AUD-SEC-05` — تصعيد أفقي في صلاحيات LMS (الحضور + بنك الأسئلة + التصحيح اليدوي)
- **ASVS Ref:** V4.1.1, V4.2.1
- **Root Cause:** دوال `LmsAdvancedService` (`getSessionAttendance`, `markSessionAttendance`, `listQuestionBank`, `createQuestionBankItem`, `manualGradeQuizAttempt`, `listAssignmentSubmissions`, `gradeAssignmentSubmission` في `apps/api/src/modules/lms-advanced/lms-advanced.service.ts`) لا تفرض قيد ملكية `course.instructorId` عندما يكون المنادي `INSTRUCTOR`.
- **Observed Output:** مدرب B سجل حضوراً في جلسة لا يملكها (`crossAttendanceHttpStatus: 201`)، وصحّح يدوياً محاولة اختبار طالب في دورة المدرب A (`crossGradeHttpStatus: 200`, `attemptPassedAfterCrossGrade: true`, `attemptScoreAfterCrossGrade: 100`).
- **Impact:** التلاعب المباشر بنتائج الاختبارات (وبالتالي أهلية الشهادات) وسجلات الحضور والدرجات لأي دورة في الأكاديمية.
- **Recommended Fix:** إضافة helper مركزي `assertCourseOwnershipIfInstructor(courseId, actor)` وتطبيقه على كل عمليات `LmsAdvancedService` المرتبطة بجلسة أو اختبار أو واجب أو بنك أسئلة.

### [CRITICAL] `AUD-SEC-03` — مسؤول مؤسسة B2B يمنح موظفيه أي دورة مدفوعة مجاناً (0 ج.م) دون عقد
- **ASVS Ref:** V4.2.2, V4.3.2
- **Root Cause:** `OrganizationsService.bulkEnrollMembers` (`apps/api/src/modules/organizations/organizations.service.ts`) يقبل أي `courseId` ويسجّل الموظفين بل وينشئ `DirectPurchase` بحالة `ACTIVE` وقيمة `amountCents: 0` دون التحقق من وجود `OrganizationContract` نشط يغطي ذلك الكورس أو التحقق من سقف المقاعد (`seatLimit`). كذلك `assignMember` يضيف أي مستخدم مسجل عبر الإيميل/الهاتف بدون موافقته ويعرض إحصاءات استخدامه.
- **Observed Output:** دورة سعرها `45000` قرشاً (`450 ج.م`) مُنحت عبر `bulkEnrollHttpStatus: 201` بسجل `grantedDirectPurchaseAmountCents: 0` و`grantedDirectPurchaseStatus: "ACTIVE"`.
- **Impact:** ثغرة مالية مباشرة تسمح لأي مسؤول B2B بفتح كامل كتالوج الدورات المدفوعة مجاناً للأبد (حتى بعد خروجه من المؤسسة ما دامت المشتريات المباشرة لا ترتبط بعقد).
- **Recommended Fix:** قصر `bulkEnrollMembers` على الدورات والمقاعد المغطاة في `OrganizationContract` النشط والمطابق زمنياً، واستبدال إنشاء `DirectPurchase(0)` بكيان استحقاق مؤسسي مرتبط بالعقد (`OrganizationEnrollment`), وربط `assignMember` بدعوة بموافقة المتدرب.

### [HIGH] `AUD-SEC-04` — انقطاع فعلي لإعدادات Paymob بين لوحة الأدمن ومحرك الدفع (Split-Brain Config)
- **ASVS Ref:** V6.2.1, V6.4.1
- **Root Cause:** `LiveEditorAndPaymobService` (`apps/api/src/modules/admin/live-editor-paymob.service.ts`) يحفظ إعدادات Paymob في جدول `PaymentGatewayConfig` بمفتاح `providerKey: 'PAYMOB'` (أحرف كبيرة) ويشفرها بمفتاح `PAYMOB_CONFIG_ENCRYPTION_KEY || SESSION_SECRET || fallback`. بينما `PaymobClient` (`apps/api/src/modules/membership/paymob.client.ts`) يبحث عن `providerKey: 'paymob'` (أحرف صغيرة) ويفك التشفير بمفتاح `PAYMENT_GATEWAY_ENCRYPTION_KEY || JWT_ACCESS_SECRET || fallback`.
- **Observed Output:** عند حفظ `integrationId = "987654"` من خدمة الأدمن: `dbProviderKeysStored: ["PAYMOB"]`, `clientExpectedProviderKey: "paymob"`, `clientResolvedIntegrationId: ""`, `clientReadFromDbSucceeded: false`.
- **Impact:** أي مفاتيح Paymob يغيّرها الأدمن من لوحة التحكم لا تُقرأ مطلقاً عند الدفع وتظل البوابة إما فارغة أو معتمدة فقط على متغيرات `.env` الثابتة!
- **Recommended Fix:** توحيد `providerKey` ومفتاح التشفير واستخدام helper مشترك واحد للقراءة والكتابة والتشفير.

### [HIGH] `AUD-SEC-10` — تسريب بيانات عملاء (PII) وحقن حالة الصفقة عبر نموذج CRM العام
- **ASVS Ref:** V5.1.1, V5.1.4, V7.1.3
- **Root Cause:** مسار `POST /api/v1/crm/public/leads` يستخدم `crmLeadCreateSchema` نفسه المستخدم إدارياً ويُرجع تفاصيل التكرار (`existingLeadId`, `existingLeadName`) للزائر غير المسجل.
- **Observed Output:** `duplicateDetected: true`, `leakedExistingLeadName: "د. طارق السيوفي — عميل مؤسسي سري"`, `injectedPipelineStageKey: "WON"`.
- **Impact:** استعلام هاتفي آلي يكشف أسماء ومعرفات العملاء المؤسسيين في قاعدة بيانات المبيعات + تشويه مسار المبيعات بحقن مرحلة `WON`.
- **Recommended Fix:** فصل schema خاصة للزوار (`publicCrmLeadSchema`) تقبل الحقول التسويقية فقط وتُجبر `pipelineStageKey = 'NEW'`، وإزالة أي معرف/اسم عميل موجود من استجابة المسار العام.

### [HIGH] `AUD-SEC-06` & `AUD-SEC-07` — تسريب روابط Zoom عبر المعاينة المجانية + التلاعب بإكمال الدروس والتقييمات
- **ASVS Ref:** V4.2.2, V4.3.2
- **Root Cause:** في `apps/api/src/modules/learning/learning.service.ts`:
  1. `saveLessonProgress` تستدعي `ensureCourseEnrollment` حتى لدرس معاينة مجانية لم يشترك صاحبه في الدورة، ما يفتح سجل تسجيل رسمي ويسمح بجلب جدول الدورة المحتوي على `lmsSchedule.sessions.manualMeetingUrl`.
  2. لا يوجد تحقق من نبض المشاهدة (`VideoWatchEvent`) عند إرسال `isCompleted: true`.
  3. `submitProgramInstructorReview` لا يشترط تسجيل المتدرب في الدورة أو المسار قبل نشر تقييم علني.
- **Observed Output:**
  - `AUD-SEC-06`: `enrollmentCreatedForUnpurchasedCourse: true`, `enrollmentSource: "LESSON_PROGRESS"`, `leakedZoomUrlToNonPayingUser: true`, `unenrolledReviewAcceptedHttpStatus: 201`, `unenrolledReviewIsPublished: true`.
  - `AUD-SEC-07`: `isCompletedInDbWithZeroPlaybackSessions: true`, `progressPercent: 100`.
- **Impact:** الحصول على روابط الجلسات المباشرة المدفوعة مجاناً، تخطي الدروس وإصدار الشهادات دون مشاهدة حقيقية، وإغراق الدورات بتقييمات وهمية 1 نجمة من حسابات مجانية.

### [HIGH] `AUD-SEC-08` & `AUD-SEC-09` — حظر المشتري الدافع عند إلغاء نشر الدورة وحذف مشترياته عند حذف الدورة
- **ASVS Ref:** V4.3.2 (Business Integrity / Entitlements)
- **Root Cause:**
  1. `evaluateCourseAccess` (`packages/shared/src/entitlements.ts`) يفحص `if (!input.isCoursePublished)` قبل التحقق من `directPurchasedCourseIds`.
  2. `AdminService.deleteCourse` (`apps/api/src/modules/admin/admin.service.ts:690-740`) يفحص 5 علاقات فقط ويغفل `directPurchases` و`orderItems` و`commissions` مما يسمح بحذف دورة مُشتراة ومسح `DirectPurchase` بالـ cascade.
- **Observed Output:** `buyerHasActiveDirectPurchase: true` -> `accessAfterCourseUnpublishHttpStatus: 403`؛ وعند الحذف `deleteHttpStatus: 200` و`paidDirectPurchaseSurvivedDelete: false`.
- **Impact:** خسارة المتدربين الدافعين لوصولهم أو سجل شرائهم خلافاً لحقوق المشتركين، وهو ما يتسبب بنزاعات استرداد وقانونية فورية.

### [HIGH] `AUD-SEC-13` — استمرار صلاحية الجلسات النشطة رغم القفل الأمني للحساب + إزالة القفل عبر Passkey
- **ASVS Ref:** V2.2.2, V3.5.3
- **Root Cause:** `SessionAuthGuard` (`apps/api/src/core/guards.ts:54`) يرفض `status !== 'ACTIVE'` فقط ولا يتحقق من `user.lockedUntil > new Date()`, كما أن `auth.service.ts:988` يعيد `status: 'ACTIVE'` تلقائياً عند الدخول بـ Passkey.
- **Observed Output:** `newLoginWhileLockedStatus: 403`، بينما `existingSessionMeStatusWhileLocked: 200`.

### [HIGH] غياب ترويسات الأمان HTTP وفرض أسرار الإنتاج الصارمة
- **ASVS Ref:** V3.2.1, V3.4.1, V14.4.1
- **Observed Output (`web-ux-perf-audit.json` + Code):**
  - استجابة `Next.js` للرئيسية (`next.config.ts` خالٍ من `headers()`): `content-security-policy: null`, `x-frame-options: null`, `x-content-type-options: null`, `strict-transport-security: null`, `referrer-policy: null`.
  - خادم `NestJS` (`apps/api/src/main.ts`): يمرر `contentSecurityPolicy: false` لـ `helmet`، ويُفعل Swagger `/api-docs` دون حصر بيئة التطوير، و`SESSION_SECRET` / `LiveEditorAndPaymobService` / `auth.service.ts` تحوي أسراراً احتياطية ثابتة، و`COOKIE_SECURE` افتراضياً `false` في `packages/config/src/index.ts`.

### [MEDIUM] `AUD-SEC-12` و`/api/revalidate` — خلل صلاحيات `ACADEMY_MANAGER` و`SUPER_ADMIN`
- **ASVS Ref:** V4.1.1, V1.2.1
- **Observed Output:**
  - `ACADEMY_MANAGER` (الذي تمنحه `packages/shared/src/rbac.ts` صلاحيات `courses.manage`, `certificates.issue`, `audit.read`) يستلم `403 Forbidden` على `GET /api/v1/admin/courses` و`admin/certificates` لأن `AdminController` يستخدم `@Roles('ADMIN')` والـ `RolesGuard` لا يطابق سوى `ADMIN`/`SUPER_ADMIN`.
  - `POST /api/revalidate` (`apps/web/src/app/api/revalidate/route.ts`) يقبل `user.role === 'ADMIN'` فقط ويرفض `SUPER_ADMIN`.

### [MEDIUM] `AUD-SEC-11` — قراءة مجتمع المشتركين دون مصادقة أو اشتراك
- **ASVS Ref:** V4.1.1
- **Observed Output:** `GET /api/v1/community/subscribers/questions` عبر `OptionalSessionAuthGuard` أعاد `httpStatus: 200` لزائر مجهول (`itemsReturnedToAnonymousVisitor: false` في القاعدة الفارغة بالاختبار؛ الاستعلام في `community.service.ts:1847` ينفذ دون شرط مستخدم أو اشتراك).

### [MEDIUM] `AUD-SEC-14` — فحص رفع الملفات غير مكتمل للفيديو والمرفقات
- **ASVS Ref:** V12.1.1, V12.3.1
- **Observed Output:** صور الغلاف ترفض التزوير (`coverImageRejectsSpoofedPngStatus: 400`) وتنزيل المرفقات محمي جزئياً بترويسات `Content-Disposition: attachment` و`X-Content-Type-Options: nosniff`؛ لكن رفع الفيديو يقبل ملفاً نصياً بامتداد `.mp4` (`201`) والمرفقات تقبل ملفات `.html` (`201`) دون التحقق من الـ Magic Bytes.

### [MEDIUM] ثغرات الاعتماديات (`npm audit`)
- **ASVS Ref:** V14.2.1
- **Observed Output (`docs/launch-audit/evidence/npm-audit.json` — إجمالي `17`: `2 Critical`, `6 High`, `9 Moderate`):**
  - **ثغرة إنتاجية حقيقية (Runtime High):** `zod` (مباشر `isDirect: true`) مصاب بـ `GHSA-mrhx-c7xc-m3w5` (استهلاك مفرط للذاكرة CWE-770 في التحقق من مخططات الإدخال) ويُستخدم مباشرة على كل مدخلات API و`packages/config`.
  - **ثغرات تطوير وبناء فقط:** `vitest`/`tinypool` (2 Critical)، `prisma`/`@prisma/config`/`deepmerge-ts`/`effect` (High — أدوات الترحيل والسطر الأوامر)، `postcss` عبر `next` (High — مرحلة بناء CSS)، `@typescript-eslint/*` & `minimatch` (Moderate).

### [MEDIUM] ثغرات إضافية مؤكدة بمراجعة الشيفرة (Code-Verified)
1. **إصدار شهادات الدبلومات والمسارات بدون قفل تنافسي أو تحقق اكتمال (`learning.service.ts` & `certificate.helper.ts`):** مسار الإصدار التلقائي للدبلومات يفتقر لقفل `pg_advisory_xact_lock`, ودالة `requestCompetencyCertificate` لا تتحقق من اكتمال مسار/دبلومة قبل الإصدار.
2. **غياب `apps/web/src/middleware.ts`:** بوابات `/admin/*` و`/instructor/*` تعتمد على فحص الدور داخل المتصفح بعد تحميل هيكل الصفحة (مما سمح لـ `STUDENT` بالبقاء في URL `/instructor` مع 403 في شبكة الواجهة حسب `web-ux-perf-audit.json`).
3. **إبطاء موحد `ThrottlerModule` يشمل بث مقاطع HLS (`app.module.ts:32`):** سقف `180 طلب/دقيقة/IP` يهدد بحظر المتدربين أثناء التنقل السريع في الفيديو أو عند اتصال عدة طلاب من نفس شبكة المزرعة/الشركة (NAT).

---

## 4. ما تم نفيه بالأدلة (False Positives / Mitigated Areas)

لتجنب تقارير مضللة أثناء خطة الإصلاح، تم التحقق من النقاط التالية وتبرئتها بالأدلة:
1. **ترويسة `X-Forwarded-Proto` في Nginx (مُعالَجة):** `infrastructure/nginx/nginx.conf:25-28` يستخدم `map $http_x_forwarded_proto $proxy_x_forwarded_proto` للحفاظ على البروتوكول القادم من البروكسي الأمامي (Coolify/Cloudflare) ولا يستبدله بقيمة ثابتة.
2. **ثغرة SSRF عبر استيراد فيديو/غلاف من رابط خارجي (غير موجودة):** بعد مراجعة `apps/api/src/modules/video/video.controller.ts` بالكامل، لا توجد أي مسارات `from-url` أو `import-url` تستجلب روابط HTTP خارجية من الخادم.
3. **تنفيذ XSS مباشر من تنزيل مرفقات `.html` (مُخفّفة جزئياً):** رغم قبول رفع `.html` (`AUD-SEC-14`), إلا أن نقطة التنزيل في `VideoController` تفرض ترويستي `Content-Disposition: attachment` و`X-Content-Type-Options: nosniff` مما يمنع المتصفحات الحديثة من عرض الملف مباشرة داخل أصل الموقع (`origin`). ومع ذلك يُنصح بتقييد قائمة الامتدادات المسموحة وفحص Magic Bytes.
4. **تحذيرات `vitest` / `tinypool` الحرجة في `npm audit`:** تخص أدوات الاختبار (`devDependencies`) ولا تدخل في صور Docker الإنتاجية (`npm ci --omit=dev` في `Dockerfile.api` و`Dockerfile.worker`).

---

## 5. قائمة التحقق المرجعية للمصادر والأدلة

- سجل PoC التفاعلي المحفوظ: [active-audit-poc-results.json](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/launch-audit/evidence/active-audit-poc-results.json)
- سجل تشغيل حزمة PoC: [launch-audit-poc.log](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/launch-audit/evidence/launch-audit-poc.log)
- فحص الاعتماديات الخام: [npm-audit.json](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/launch-audit/evidence/npm-audit.json)
- قياسات المتصفح والترويسات: [web-ux-perf-audit.json](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/launch-audit/evidence/web-ux-perf-audit.json)
- ملف الاختبارات المضاف للتدقيق: [launch-audit-poc.integration.test.ts](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/apps/api/test/launch-audit-poc.integration.test.ts)
