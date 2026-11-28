# تحليل الفجوات وتصنيف الأولويات — منصة BOSLA Academy
**Gap Analysis & Release Blocking Classification**

- **تاريخ التحليل:** 2026-11-28
- **المرجع المصدري:** `feat/navy-inline-live-editor` (`6658954e5df79ed2194b93e5a6d68a90d943b6d9` / `checkpoint-pre-launch-audit`)
- **استثناء النطاق المؤكد:** ميزة **التفريغ النصي الذكي (`AI Transcription`) مستبعدة عمداً** من هذا التحليل وتُعد خارج نطاق الإطلاق.

---

## الفئة 1: موانع الإطلاق الفورية (`Release Blocker — Must Fix Before Go-Live`)

لا يمكن الإطلاق التجاري العام أو تفعيل الدفع الحقيقي مع وجود أيٍّ من الفجوات التالية:

| المعرف | الفجوة | السبب | الأثر (Impact) | الحد الأدنى المطلوب للتنفيذ | الاعتماديات |
|---|---|---|---|---|---|
| **GAP-BLK-01** | ثغرات IDOR الكاملة في `InstructorService` و`LmsAdvancedService` (`AUD-SEC-01`, `02`, `05`) | عدم التحقق من ملكية `course.instructorId` و`videoAsset.instructorId` في تعديل/حذف الدروس وربط الفيديو والحضور وبنك الأسئلة والتصحيح اليدوي | تخريب مناهج أي مدرب، سرقة أصول فيديو خاصة، وتزوير درجات الاختبارات والشهادات | إضافة حواجز ملكية إلزامية (`courseId + instructorId`) في جميع دوال `InstructorService` و`LmsAdvancedService` مع اختبارات رفض `403/404` | قاعدة البيانات + وحدة المدرب وLMS |
| **GAP-BLK-02** | ثغرة منح B2B دورات مدفوعة بقيمة 0 ج.م دون عقد (`AUD-SEC-03`) | `OrganizationsService.bulkEnrollMembers` ينشئ `DirectPurchase(0 EGP)` لأي دورة دون `OrganizationContract` أو فحص سقف مقاعد | فتح جميع الدورات المدفوعة مجاناً لأي مسؤول مؤسسة وإبقاء الوصول حتى بعد انتهاء العقد | التحقق من وجود `OrganizationContract` نشط يغطي الكورس وسقف المقاعد، وإصدار استحقاق مرتبط بالعقد فقط بدل `DirectPurchase(0)`؛ واشتراط موافقة العضو في `assignMember` | حسم قرار سياسة العقود B2B في `BUSINESS_DECISIONS_REQUIRED.md` |
| **GAP-BLK-03** | انفصام إعدادات وتشفيرات Paymob بين لوحة الأدمن ومحرك الدفع (`AUD-SEC-04`) | `LiveEditorAndPaymobService` يكتب under `'PAYMOB'` + `PAYMOB_CONFIG_ENCRYPTION_KEY`؛ و`PaymobClient` يقرأ `'paymob'` + `PAYMENT_GATEWAY_ENCRYPTION_KEY` | مفاتيح Paymob الحية المضافة من لوحة الأدمن لن تُقرأ مطلقاً عند الدفع | توحيد `providerKey` ومفتاح التشفير في helper مشترك واحد + اختبار تكامل يثبت قراءة ما يُحفظ من الواجهة + التحقق النهائي من Sandbox | مفاتيح Paymob الفعلية (من العميل) |
| **GAP-BLK-04** | إغلاق وصول المشتري الدافع عند إلغاء نشر الكورس وحذف مشترياته عند الحذف (`AUD-SEC-08`, `09`) | `evaluateCourseAccess` يختبر `isCoursePublished` قبل `directPurchasedCourseIds`، و`deleteCourse` لا يمنع الحذف مع وجود `DirectPurchase`/`OrderItem` | حرمان متدربين دفعوا أموالهم أو مسح إثباتات شرائهم من القاعدة | تمرير `directPurchasedCourseIds` قبل فحص `isCoursePublished`؛ ومنع حذف أي دورة لها مشتريات/طلبات/عمولات واستبداله بالأرشفة | `packages/shared/src/entitlements.ts` و`AdminService` |
| **GAP-BLK-05** | استغلال المعاينة المجانية لكشف Zoom + تخطي المشاهدة + تقييمات غير المسجلين (`AUD-SEC-06`, `07`) | `saveLessonProgress` ينشئ تسجيلاً للدورة في درس معاينة ويكشف `manualMeetingUrl`؛ وقبول `isCompleted: true` بدون نبضات مشاهدة؛ وتقييم مفتوح لغير المسجلين | سرقة روابط البث المباشر المدفوعة، استخراج شهادات إتمام بلا مشاهدة، وتشويه تقييمات الدورات | منع إنشاء `CourseEnrollment` من المعاينة المجانية، عزل `manualMeetingUrl` للمشتركين، ربط الإكمال بنسبة مشاهدة من `VideoWatchEvent`، واشتراط تسجيل فعلي في `submitProgramInstructorReview` | `LearningService` |
| **GAP-BLK-06** | تسريب بيانات عملاء CRM (PII) وحقن حالة الصفقة بدون مصادقة (`AUD-SEC-10`) | `/crm/public/leads` يقبل `pipelineStageKey` من الزائر ويعيد `existingLeadName` عند التكرار | كشف أسماء العملاء المؤسسيين عبر استعلام أرقام الهواتف وإفساد مسار المبيعات | فصل `publicCrmLeadSchema` (إجبار مرحلة `NEW` وإسقاط `leadScore`) وإخفاء `existingLeadId`/`existingLeadName` من الرد العام | `CrmController` و`CrmService` |
| **GAP-BLK-07** | استمرار الجلسات القائمة بعد القفل الأمني + فرض أسرار الإنتاج + ترويسات الأمان (`AUD-SEC-13` + V3.2/V14.4) | `SessionAuthGuard` يغفل `lockedUntil`؛ أسرار fallback ثابتة في التطوير قد تشتغل بالإنتاج؛ غياب `headers()` في `next.config.ts` و`CSP`؛ ثغرة `zod` runtime `GHSA-mrhx-c7xc-m3w5` | إمكانية استمرار مهاجم يحمل جلسة مسروقة بعد قفل الحساب، أو تشغيل الإنتاج بأسرار افتراضية، وغياب حماية المتصفح | فحص `lockedUntil` في `SessionAuthGuard`، حظر الإقلاع بأسرار افتراضية في `NODE_ENV=production` وفرض `COOKIE_SECURE=true`، ترقية `zod`، إضافة ترويسات الأمان (`CSP`, `X-Frame-Options`, `nosniff`, `Referrer-Policy`) وتعطيل Swagger في الإنتاج | متغيرات بيئة الإنتاج الحقيقية |
| **GAP-BLK-08** | عطل فحص الصحة `Health` (`AUD-OPS-01`) + فشل `retranscode` لغياب `ffmpeg` في `Dockerfile.api` | `/health` يرجع HTTP `200` عند سقوط DB/Redis؛ و`retranscodeVideoAsset` يشغل `ffmpeg` داخل حاوية API الفاقدة له | لن يكتشف Coolify/Nginx تعطل القاعدة؛ وسينهار إعادة التقطيع دائماً في الإنتاج | إرجاع HTTP `503` في `HealthController` عند تعطل أي اعتماد حيوي، وتحويل `retranscode` لإرسال مهمة عبر BullMQ Worker فقط | Docker Compose / Worker |
| **GAP-BLK-09** | خلل بوابات الأدوار (`ACADEMY_MANAGER` `403`, `SUPER_ADMIN` `/api/revalidate` `403`, وغياب `middleware.ts`) (`AUD-SEC-12`) | تعارض `@Roles('ADMIN')` مع مصفوفة `ACADEMY_MANAGER`؛ وتقييد `/api/revalidate` على `ADMIN` فقط | عجز مدير الأكاديمية عن إدارة الدورات والشهادات، وفشل نشر تحديثات Live Editor عند استخدام حساب `SUPER_ADMIN` | دعم الصلاحيات/الأدوار المتوافقة في `AdminController` و`/api/revalidate`، ومواءمة واجهة `SUPPORT`، وإضافة حماية/إعادة توجيه واضحة لصفحات الإدارة والمدرب | `Guards`, `RevalidateRoute`, `Web Router` |
| **GAP-BLK-10** | شروط جاهزية البنية التشغيلية والمالية الحية (النسخ الاحتياطي المجدول عن بُعد + SMTP + TLS/DNS + استعادة الاختبارات) | النسخ الاحتياطي محلي فقط دون جدولة، غياب `.github/workflows`، عدم اختبار SMTP/Paymob/TLS الحية، وفشل 12/20 E2E بسبب محددات قديمة | فقدان بيانات لا يمكن استرداده إذا تعطل VPS؛ فشل رسائل التحقق واسترداد البريد؛ وانعدام شبكة أمان آلية قبل أي نشر | جدولة `backup-db.sh` و`backup-media.sh` مع نسخ لخارج السيرفر، إضافة pipeline CI للفحص قبل النشر، توثيق/اختبار SMTP وTLS وPaymob Live، وتحديث محددات Playwright E2E المتوقفة (`12` اختباراً) لتعمل كاملة بـ `PASS` | استضافة Hostinger/Coolify + حساب SMTP + Cloudflare/S3 |

---

## الفئة 2: مطلوب لميزة محددة (`Required for Specific Feature`)

لا يعطل إطلاق القراءة/البيع الأساسي إن عُطّلت الميزة مؤقتاً، لكنه **مانع لتفعيل تلك الميزة تحديداً**:

| المعرف | الفجوة | السبب | الأثر (Impact) | الحد الأدنى المطلوب للتنفيذ | الاعتماديات |
|---|---|---|---|---|---|
| **GAP-FEA-01** | غياب قفل التزامن التلقائي لشهادات الدبلومات + عدم تحقق `requestCompetencyCertificate` من الاكتمال | `Diploma` auto-cert دون `pg_advisory_xact_lock`؛ وطلب الشهادة لا يفحص إنهاء الدبلومة/المسار | إصدار شهادات مكررة أو شهادات كفاءة لغير المكتملين | تطبيق قفل `pg_advisory_xact_lock` على الدبلومات وربط الأهلية بإتمام الشروط المطلوبة | `LearningService` + `CertificateHelper` |
| **GAP-FEA-02** | قراءة `Subscriber Q&A` دون تسجيل دخول أو اشتراك (`AUD-SEC-11`) | مسار `GET /community/subscribers/questions` محمي بـ `OptionalSessionAuthGuard` فقط | تسرب أسئلة مجتمع المشتركين المدفوع للزوار والروبوتات | استبدال الحارس بـ `SessionAuthGuard` والتحقق من اشتراك نشط قبل إرجاع قائمة الأسئلة | `CommunityController` & `CommunityService` |
| **GAP-FEA-03** | غياب فحص Magic Bytes لرفع الفيديو وقبول ملفات `.html` في المرفقات (`AUD-SEC-14`) + حذف رابط OAuth بدون nonce | رفع الفيديو لا يفحص ترويسة MP4/MKV، والمرفقات تسمح بـ `.html`، وGoogle OAuth `state` بلا كوكي أحادي الاستخدام | إهدار مساحة قرص/Worker بملفات تالفة واحتمال مخاطر OAuth CSRF | فحص Magic Bytes لحاويات الفيديو، قصر امتدادات المرفقات على القائمة البيضاء الآمنة (`pdf`, `docx`, `xlsx`, `pptx`, `zip`, صورة)، وربط OAuth `state` بـ HttpOnly cookie أحادي الاستخدام | `VideoService` & `AuthService` |
| **GAP-FEA-04** | صفحات `/about` و`/privacy` و`/terms` تتجاهل `cmsPage.bodyAr` | المكونات تقرأ العنوان فقط أو تتجاهل النص المحرر وتطبع فقرات ثابتة | أي تعديل قانوني أو تعريفي في `/admin/cms` لن يظهر للمستخدمين | عرض `cmsPage.bodyAr` المعقم من لوحة CMS مع الإبقاء على النص الحالي كـ fallback فقط عند الفراغ | `apps/web/src/app/{about,privacy,terms}/page.tsx` |
| **GAP-FEA-05** | تعارض `Throttler` العام (`180/min`) مع بث مقاطع HLS `.ts` واستخدام `next start` مقابل `standalone` | كل مقطع HLS يستهلك حد الـ IP الموحد، وشبكات المدارس/المزارع (NAT) ستصطدم بـ 429 | انقطاع البث لدى المتدربين خلف IP مشترك | استثناء أو رفع سقف مسار البث الموقّع (`/video/stream/*`) في Throttler وتشغيل الإنتاج عبر `node .next/standalone/server.js` | `AppModule` & `Dockerfile.web` |

---

## الفئة 3: تحسين ما بعد الإطلاق (`Post-Launch Improvement`)

مهم للأداء والتوسع وجودة التشغيل دون منع الإطلاق الأولي في حال تطبيق المجموعتين السابقتين:

| المعرف | الفجوة | السبب | الأثر (Impact) | الحد الأدنى المطلوب للتنفيذ | الاعتماديات |
|---|---|---|---|---|---|
| **GAP-OPT-01** | غياب إزالة تكرار مهام تقطيع الفيديو (`jobId` deduplication) وتحديد صرامة `retranscode` | `enqueueVideoTranscode` لا تمرر `jobId` فريد حسب `videoAssetId` | إمكانية إرسال عدة مهام FFmpeg متكررة لنفس الفيديو على خادم بنواة واحدة | تمرير `jobId` محدد أو قفل حالة `PROCESSING` قبل الإضافة للطابور | `RedisService` & `Worker` |
| **GAP-OPT-02** | حجم فيديو الهيرو للديسكتوب (`~3.97 MB`), أحداث الخطوط (`40` استجابة), و`images: { unoptimized: true }` | تحميل `4.16 MB` فيديو مع تعطيل ضغط Next Image وحزم `/learn/[slug]` (`391 kB`) و`/admin/*` (`323 kB`) | بطء استهلاك البيانات على الشبكات المتوسطة وارتفاع زمن التفاعلية | إعادة ضغط فيديو الديسكتوب (~1.5–2 MB)، تفعيل محسن صور مناسب أو صيغ WebP تلقائية، ومراجعة تكرار طلبات الخطوط وتقسيم حزمة مشغل الدروس | `next.config.ts` & Media assets |
| **GAP-OPT-03** | غياب إغلاق آلي للـ Graceful Shutdown في الـ API، وتسامح أخطاء `AuditService` الثانوية، وربط `OOM/Queue Alerting` | خادم KVM1 ذو `2.41 GB` RAM لا يتحمل تسرب مهام FFmpeg أو تعبئة السجلات | صعوبة استكشاف الأخطاء لاحقاً تحت الحمل المرتفع | تدوير سجلات Docker (`logrotate` / compose `logging`), تنبيه مساحة القرص، وفصل أو تخفيف تسامح `AuditService` إذا تعثر مؤقتاً | `docker-compose.prod.yml` & `CoreModule` |
| **GAP-OPT-04** | إزالة أو تحديث التوثيق المتعارض (`PRODUCT.md`) واعتماد دليل تشغيل موحد | بقاء مواصفات بوابة الهيرو القديمة داخل `PRODUCT.md` مع تضارب مسارات وثائق النشر | إرباك المطورين أو فرق التشغيل الجديدة | تحديث `PRODUCT.md` وتوثيق مسارات الإدارة الحديثة وإجراء استعادة النسخ | فريق المنتج والتشغيل |

---

## الفئة 4: اختياري / خارج النطاق (`Optional / Out-of-Scope`)

| المعرف | العنصر | التوضيح |
|---|---|---|
| **GAP-OUT-01** | **التفريغ النصي الذكي (`AI Transcription`)** | مستبعد صراحةً من متطلبات الإطلاق ونطاق التحليل (المنصة تدعم الترجمة WebVTT المعيارية عبر سكربتات/ملفات). |
| **GAP-OUT-02** | التوسع لمناطق سحابية متعددة / CDN مدفوع عالمي قبل التحقق من ضغط الترافيك الفعلي | كافٍ حالياً تشغيل CDN مثل Cloudflare أمام Nginx عند الإطلاق مع الترقية لاحقاً إذا نمت أعداد المشاهدين المتزامنين. |
