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

---

## 4. ملخص نتائج التحقق المنفذة بعد آخر تعديل

| الفحص | الأمر المنفذ | النتيجة الفعلية |
|---|---|---|
| فحص الأنواع (`Typecheck`) | `npm run typecheck` (7 workspaces) | **نجح بالكامل (Exit 0)** |
| البناء الكامل (`Build`) | `npm run build` (7 workspaces + Next.js production) | **نجح بالكامل (Exit 0)** |
| اختبارات الوحدة (`Unit`) | `npm run test:unit` | **4 + 8 + 2 ملفات / 82 اختبارًا ناجحًا** |
| اختبارات التكامل (`Integration`) | `npm run test:integration` | **9 ملفات / 51 اختبارًا ناجحًا (285.35s)** |
| اختبارات E2E — الإغلاق | `npx playwright test e2e/gap-closure-verification.spec.ts` | **4 / 4 ناجح (1.7m)** |
| اختبارات E2E — الانحدار (دفعة أ) | `bosla`, `homepage-redesign`, `launch-remediation-ux-sec`, `navy-fonts-onsite-editor`, `upgrade-verification` | **18 / 18 ناجح (5.3m)** |
| اختبارات E2E — الانحدار (دفعة ب) | `community`, `enterprise-v1_2`, `feature-audit`, `platform-expansion`, `ux-live-editor-paymob` | **10 / 10 ناجح (3.3m)** |
| استثناء مقصود | `launch-audit-ux-perf.spec.ts` | **لم يُشغَّل** (للحفاظ على أدلة `docs/launch-audit/` الأصلية) |
