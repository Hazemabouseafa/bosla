# تقرير الجودة الوظيفية ومنطق الأعمال وتجربة المستخدم — منصة BOSLA Academy
**Functional QA, Business Logic, Video/HLS & UX/RTL Report**

- **تاريخ التقرير:** 2026-11-28
- **المرجع المصدري:** `feat/navy-inline-live-editor` (`6658954e5df79ed2194b93e5a6d68a90d943b6d9` / `checkpoint-pre-launch-audit`)
- **نطاق الاستبعاد:** تم استبعاد ميزة التفريغ النصي الذكي (`AI Transcription`) من الفجوات وفق متطلبات المراجعة، كما لم تُختبر بوابة Paymob الحية أو البريد الفعلي.
- **النتيجة الوظيفية الإجمالية:** **غير جاهز للإطلاق (`NOT READY`)** — توجد عيوب منطقية حرجة في دورة الشراء وإلغاء النشر والحذف، وانقطاع إعدادات Paymob من لوحة الأدمن، وتعارض بين بعض صفحات CMS/الـ E2E والتغييرات الأخيرة.

---

## 1. ملخص نتائج حزم الاختبارات المنفذة فعلياً

| الحزمة / المستوى | النطاق | النتيجة المرصودة | المرجع |
|---|---|---|---|
| **Typecheck (7 workspaces)** | `shared`, `config`, `db`, `ui`, `api`, `worker`, `web` | **PASS (0 errors)** | [typecheck.log](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/launch-audit/evidence/typecheck.log) |
| **Unit Tests** | `@bosla/shared` (`4` files, `37` tests)، `@bosla/api` (`8` files, `31` tests)، `@bosla/worker` (`2` files, `4` tests) | **PASS (72 / 72)** | [unit-tests.log](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/launch-audit/evidence/unit-tests.log) |
| **API Integration (Existing)** | `7` ملفات تكامل (بما فيها `enterprise-at`, `feature-audit`, `platform-expansion`, `ux-live-editor-paymob`, `community`) + `EmbeddedPostgreSQL` | **PASS (38 / 38)** | [api-integration-tests.log](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/launch-audit/evidence/api-integration-tests.log) |
| **Launch Audit PoC & Bench** | `7` اختبارات إثبات أمان ومنطق ونسخ احتياطي وأداء (`launch-audit-poc.integration.test.ts`) | **PASS (7 / 7 — 32.91s)** (أثبتت `14` ثغرة/عطلاً + عطل `health`) | [launch-audit-poc.log](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/launch-audit/evidence/launch-audit-poc.log) |
| **Web Production Build** | بناء `Next.js 15.5.29` لـ `65` مساراً (`output: standalone`) | **PASS (exit 0)** (مع تحذير ESLint plugin و`next start` vs `standalone`) | [web-production-build.log](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/launch-audit/evidence/web-production-build.log) |
| **Playwright E2E (Full 9 Specs)** | `20` اختبار متصفح كامل مقابل Build الإنتاجي + PostgreSQL + WebAuthn + FFmpeg | **8 PASSED / 12 FAILED (19.6m)** | [playwright-e2e-full.log](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/launch-audit/evidence/playwright-e2e-full.log) |

---

## 2. تحليل مسارات المتصفح (Playwright — 20 اختباراً)

### أ. الاختبارات التي نجحت فعلياً (`8 PASSED`)
1. `bosla.spec.ts` (Test 1): الواجهة العامة RTL، اختبار التخصص، نموذج B2B، والكتالوج الثلاثي (بدون `/programs`).
2. `bosla.spec.ts` (Test 2): التسجيل بالهاتف + كلمة المرور، تفعيل WebAuthn Passkey إجبارياً (بدون OTP)، عرض 10 أكواد استرداد، والدخول بالبصمة والاسترداد.
3. `enterprise-v1_2.spec.ts` (Test 1): رابط الإحالة -> سلة متعددة الدورات -> تأكيد Sandbox -> فاتورة رسمية و0 overflow.
4. `enterprise-v1_2.spec.ts` (Test 2): بوابة البائع (`/seller`) وأكواد الخصم وSVG QR والعمولات وRTL.
5. `enterprise-v1_2.spec.ts` (Test 3): بوابة المؤسسات B2B (`/org`) وبوابة الدعم (`/support`).
6. `homepage-redesign.spec.ts`: تحريك فيديو الباب الزجاجي بالسكرول (تقدم وعكس)، الانتقال السلس للدورات الحقيقية، العرض على الموبايل، البديل عند التعذر، وضع `Reduced Motion`، والمحرر التفاعلي.
7. `launch-audit-ux-perf.spec.ts`: قياس Core Web Vitals، الخطوط الفعلية، الأمان، شجرة الوصول A11y، كشف فجوة صفحات CMS، وفحص `/api/revalidate`.
8. `navy-fonts-onsite-editor.spec.ts`: الهوية الكحلية، قسم المدربين المضغوط، CTA الشركاء `/partner-apply`، 5 خطوط، عزل المحرر عن الزائر، والتحرير المباشر في الموقع (WYSIWYG).

### ب. الاختبارات التي فشلت (`12 FAILED`) — تشخيص السبب الجذري الفعلي

> **تمييز مهم:** بفحص سجلات `error-context.md` في Playwright، تبيّن أن **11 من 12 فشلاً** ناتجة عن **اختلاف محددات الشاشات القديمة (`stale selectors`) بعد إعادة تقسيم `/admin/*` وتحديث شاشة رفع الفيديو** (وليست تعطل شاشات بيضاء)، وأن **فشلاً واحداً** ناتج عن تكرار نص رابط CTA الشركاء مع التذييل، بينما ظهرت أثناء الفحص **ملاحظة RBAC مهمة** داخل واجهة `SUPPORT`:

1. **تغيير مسار `/admin` من تبويبات داخل صفحة واحدة إلى مسارات منفصلة (`/admin/*`) (`9` اختبارات):**
   - `bosla.spec.ts` (Tests 4, 5, 6, 9)، `enterprise-v1_2.spec.ts` (Tests 4, 5, 6)، `feature-audit.spec.ts`، و`ux-live-editor-paymob.spec.ts` بحثت عن أزرار تبويبات لم تعد موجودة بهذا المسمى داخل `/admin` (`الفعاليات الأوفلاين`, `أقسام الموقع والظهور`, `التواصل ومهام المدربين`, `الشهادات والاسترداد`, `تخصيص الموقع (Live Editor)`, `منظومة الإدارة الشاملة v1.2`) أو عناوين قديمة (`لوحة تحكم خدمة العملاء وتذاكر الدعم` أصبحت `بوابة خدمة العملاء والدعم الفني`).
   - **ملاحظة مهمة مرصودة في شجرة `enterprise-v1_2` Test 5:** حساب `SUPPORT` أظهر في اختصارات `/admin` الروابط التالية رغم عدم كونها مهام دعم فني بحتة: `المالية والطلبات والتسويات (/admin/finance)` و`كوبونات الخصم والعروض (/admin/coupons)` و`العضويات والاشتراكات (/admin/memberships)`، ما يستدعي مواءمة بطاقات الاختصار في الواجهة مع صلاحيات `FINANCE` الصارمة في الـ API.
   - في `ux-live-editor-paymob.spec.ts`: **أكملت المنصة بنجاح** معالج المدرب من 4 خطوات، الرفع المجزأ للفيديو، التحويل الحقيقي لـ HLS، إنشاء الدرس الأول، وفتح المعاينة المجانية (`lines 122-194`) وتوقفت فقط عند محاولة فتح تبويب `Live Editor` بالاسم القديم في `/admin` (`line 222`).

2. **تحديث رافع الفيديو في `/instructor/videos` (`2` اختبارين):**
   - `bosla.spec.ts` (Test 3) و`community.spec.ts` انتظرا حقل `#vid-title` المحذوف بعد استبداله بـ `Batch Video Uploader` الجديد (`data-testid="toggle-batch-video-uploader-btn"`).

3. **تعارض strict-mode في `platform-expansion.spec.ts` (`1` اختبار):**
   - البحث عن `getByRole('link', { name: 'انضم كشريك نجاح', exact: true })` طابق عنصرين بعد إضافة زر الشركاء الجديد في الرئيسية (`partners-cta-btn` + رابط الفوتر).

---

## 3. مراجعة الوحدات الوظيفية ومنطق الأعمال (A – G + الفيديو + المحرر)

### أ. المصادقة والحسابات والأدوار (`Auth & RBAC`)
- **يعمل جيداً:** التسجيل بالهاتف + `Argon2id`، ربط Google OAuth مع اشتراط إعادة المصادقة ومنع الاستيلاء على الحساب (`409`)، إلزامية WebAuthn Passkeys، أكواد الاسترداد المشفرة.
- **عيوب مؤكدة:**
  - `ACADEMY_MANAGER` محجوب فعلياً بـ `403` عن `/api/v1/admin/courses` و`/admin/certificates` رغم امتلاكه `courses.manage` و`certificates.issue` في `packages/shared/src/rbac.ts` (`AUD-SEC-12`).
  - `SUPER_ADMIN` مرفوض بـ `403` في `apps/web/src/app/api/revalidate/route.ts` الذي يفحص `user.role === 'ADMIN'` فقط.
  - مستخدم `STUDENT` الذي يزور `/instructor` يبقى في الصفحة ويطلق طلب API يحصل على `403` لغياب `apps/web/src/middleware.ts` وضعف التحقق في مكون الصفحة.
  - قفل الحساب التلقائي (`lockedUntil`) لا يقطع الجلسات القائمة (`AUD-SEC-13`).

### ب. الكورسات وإدارة التعليم (`Courses, LMS & Certificates`)
- **عيوب منطق أعمال حرجة:**
  1. **منع المشتري الدافع عند إلغاء النشر (`AUD-SEC-08`):** `evaluateCourseAccess` يختبر `isCoursePublished` قبل التحقق من `directPurchasedCourseIds`.
  2. **حذف الدورة يدمر سجلات الشراء (`AUD-SEC-09`):** `AdminService.deleteCourse` يتجاهل فحص `directPurchases`/`orderItems`/`commissions`، فحُذفت الدورة وامّحى سجل `DirectPurchase` المدفوع بالـ cascade.
  3. **استغلال المعاينة المجانية (`AUD-SEC-06`):** `saveLessonProgress` ينشئ تسجيلاً للدورة حتى للدرس المجاني غير المشتَرى ويكشف رابط الاجتماع المباشر `manualMeetingUrl`.
  4. **الإكمال الفوري والمراجعات الوهمية (`AUD-SEC-06`, `AUD-SEC-07`):** قبول `isCompleted: true` مع 0 ثوانٍ فعلية من البث، وقبول تقييم علني `programInstructorReview` من غير المسجلين.
  5. **ثغرات الشهادات (`learning.service.ts` & `certificate.helper.ts`):** إصدار شهادة الدبلومة التلقائي يفتقر لقفل التزامن `pg_advisory_xact_lock`, و`requestCompetencyCertificate` لا تتحقق من إتمام الدبلومة/المسار فعلياً.

### ج. الفيديو، البث HLS وحماية المحتوى (بدون AI Transcription)
- **نقاط القوة:** تحويل حقيقي via Worker (`480p`/`720p`/`1080p`) مع منع التكبير (`upscaling`)، توكن تشغيل موقع ومرتبط بالجلسة مع تجديد تلقائي (`PLAYBACK_TOKEN_TTL_SECONDS`)، علامة مائية، استئناف رتيب، ترجمة WebVTT، ومنع واجهة تفريغ نصي (`feature-audit.integration.test.ts` Slice A). رسالة استعادة البث داخل `BoslaHlsPlayer.tsx:425-427` واضحة للمستخدم بالعربية.
- **الفجوات:**
  - `retranscodeVideoAsset` يطلق `ffmpeg` داخل عملية الـ API نفسها، بينما `Dockerfile.api` لا يثبّت `ffmpeg`؛ لذا سيفشل إعادة التقطيع (`Re-transcode`) في الإنتاج داخل Docker ما لم يُنقل لطابور BullMQ في Worker!
  - عدم فحص Magic Bytes لملفات الفيديو عند الرفع المجزأ (`AUD-SEC-14`).

### د. التجارة الإلكترونية، الكوبونات، Paymob، البائعين وB2B
- **نقاط القوة المؤكدة في الاختبارات الاندماجية (`enterprise-at.integration.test.ts`, `feature-audit.integration.test.ts`):**
  - حماية webhooks المتوازية لـ Paymob (`FOR UPDATE` على `orders` اجتاز `5` طلبات متزامنة)، وتوزيع المدفوعات الجزئية المرجعية (`100+150+200=450 ج.م`)، وفترة الاحتجاز 14 يوماً، وسقف عمولة 50%، وسحب Maker-Checker، وإغلاق الفترات المحاسبية.
- **عيوب مانعة للإطلاق:**
  - **انقطاع إعدادات Paymob (`AUD-SEC-04`):** `LiveEditorAndPaymobService` يحفظ بـ `providerKey: 'PAYMOB'` و`PAYMOB_CONFIG_ENCRYPTION_KEY`, و`PaymobClient` يقرأ `providerKey: 'paymob'` و`PAYMENT_GATEWAY_ENCRYPTION_KEY`.
  - **ثغرة B2B المجانية (`AUD-SEC-03`):** `OrganizationsService.bulkEnrollMembers` تمنح `DirectPurchase(0 EGP)` لأي دورة مدفوعة دون فحص عقد أو سقف مقاعد.

### هـ. تجربة المستخدم، الهيرو، التجاوب العربي RTL والوصول (`UX / A11y / CMS`)
- **نتائج الفحص الميداني في المتصفح (`web-ux-perf-audit.json`):**
  - `lang="ar"`, `dir="rtl"`, عدم وجود أي تمرير أفقي على الديسكتوب (`1280`) أو الموبايل (`390`).
  - `mainCount: 1`, `h1Count: 1`, `hasSkipLink: true` (يظهر كأول عنصر عند `Tab`), `imgsMissingAlt: 0` (من أصل `46` صورة), `unnamedButtons: 0` (من أصل `16` زراً), `unlabeledInputs: 0` في نموذج الدخول.
  - `0` أخطاء JavaScript غير معالجة (`pageErrorsCount: 0`). (`consoleErrorsCount: 4` تعمدت إحداث `401`/`403` لاختبار `/api/revalidate` و`/instructor`).
  - **المحرر المباشر في الموقع (`On-Site Live Editor`):** زر وعناصر التحرير محجوبة بالكامل عن الزوار (`visitorLiveTriggerCount: 0`, `leakedEditorChunk: false`), وتعمل بسلاسة للمسؤول.
- **فجوة CMS ثابتة النص:** صفحات `/about` و`/privacy` و`/terms` تجلب `/catalog/pages/:slug` من الخادم لكنها **تتجاهل `cmsPage.bodyAr`** وتعرض فقرات ثابتة في الشيفرة، لذا فإن تعديل هذه الصفحات من `/admin/cms` لا يظهر للزائر في الواجهة!

---

## 4. تعارض الوثائق والقرارات التجارية المعلقة

1. **تعارض `PRODUCT.md` مع الواقع الحالي للمنتج:**
   - يذكر [PRODUCT.md](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/PRODUCT.md) قواعد تصميم أقدم تخص فتح البوابة وإخفاء الكتالوج قبل الفتح، بينما تطور المنتج فعلياً على الفرع الحالي إلى مشهد **Door Hero التفاعلي المرتبط بالسكرول** مع **عرض الكورسات الحقيقية مباشرة بعد الفتح** وإضافة بوابة الشركاء والخطوط القابلة للتعديل. **يجب تحديث `PRODUCT.md` ليعكس قرارات المنتج المعتمدة قبل تسليم الفريق التشغيلي.**
2. **قرارات تجارية وإدارية غير محسومة (`docs/BUSINESS_DECISIONS_REQUIRED.md`):**
   - مراجعة الوثيقة [BUSINESS_DECISIONS_REQUIRED.md](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/BUSINESS_DECISIONS_REQUIRED.md) تؤكد الحاجة لحسم العميل قبل التشغيل الحي لـ: سياسة العقود المؤسسية B2B (التي فاقمتها ثغرة `AUD-SEC-03`)، قواعد استرداد المشتركين، ومزود البريد الفعلي وبيانات Paymob الإنتاجية الحقيقية.
