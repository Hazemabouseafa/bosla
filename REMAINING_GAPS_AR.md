# تقرير الفجوات المتبقية وحصر القابلية للتعديل — إغلاق تغطية BOSLA Academy

> **تنويه الدقة**: هذا التقرير يعكس ما تم التحقق منه فعليًا في الكود وقاعدة البيانات ونتائج الاختبارات المنفذة بعد آخر تعديل على المشروع، دون تعديل أو استبدال تقارير `docs/launch-audit/` أو `docs/launch-remediation/`.

---

## 1. الصفحات والنصوص القابلة للتعديل عبر Live Editor

### أ) قائمة المسارات الـ 18 المدعومة في المحرر المباشر (`BoslaOnSiteVisualEditor.tsx`)
يمكن للمدير فتح المحرر الحي عبر أي صفحة باستخدام `sessionStorage` أو التبديل المباشر من القائمة العلوية في الشريط:
1. `/` (`home`) — الصفحة الرئيسية (التخطيط الكامل، الأقسام، الهيرو، الباقات، المدربين، الفوتر، نصوص الصفحة)
2. `/courses` (`courses`) — كتالوج الكورسات
3. `/pricing` (`pricing`) — صفحة باقات العضوية
4. `/partner-apply` (`partner-apply`) — التقديم كشريك نجاح
5. `/contact` (`contact`) — التواصل المباشر
6. `/about` (`about`) — عن أكاديمية بوصلة
7. `/careers` (`careers`) — التوظيف
8. `/community` (`community`) — المجتمع العام
9. `/certificates/verify` (`certificates-verify`) — التحقق من الشهادات
10. `/cart` (`cart`) — سلة المشتريات
11. `/login` (`login`) — تسجيل الدخول
12. `/register` (`register`) — إنشاء حساب جديد
13. `/student` (`student`) — بوابة الطالب
14. `/instructor` (`instructor`) — بوابة المدرب
15. `/seller` (`seller`) — بوابة البائع / التسويق بالعمولة
16. `/org` (`org`) — بوابة المؤسسات B2B
17. `/support` (`support`) — بوابة الدعم الفني
18. `/admin` (`admin`) — لوحة التحكم الإدارية

### ب) آلية تعديل النصوص والأقسام
- **نصوص الهومبيج البنيوية (`data-bosla-live-field`)**: نصوص الهيرو، الشارة، العنوان الرئيسي، الأزرار وروابطها، الشريط الإعلاني، روابط القوائم في الهيدر والفوتر، الكورسات، المدربين، الباقات، الشركاء، الآراء، الأسئلة، التواصل، وميتاداتا SEO (`metaTitle`, `metaDescription`). تُحفظ لكل `(pageKey, locale)` على حدة في جدول `SiteLayoutRevision`.
- **تغطية العناوين الموضعية في الصفحات الفرعية (`<PageHero>`)**: جرى توحيد مكون `PageHero.tsx` وصفحات `/about` و`/privacy` و`/terms` و`/courses` و`/contact` و`/pricing` و`/careers` لتمرير `titleKey` و`subtitleKey` (`data-bosla-i18n-key`) بشكل دائم مع الحفاظ على fallback قاعدة البيانات (`CmsPage`), مع ضبط حدود نافذة التعديل الموضعية `InlineTextPopover` (`LivePageTextsInspector.tsx`) وتثبيت مرجع `setPreviewAppearance` (`BoslaLiveThemeProvider.tsx`) ومنع تسابق الحفظ/النشر عبر `updateMany` الذري في `LiveEditorAndPaymobService.saveDraft`.
- **مفتش نصوص الصفحة والمفاتيح الموحدة (`data-bosla-i18n-key` و`textOverrides` / `sharedTextOverrides`)**: متاح على جميع المسارات الـ 18 مع نطاقين صريحين:
  - نطاق **الصفحة فقط (`page`)**: يحفظ التعديل داخل مسودة/نسخة هذه الصفحة لهذه اللغة فقط.
  - نطاق **مشترك (`shared`)**: يحفظ التعديل عبر `__shared__` لنفس اللغة عبر كامل الموقع (مقيد على السيرفر بـ AR أو EN بشكل منفصل).
- **حماية المتغيرات والتطهير**: يتم منع حفظ أي نص يحذف أو يغير متغيرات القالب مثل `{count}` على مستوى الواجهة (`LivePageTextsInspector.tsx`) وعلى مستوى الـ API (`400 Bad Request` عبر `validateAndSanitizeOverridesOrThrow` في `live-editor-paymob.service.ts`)، مع تطهير XSS تلقائيًا وإمكانية «استعادة الافتراضي».

---

## 2. الاستثناءات المقفولة والمحتوى الديناميكي (Non-Editable via Live Editor)

تبقى الكيانات التالية مقروءة من قاعدة البيانات (`data-bosla-dynamic-source`) ومقفولة داخل المحرر الحي حفاظًا على مصدر الحقيقة الواحد (عدم ازدواج الأسعار أو البيانات التشغيلية):
1. **أسعار الكورسات والخصومات والباقات والعملات** (`Course`, `MembershipPlan`): تُعدَّل فقط من لوحات الكتالوج والباقات والإدارة (`AdminCatalogModals`, `AdminMembershipModals`, `AdminCouponsAndTemplatesPanel`).
2. **سجلات المدربين وقوائم الكورسات المنشورة والمسارات والدبلومات الفعلية** (`Course`, `LearningPath`, `Diploma`, `InstructorProfile`).
3. **البيانات التشغيلية والشهادات والفواتير**: طلبات السحب، التحصيلات المالية، أرصدة المسوّقين، الشهادات المصدرة وأكواد التحقق، تذاكر الدعم، ورسائل الخطأ الأمنية (مثل `REAUTH_REQUIRED`).

---

## 3. الفجوات المتبقية وحالتها الدقيقة (`PARTIAL` / قيود معروفة)

### 3.1. حقول قاعدة البيانات غير المزودة بأعمدة `*En` (حالة: `PARTIAL`)
تم فحص `packages/db/prisma/schema.prisma`؛ النماذج التالية تحوي حقولاً عربية فقط (`titleAr` / `subjectAr` / `headlineAr`) دون نظير `*En` في قاعدة البيانات (لم يتم إجراء Migration لتفادي كسر النطاق دون طلب صريح):
- `Quiz` (`titleAr`, `descriptionAr`) و`QuizQuestion` (`questionTextAr`, `explanationAr`) — أسطر 1306–1342
- `Certificate` (`recipientNameAr`, `titleAr`, `accreditingBodyNameAr`) — أسطر 1366–1395
- `MarketingMaterial` (`titleAr`, `descriptionAr`, `copyTextAr`) — أسطر 2330–2345
- `Assignment` (`titleAr`, `instructionsAr`) و`AssignmentSubmission` (`submissionTextAr`) — أسطر 3060–3090
- `CertificateTemplate` (`nameAr`, `headlineAr`, `bodyTemplateAr`, `signatureNameAr`, `accreditingBodyNameAr`, `issuerNameAr`) — أسطر 3110–3133
- `SupportTicket` (`subjectAr`, `descriptionAr`, `satisfactionCommentAr`) — أسطر 3148–3173

**التأثير العملي**: واجهات العرض والأزرار والقوائم والحالات المحيطة بتلك الكيانات تترجم بالكامل إلى الإنجليزية، وتصدر الشهادة بالإنجليزية باتجاه مضبوط و`direction="ltr"` على QR عند تمرير `?locale=en`، لكن النص الأصلي الذي كتبه المستخدم/الأدمن داخل هذه الحقول يظهر كما أُدخل.

### 3.2. ترويسة `Vary: Cookie` في Next.js 15 App Router SSR (حالة: `PARTIAL`)
- **الملاحظة التقنية الفعلية**: في `apps/web/next.config.ts` تم تعريف `{ key: 'Vary', value: 'Cookie' }`، كما تم تفعيل `res.vary('Cookie, Accept-Language')` في `apps/api/src/main.ts`.
- عند التحقق الفعلي بالمتصفح والطلبات المباشرة في الاختبار #4، تُصدر مسارات `/api/v1/*` ترويسة `Vary` المحتوية على `Cookie, Accept-Language` بالكامل.
- أما صفحات App Router HTML (`/cart`, `/login`, `/courses`, إلخ)، فإن ملف القالب الداخلي لـ Next.js `15.5.29` (`node_modules/next/dist/build/templates/app-page.js:294`) يستدعي `res.setHeader('Vary', varyHeader)` غير المشروط مما يستبدل ترويسة `Vary` بقائمة `rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch`.
- **البديل الآمن العامل فعليًا**: لأن `RootLayout` يقرأ `cookies()`، يفرض Next.js على هذه الصفحات ترويسة `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`، وهو ما يمنع تخزينها في الـ CDN أو المتصفح بين لغتين، وقد تم إثبات عزل جلسات `AR` و`EN` و`Guest` المتزامنة في Playwright.
- **ملاحظة نشر إنتاجي مستقبلية**: إذا استُخدم Reverse Proxy (مثل Nginx / Cloudflare) يفرض كاش إضافيًا، يجب الإبقاء على احترام `Cache-Control: private, no-store` أو إضافة `Vary: Cookie` على طبقة الـ Proxy نفسها.

### 3.3. النصوص القانونية في `/terms` و`/privacy` (حالة: `PARTIAL`)
- عناوين الصفحات وميتاداتا SEO وإشعار اللغة الإنجليزية مترجمة ومفحوصة، بينما يظل النص القانوني المرجعي الملزم (`BoslaLegalBody`) بالعربية حتى توفير واعتماد صياغة قانونية رسمية بالإنجليزية من العميل.

### 3.4. معاينة نصوص `t()` عندما تختلف لغة واجهة المحرر عن لغة المحتوى المحرَّر
- شوهد في لقطة `04-editor-en-chrome-ar.png`: عندما يكون شريط المحرر نفسه بالعربية (`uiLocale = 'ar'`) ويبدّل المدير لغة **المحتوى المحرَّر** إلى الإنجليزية (`editorContentLocale = 'en'`)، تتحول كل النصوص المربوطة بـ `liveConfig` والروابط والأزرار المحرَّرة إلى الإنجليزية وتعمل بانسيابية، بينما تظل بعض التسميات المعتمدة على fallback `t(...)` في القوائم (مثل `home.nav.allCourses`) معروضة بلغة واجهة المحرر (`ar`) أثناء المعاينة فقط؛ أما للزائر الإنجليزي الفعلي (`uiLocale = 'en'`) فتظهر باللغة الإنجليزية (`All Courses`).

### 3.5. الحدود التشغيلية لنظام التوظيف وفحص السير الذاتية (حالة: `PARTIAL`)
- **التحقق الأمني المُثبت**: `inspectAndValidateCvFile` في `cv-security.ts` (معزّز بـ `cv-security.spec.ts` و`careers.integration.test.ts`) يتحقق من الامتداد والحجم وMagic Bytes وبنية OOXML ويرفض ملفات `/JavaScript` و`/OpenAction` و`word/vbaProject.bin` وقنابل ZIP، ويحفظ السير الذاتية في مجلد `private-cvs/` خارج `public/` وNginx مع تنزيل موقّع بـ HMAC ومنفصل النطاق (`signCvDownloadToken`).
- **القيود التشغيلية الواجب معرفتها قبل الإطلاق**:
  1. **عدم وجود محرك مكافحة فيروسات (ClamAV Daemon) داخل الحاوية**: الفحص الحالي هيكلي وبروتوكولي ضد السكربتات والماكرو؛ لبيئة إنتاج عالية الحساسية يوصى بفحص إضافي على المضيف أو ربط ClamAV جانبي.
  2. **إشعارات SMTP البريدية**: تم اختبار إرسال الإيصال والبريد الإداري على خادم SMTP تجريبي محلي في التكامل، بينما يعتمد البريد الفعلي على تعبئة بيانات SMTP الحية للمالك من `.env` أو لوحة الإدارة.
  3. **سياسة الاحتفاظ (`retentionDays`)**: تُحفظ الإعدادات وتدعم الحذف اليدوي الفوري للطلبات القديمة من الإدارة دون مهمة Cron مجدولة للحذف التلقائي الصامت حالياً.

### 3.6. الإطلاق الإنتاجي النظيف والبيانات المطلوبة من المالك (حالة: `PARTIAL` قبل النشر الحي)
- **تغطية الكود والتوثيق**: عُطِّل `AUTO_SEED_ON_EMPTY` في `docker-compose.yml` و`docker-compose.prod.yml` و`api-entrypoint.sh`، وتم حماية `seed.ts` من التشغيل في `NODE_ENV=production`، وبناء البذرة الإنتاجية النظيفة (`packages/db/prisma/seed-production.ts` عبر `npm run db:seed:prod`) وأداة تنظيف Demo (`infrastructure/scripts/prod-cleanup.ts`) وقالب [`.env.production.example`](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/.env.production.example) وخطة التشغيل والاسترجاع [`docs/DEPLOYMENT_PRODUCTION_PLAN_AR.md`](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/DEPLOYMENT_PRODUCTION_PLAN_AR.md)، وإزالة أرقام وإيميلات وروابط Demo من الواجهة العامة مع توفير `robots.ts` و`sitemap.ts`.
- **حدّ التحقق**: فُحصت ملفات Docker وCompose ونُصوص الدخول سكونياً واختُبر `seed-production.ts` و`prod-cleanup.ts` على PostgreSQL فعلي، ولم يجرِ تشغيل حاويات Docker أو ربط الخادم الحي لأن القيم الحية التالية لا بد أن يوفرها المالك عند النشر:
  - الدومين الحقيقي وشهادة TLS (`APP_URL`, `API_URL`, `CORS_ORIGINS`, `WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGIN`, `ALLOWED_STREAM_ORIGINS`).
  - المفاتيح التشفيرية الإنتاجية (`SESSION_SECRET`, `RECOVERY_CODE_PEPPER`, `PLAYBACK_TOKEN_SECRET`, `POSTGRES_PASSWORD`).
  - بيانات حساب المالك الأول `SUPER_ADMIN` (`BOSLA_OWNER_FULL_NAME`, `BOSLA_OWNER_PHONE`, `BOSLA_OWNER_EMAIL`, `BOSLA_OWNER_PASSWORD`).
  - مفاتيح **Paymob Live**، وبيانات **Google OIDC**، وخادم **SMTP** الفعلي، وقنوات التواصل الرسمية + الصياغة القانونية الإنجليزية المعتمدة لـ `/terms` و`/privacy`.

---

## 4. ملخص نتائج التحقق المنفذة بعد آخر تعديل

| الفحص | الأمر المنفذ | النتيجة الفعلية |
|---|---|---|
| فحص الأنواع (`Typecheck`) | `npm run typecheck` (7 workspaces) | **نجح بالكامل (Exit 0)** |
| التدقيق البرمجي (`Lint`) | `npm run lint` (4 workspaces: `shared`, `api`, `worker`, `web`) | **نجح بالكامل (0 أخطاء / Exit 0)** |
| البناء الكامل (`Build`) | `npm run build` (7 workspaces + `tsconfig.seed.json` + Next.js `15.5.29` production) | **نجح بالكامل (Exit 0)** |
| اختبارات الوحدة (`Unit`) | `npm run test:unit` | **16 ملفاً / 93 اختباراً ناجحاً** (`@bosla/shared`: 4/48، `@bosla/api`: 10/41، `@bosla/worker`: 2/4) |
| اختبارات التكامل (`Integration`) | `npm run test:integration` (`vitest run test --no-file-parallelism`) | **11 / 11 ملفاً — 60 / 60 اختباراً ناجحاً (`354.95s`)** |
| اختبارات E2E (دفعة أ) | `careers-system`, `course-intro-video`, `gap-closure-verification`, `platform-expansion`, `upgrade-verification` | **12 / 12 ناجح (`4.5m`)** |
| اختبارات E2E (دفعة ب) | `bosla`, `community`, `enterprise-v1_2`, `feature-audit`, `homepage-redesign`, `launch-remediation-ux-sec`, `navy-fonts-onsite-editor`, `ux-live-editor-paymob` | **23 / 23 ناجح (`6.3m`)** |
| استثناء مقصود | `launch-audit-ux-perf.spec.ts` | **لم يُشغَّل** (للحفاظ على أدلة `docs/launch-audit/` الأصلية) |
