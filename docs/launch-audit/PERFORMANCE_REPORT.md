# تقرير الأداء والحمل والجاهزية التشغيلية — منصة BOSLA Academy
**Performance, Load Benchmark, Bundle Audit & Deployment Readiness Report**

- **تاريخ التقرير:** 2026-11-28
- **المرجع المصدري:** `feat/navy-inline-live-editor` (`6658954e5df79ed2194b93e5a6d68a90d943b6d9` / `checkpoint-pre-launch-audit`)
- **حكم الجاهزية التشغيلية:** **غير جاهز للإطلاق (`NOT READY`)** — لأسباب حاسمة في فحص الصحة (`Health`), تقطيع الفيديو في `Dockerfile.api`, غياب CI/CD والنسخ الاحتياطي المجدول عن بُعد، وحدود الموارد `1 vCPU / 2.41 GB RAM` المذكورة في وثائق الاستضافة المحلية.

---

## 1. قياسات الواجهة وحزم الإنتاج (`Next.js 15.5.29` Production Build)

تم تنفيذ بناء الإنتاج الفعلي `npm run build --workspace=@bosla/web` (`exit 0`, **65 مساراً**) من [web-production-build.log](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/launch-audit/evidence/web-production-build.log):

| المسار / المجموعة | Route JS Size | First Load JS | ملاحظات |
|---|---|---|---|
| **Shared JS by all** | — | **104 kB** | `chunks/18` (`46.9 kB`) + `chunks/87c73c54` (`54.2 kB`) + أخرى (`2.58 kB`) |
| **الرئيسية `/`** | `81.1 kB` | **249 kB** | تشمل GSAP + Lenis + مكونات الكتالوج والهيرو |
| **مشغل الدروس `/learn/[slug]`** | `199 kB` | **391 kB** | أثقل مسار متدرب (hls.js + مشغل + مجتمع/اختبارات) |
| **لوحة الإدارة `/admin/*` (22 مساراً)** | `262–516 B` | **323 kB** | حزمة Shell إدارية مشتركة ثقيلة نسبياً |
| **لوحة المدرب `/instructor`** | `11.5 kB` | **218 kB** | معالج الرفع والمناهج |
| **شركاء النجاح `/partner-apply`** | `5.79 kB` | **187 kB** | — |
| **البائع `/seller` / المؤسسة `/org`** | `9.85 kB` / `7.31 kB` | `155 kB` / `153 kB` | — |
| **كتالوج الدورات `/courses` و`/pricing`** | `6.68 kB` / `5.24 kB` | `142 kB` / `141 kB` | — |
| **نقطة `/api/revalidate`** | `133 B` | `104 kB` | — |

- **ملاحظة تشغيلية مهمة في البناء:** `next.config.ts` يستخدم `output: 'standalone'`. عند التشغيل عبر `next start` ظهر تحذير `next start does not work with "output: standalone" configuration. Use "node .next/standalone/server.js" instead` (يجب أن يطابق الـ `CMD` في `infrastructure/docker/Dockerfile.web`).
- **ملاحظة على صور المشروع:** `images: { unoptimized: true }` في `next.config.ts` يلغي تحسين/تحويل `WebP`/`AVIF` التلقائي من Next.js، ما يرفع استهلاك الباندويث لأغلفة الدورات الكبيرة.

---

## 2. قياسات متصفح Chromium الفعلية (`Core Web Vitals` والوسائط)

تم القياس آلياً عبر [launch-audit-ux-perf.spec.ts](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/apps/web/e2e/launch-audit-ux-perf.spec.ts) وحُفظت القيم الدقيقة في [web-ux-perf-audit.json](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/launch-audit/evidence/web-ux-perf-audit.json) على الصفحة الرئيسية `/` بعد الإنتاج المحلي (`local-production-next-start`):

| المؤشر | القيمة المقاسة | التقييم / الملاحظة |
|---|---|---|
| **TTFB** | `70 ms` | ممتاز محلياً (يعتمد لاحقاً على قرب VPS ومزامنة قاعدة البيانات) |
| **FCP (First Contentful Paint)** | `516 ms` | ممتاز |
| **LCP (Largest Contentful Paint)** | `516 ms` (`IMG` poster) | ممتاز بفضل صورة الـ Poster كعنصر أول بدلاً من انتظار الفيديو |
| **CLS (Cumulative Layout Shift)** | `0.0031` | ممتاز (`< 0.1` بمسافة كبيرة) |
| **DOMContentLoaded / Load Event** | `998 ms` / `1,155 ms` | جيد جداً |
| **DOM Node Count** | `1,310` عقدة | مقبول لصفحة طويلة غنية بالأقسام |
| **فيديو الهيرو (Desktop / Mobile MP4 — `206`)** | Desktop: `4,160,115` بايت (`~3.97 MB`) / Mobile: `829,742` بايت (`~0.79 MB`) | ملف الموبايل خفيف (`0.79 MB`)، لكن ملف الديسكتوب (`3.97 MB`) يستحق ضغطاً إضافياً أو تأجيلاً لشبكات 3G/4G الأبطأ |
| **الخطوط المحملة** | `IBM Plex Sans Arabic` مفعل؛ `40` حدث استجابة لـ `8` ملفات `.woff2` | `preload: false` مطبّق للخطوط الأربعة الأخرى في `bosla-fonts.ts`؛ عدد أحداث شبكة الخطوط (`40`) يستحق مراجعة تكرار الطلب/التكوين |
| **طلبات السكربتات** | `76` طلب سكربت (`2,840` بايت عبر `content-length` الظاهر) | قياس `content-length` لم يشمل الأحجام المشفرة/المقطعة `chunked` من `next start`؛ مرجع الحجم الدقيق هو جدول البناء (`249 kB` First Load على `/`) |

---

## 3. اختبارات الحمل الخادمي (3 مسارات منفصلة — `Isolated Benchmarks`)

نُفذت المسارات الثلاثة في [launch-audit-poc.integration.test.ts](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/apps/api/test/launch-audit-poc.integration.test.ts) وسُجلت النتائج الخام في [active-audit-poc-results.json](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/launch-audit/evidence/active-audit-poc-results.json):

### المسار (A): تصفح الواجهة العامة والمتجر المتزامن
- **الحمل:** `45` طلباً إجمالياً في دفعات تزامن بحجم `15` طلباً متزامناً.
- **النتيجة:** `0` أخطاء (`0%`)، زمن الدفعة المتزامنة `167.67 ms`، **`p50: 38.19 ms` | `p95: 165.10 ms` | `p99: 167.02 ms`** (`min: 9.87 ms`, `max: 167.02 ms`).

### المسار (B): بث فيديو HLS وقوائم التشغيل والمقاطع (Authenticated)
- **الحمل:** `40` طلباً متوالياً/متداخلاً على manifest والمقاطع الموقّعة.
- **النتيجة:** `0` أخطاء (`0%`)، **`p50: 35.16 ms` | `p95: 49.17 ms` | `p99: 69.28 ms`**.
- **تنبيه حقيقي عند التزامن الفعلي:** إعداد `ThrottlerModule` العام في `apps/api/src/app.module.ts:32` يقيّد **كل IP بـ `180` طلباً في الدقيقة** في غير بيئة `test`. نظراً لأن تشغيل مقاطع HLS `.ts` يمر عبر نقاط تحقق الـ API قبل إعادة التوجيه الداخلي لـ Nginx، فإن تنقّل متدرب أو دخول عدة متدربين من نفس شبكة المؤسسة/المزرعة (NAT) قد يتجاوز `180 req/min` ويواجه خطأ `429 Too Many Requests` أثناء مشاهدة الدرس!

### المسار (C): ترميز وتقطيع الفيديو (`Real FFmpeg HLS Transcoding`)
- **مدخل الاختبار:** فيديو حقيقي `1280x720` بطول `2` ثانية؛ المخرجات: `480p` (`852x480`, `1,128,000 bps`) + `720p` (`1280x720`, `2,528,000 bps`) بإجمالي حجم `389,860` بايت.
- **النتيجة:** زمن التقطيع الفعلي `1,098.36 ms`؛ استهلاك عملية Node المحيطة: `rssMemoryMB: 226.24 MB`, `heapUsedMB: 66.24 MB`, `rssDeltaMB: 0.06 MB`.
- **تقدير مخاطر الموارد على خادم الإنتاج المحدود (`KVM1`):**
  - استناداً إلى [DEPLOYMENT_ROOT_CAUSE_AUDIT.md](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/DEPLOYMENT_ROOT_CAUSE_AUDIT.md)، الخادم المستهدف ذو ذاكرة `~2.41 GB RAM` ونواة واحدة (`1 vCPU`). تقطيع فيديو `2s` استغرق `~1.1s` CPU بعملية متسلسلة (`FFMPEG_THREADS=1`, `WORKER_CONCURRENCY=1`). وبالتالي فإن تقطيع فيديو محاضرة `1080p` مدتها `30` دقيقة سيستهلك CPU كاملاً لعشرات الدقائق وسيرفع احتمال ضغط الذاكرة (`OOM`) ما لم تُفرض حدود حاويات صارمة وتشغيل `ffmpeg` حصراً في حاوية `worker` المنفصلة.
  - **ثغرة تعارض حقيقية:** مسار إعادة التقطيع `retranscodeVideoAsset` في `VideoService` يشغّل `ffmpeg` داخل عملية **API**، لكن `infrastructure/docker/Dockerfile.api` **لا يثبّت `ffmpeg`** (موجود فقط في `infrastructure/docker/Dockerfile.worker`)!

---

## 4. فحص النسخ الاحتياطي والاستعادة والموثوقية (`Backup/Restore & Ops`)

### اختبار النسخ الاحتياطي والاستعادة المعزول (`PASSED`)
- **النطاق المنفذ:** نسخ قاعدة `bosla_launch_audit_db` (`users: 20, courses: 8, membershipPlans: 2, categories: 9`) واستعادتها فعلياً إلى قاعدة جديدة معزولة `bosla_restore_verify_db`.
- **النتيجة (`active-audit-poc-results.json`):** `PASSED_IN_ISOLATED_DB` خلال `2,547 ms` بحجم ملف نسخة `3,514` بايت، واسترجاع كامل `9 / 9` فئات بنجاح.

### الثغرات التشغيلية والبنية التحتية المانعة للإطلاق
1. **فحص الصحة يرجع `200 OK` عند سقوط قاعدة البيانات (`AUD-OPS-01`):**
   - في `apps/api/src/modules/health/health.controller.ts`، عند فشل اتصال PostgreSQL أو Redis، يُرجع الخادم JSON بالحقل `status: "degraded"` ولكن برمز HTTP **`200`** وليس **`503 Service Unavailable`**، مما يخدع Docker healthcheck وNginx/Coolify ويمنع استبدال/إيقاف توجيه الترافيك إلى حاوية معطلة.
2. **غياب تام لخطوط النشر والفحص الآلي (`CI/CD`):**
   - مجلد `.github/` غير موجود إطلاقاً في المستودع (`Test-Path .github -> False`)؛ لا توجد اختبارات بوابة آلية قبل الدمج أو بناء صور Docker موقّع.
3. **النسخ الاحتياطي يدوي ومحلي فقط:**
   - السكربتان `infrastructure/scripts/backup-db.sh` (`pg_dump | gzip -9`) و`backup-media.sh` غير مربوطين بأي `cron` أو خدمة جدولة، ويخزنان النسخ على القرص المحلي للخادم نفسه (نقطة فشل واحدة عند تعطل القرص/VPS).
4. **ملاحظة كفاءة التسجيل والتكرار في الموارد:**
   - `AuditService.log` يعتمد `prisma.auditLog.create` المتزامن في مسارات متعددة دون آلية تمرير/تسامح مع الأخطاء الثانوية إن ثقلت القاعدة؛ كما أن `enqueueVideoTranscode` (`apps/api/src/core/redis.service.ts:106-123`) لا يمرر `jobId` موحداً (`deduplication`)، مما قد يسمح بتكرار تقطيع نفس الأصل عند ضغط الزر مرتين.
5. **نقاط غير مختبرة لقيود البيئة (`BLOCKED_SCOPE`):**
   - إرسال البريد الفعلي (`SMTP` الحي)، شهادة HTTPS الحية على الدومين (`DNS/TLS/Coolify Proxy`), وتجربة دفع Paymob الحية عبر الشبكة الخارجية.
