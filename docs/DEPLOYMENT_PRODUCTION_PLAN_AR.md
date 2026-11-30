# خطة الإطلاق الإنتاجي النظيف والتعافي والاسترجاع (Production Deployment & Rollback Plan) — BOSLA Academy

> **الغرض من هذا الدليل:** توثيق الخطوات القياسية لتشغيل **أكاديمية بوصلة (BOSLA Academy)** على خادم الإنتاج (مثل **Hostinger KVM1** — `1 vCPU / 4 GB RAM` عبر Coolify أو Docker Compose) بقاعدة بيانات إنتاجية نظيفة خالية تماماً من حسابات أو محتوى Demo، مع خطط النسخ الاحتياطي، المراقبة، والاسترجاع الآمن (Rollback).

---

## 1. المتطلبات المسبقة قبل التشغيل (Prerequisites)

قبل رفع الصور أو تشغيل الحاويات على بيئة الإنتاج الحقيقية، يجب توفير القيم الفعلية التالية وتعبئتها داخل مدير المتغيرات البيئية (Coolify / `.env` المحمي) اعتماداً على القالب [`.env.production.example`](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/.env.production.example):

1. **النطاق والشهادة (Domain & TLS/HTTPS):**
   - تحديد الدومين الإنتاجي الفعلي وضبط سجل DNS ليشير إلى الخادم وتفعيل شهادة TLS/HTTPS من Coolify / Traefik.
   - ضبط المتغيرات بدقة: `APP_URL`, `API_URL`, `NEXT_PUBLIC_APP_URL`, `CORS_ORIGINS`, `COOKIE_DOMAIN`, `COOKIE_SECURE=true`, `WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGIN`, `ALLOWED_STREAM_ORIGINS`, `STRICT_STREAM_REFERER=true`.
2. **المفاتيح التشفيرية الإلزامية (`64` محرف Hex عشوائي على الأقل لكل مفتاح):**
   - `SESSION_SECRET`, `RECOVERY_CODE_PEPPER`, `PLAYBACK_TOKEN_SECRET`, و `POSTGRES_PASSWORD`.
3. **بيانات مالك المنصة الأول (`SUPER_ADMIN`) — مطلوبة لتشغيل البذرة الإنتاجية النظيفة:**
   - `BOSLA_OWNER_FULL_NAME`
   - `BOSLA_OWNER_PHONE` (بصيغة E.164 مثل `+201XXXXXXXXX` أو المصرية `01XXXXXXXXX` — تُرفض أرقام Demo)
   - `BOSLA_OWNER_EMAIL` (بريد حقيقي فعّال — تُرفض النطاقات الوهمية أو `example.com`)
   - `BOSLA_OWNER_PASSWORD` (لا يقل عن 12 محرفاً ويجمع بين 3 فئات أحرف/أرقام/رموز على الأقل، ودون كلمات ضعيفة/تجريبية)
4. **بوابة الدفع Paymob Live:**
   - تفعيل `PAYMOB_MODE=live` وتعبئة `PAYMOB_API_KEY`, `PAYMOB_SECRET_KEY`, `PAYMOB_PUBLIC_KEY`, `PAYMOB_INTEGRATION_ID_CARD`, `PAYMOB_INTEGRATION_ID_WALLET`, `PAYMOB_IFRAME_ID`, `PAYMOB_HMAC_SECRET`.
5. **تسجيل الدخول بـ Google OIDC:**
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, مع تثبيت `ALLOW_TEST_GOOGLE_TOKENS=false`.
6. **خادم البريد SMTP الفعلي (إشعارات التوظيف، استعادة الحساب، البريد التنبيهي):**
   - تعبئة `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME` (أو ضبطها من لوحة التحكم تحت تبويب **التكاملات والبريد** مع اختبار الإرسال الحي).
7. **بيانات التواصل الرسمية والنصوص القانونية:**
   - رقم الواتساب الرسمي، البريد الرسمي للدعم/التوظيف (`BOSLA_CONTACT_WHATSAPP`, `BOSLA_CONTACT_EMAIL`) وروابط التواصل الاجتماعية داخل Live Editor، بالإضافة إلى مراجعة واعتماد النسخة الإنجليزية الرسمية لصفحتي الشروط والأحكام (`/terms`) والخصوصية (`/privacy`).

---

## 2. الضمانات المعمارية لمنع تسرب بيانات Demo في الإنتاج

تم التحصين متعدد الطبقات لمنع إنشاء أي بيانات تجريبية أو كلمات مرور افتراضية تلقائياً:
- `AUTO_SEED_ON_EMPTY` مضبوط افتراضياً على `false` في `docker-compose.yml` و`docker-compose.prod.yml` و`infrastructure/docker/api-entrypoint.sh`.
- `infrastructure/docker/api-entrypoint.sh` لا يستدعي `ensure-seeded.cjs` إطلاقاً عندما يكون `NODE_ENV=production` حتى لو بقيت إشارات بيئية قديمة.
- السكربت التجريبي `packages/db/prisma/seed.ts` يرفض التنفيذ برمجياً ويرمي خطأً صريحاً عند `NODE_ENV=production` (ما لم يُمرّر متغير تجاوز خطر صريح غير مخصص للإنتاج).
- السكربت الإنتاجي الوحيد المعتمد هو [`packages/db/prisma/seed-production.ts`](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/packages/db/prisma/seed-production.ts) ويُشغَّل عبر الأمر `npm run db:seed:prod`.

---

## 3. وحدات التخزين الدائمة وميزانية الموارد (Hostinger KVM1 — 1 vCPU / 4 GB RAM)

تُحدَّد القيود في [`docker-compose.prod.yml`](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docker-compose.prod.yml) على النحو التالي لضمان استقرار المعالج والذاكرة أثناء التحويل الفيديوي:

| الخدمة | الحد الأقصى للمعالج | الحد الأقصى للذاكرة | التخزين الدائم |
|---|---|---|---|
| `postgres` (PostgreSQL 16) | `0.40` vCPU | `384M` | `bosla_pg_data:/var/lib/postgresql/data` |
| `redis` (Redis 7 AOF) | `0.20` vCPU | `192M` | `bosla_redis_data:/data` |
| `api` (NestJS API) | `0.50` vCPU | `512M` (`--max-old-space-size=384`) | `bosla_media_data:/var/bosla/media` |
| `worker` (BullMQ + FFmpeg) | `0.60` vCPU (`FFMPEG_THREADS=1`) | `768M` (`--max-old-space-size=256`) | `bosla_media_data:/var/bosla/media` |
| `web` (Next.js Web) | `0.50` vCPU | `512M` (`--max-old-space-size=384`) | لا يوجد تخزين محلي دائم |
| `nginx` (Reverse Proxy & X-Accel) | `0.25` vCPU | `96M` | `bosla_media_data:/var/bosla/media:ro` |

### المجلدات الفرعية الواجب ديمومتها داخل `MEDIA_ROOT` (`/var/bosla/media`):
يتم إنشاؤها وتأمين صلاحياتها للمستخدم غير الجذري `node` في `api-entrypoint.sh` و`worker-entrypoint.sh`:
- `uploads-tmp/` (ملفات الرفع المرحلية المؤقتة)
- `sources/` (ملفات الفيديو المصدرية الخام)
- `hls/` (مقاطع البث المجزأة `m3u8` و`ts` — محمية بـ `internal;` في Nginx عبر `/_internal_hls/`)
- `attachments/` (مرفقات الدروس — محمية عبر `/_internal_attachments/`)
- `thumbnails/` (الصور المصغرة الخاصة بالفيديو — محمية عبر `/_internal_thumbnails/`)
- `captions/` (ملفات الترجمة النصية)
- `private-cvs/` (ملفات السير الذاتية للمتقدمين للوظائف — تُقدَّم حصراً عبر API بتوقيع HMAC زمني وصلاحية `careers.applications.manage`، وليست مكشوفة في Nginx ولا في `apps/web/public`)

> **ملاحظة أمنية حول فحص السير الذاتية (CV Malware Notice):** يفحص النظام الصيغ المسموحة (PDF / DOC / DOCX) بالتحقق الفعلي من Magic Bytes وبنية OOXML والروابط النشطة، لكنه **لا يشغل محرك مكافحة فيروسات (ClamAV)** داخل الحاوية؛ يُوصى بتشغيل فحص دوري/بوابة أمان على الخادم المضيف أو ربط ClamAV جانبي عند التوسع لاحقاً. كما أن سياسة الاحتفاظ بالطلبات (`retentionDays`) تدعم الحذف اليدوي المباشر من لوحة الإدارة دون جدولة Cron تلقائية للحذف الصامت حالياً.

---

## 4. خطوات الترحيل والتهيئة النظيفة بالترتيب (Migration & Clean Bootstrap Sequence)

### أ. ترتيب ترحيلات Prisma المعتمدة (`0001` إلى `0015`):
1. `0001_init` .. `0013_live_editor_locale_and_theme` (النظام التعليمي، المالي، RBAC، الفيديو، Live Editor ثنائي اللغة)
2. `0014_careers_applications_and_cv_storage` (الوظائف وطلبات التوظيف ومسار تخزين السير الذاتية)
3. `0015_course_intro_state_and_prod_clean` (حالة مشاهدة/تخطي مقدمة الكورس `CourseIntroState`)

### ب. التشغيل على قاعدة بيانات جديدة فارغة (Fresh Production Server):
1. شغّل `postgres` و`redis` وتأكد من اجتيازهما لفحص الصحة (`docker compose -f docker-compose.prod.yml up -d postgres redis`).
2. نفّذ الترحيلات الآمنة فقط بدون إعادة إنشاء:
   ```bash
   docker compose -f docker-compose.prod.yml run --rm --no-deps api \
     node ./node_modules/prisma/build/index.js migrate deploy --schema=packages/db/prisma/schema.prisma
   ```
3. شغّل التهيئة الإنتاجية النظيفة لإنشاء مصفوفة RBAC + الإعدادات النظيفة + التخطيط الأولي للـ Live Editor (AR/EN) + حساب `SUPER_ADMIN` الوحيد:
   ```bash
   docker compose -f docker-compose.prod.yml run --rm --no-deps api \
     npm run db:seed:prod
   ```
4. شغّل جميع الخدمات (`api`, `worker`, `web`, `nginx`):
   ```bash
   docker compose -f docker-compose.prod.yml up -d
   ```

### ج. تنظيف بيئة ملوثة ببيانات Demo مسبقاً (إذا استُخدمت قاعدة كانت تحوي بذرة تجريبية):
1. أجرِ **فحصاً قرائياً فقط (Dry Run)** أولاً باستخدام [`infrastructure/scripts/prod-cleanup.ts`](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/infrastructure/scripts/prod-cleanup.ts):
   ```bash
   npx tsx infrastructure/scripts/prod-cleanup.ts --dry-run
   ```
2. راجع المخرجات للتحقق من قائمة سجلات Demo (`demoCounts`) مقابل السجلات الحقيقية المحمية (`protectedRealCounts`).
3. نفّذ التنظيف عند التأكد فقط (يتوقف السكربت تلقائياً إذا وُجدت طلبات أو متدربون حقيقيون ما لم يُمرر `--force`):
   ```bash
   npx tsx infrastructure/scripts/prod-cleanup.ts --execute
   ```
4. بعد التأكد من خلو القاعدة من Demo، شغّل `npm run db:seed:prod` لبناء الحساب المالك النظيف وإعدادات الإنتاج.

---

## 5. فحوصات الجاهزية والمراقبة الحية (Health & Verification Checks)

1. **فحص الجاهزية والحياة (Liveness / Readiness):**
   - `GET /api/v1/health/live` -> `200 OK`
   - `GET /api/v1/health/ready` -> `200 OK` (يتحقق من اتصال PostgreSQL وRedis)
   - `GET /api/v1/health` -> حالة الـ API الكاملة
2. **فحص صحة التخزين والوسائط (بعد تسجيل الدخول كـ `SUPER_ADMIN`):**
   - `GET /api/v1/admin/infrastructure/media-health`
   - فحص المساحة الدورية عبر [`infrastructure/scripts/check-disk.sh`](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/infrastructure/scripts/check-disk.sh)
3. **التحقق السريع على الدومين المباشر:**
   - زيارة `/` والتأكد من عدم ظهور أرقام هواتف أو إيميلات وهمية وتبديل اللغة بين `AR` و`EN`.
   - زيارة `/robots.txt` و`/sitemap.xml` والتأكد من منع أرشفة مسارات `/admin` و`/learn` و`/login`.
   - تسجيل الدخول كـ `SUPER_ADMIN` في `/admin` والاطلاع على لوحة Live Editor وإعدادات Paymob / SMTP / Google OAuth.

---

## 6. سياسة النسخ الاحتياطي وتجربة الاستعادة (Backup & Restore Drill)

- **النسخ اليومي لقاعدة البيانات:** جدولة [`infrastructure/scripts/backup-db.sh`](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/infrastructure/scripts/backup-db.sh) يومياً (`pg_dump` مضغوط مع SHA-256 وتشفير اختياري ورفع Offsite عبر S3/R2/rclone واحتفاظ لمدة 14 يوماً).
- **النسخ اليومي لمجلد الوسائط (`MEDIA_ROOT`):** جدولة [`infrastructure/scripts/backup-media.sh`](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/infrastructure/scripts/backup-media.sh) يومياً (`rsync` + أرشيف `tar.gz` شامل لمجلدات `hls/`, `sources/`, `attachments/`, `thumbnails/`, `captions/`, `private-cvs/` مع استثناء `uploads-tmp/`).
- **اختبار الاستعادة الإلزامي قبل أو بعد الترقية:** تشغيل [`infrastructure/scripts/verify-backup-restore.sh`](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/infrastructure/scripts/verify-backup-restore.sh) ضد قاعدة اختبارية معزولة للتحقق من سلامة الاسترجاع وعدم تعطل القاعدة الحية.

---

## 7. خطة الاسترجاع السريع عند الفشل (Rollback Plan)

عند حدوث خطأ حرج بعد النشر:

1. **تجميد التغييرات وتحديد الصورة السابقة السليمة:**
   - ثبّت متغير `BOSLA_IMAGE_TAG` في `.env` على وسم الإصدار المستقر السابق (بدلاً من `latest`) وأوقف الحاويات التطبيقية مع الإبقاء على `postgres` و`redis`:
     ```bash
     docker compose -f docker-compose.prod.yml stop nginx web api worker
     ```
2. **هل تضمن النشر ترحيل قاعدة بيانات (`0014` / `0015`) وتسبب بمشكلة؟**
   - الجداول الجديدة (`career_opportunities`, `career_applications`, `course_intro_states`) وعمود `introVideoId` متوافقة خلفياً مع القراءة، ولكن عند الحاجة لاستعادة نسخة قاعدة البيانات لما قبل النشر:
     ```bash
     # فك الضغط واسترجاع آخر نسخة موثقة SHA-256 من backup-db.sh
     gunzip -c /var/bosla/backups/postgres/bosla_academy_<TIMESTAMP>.sql.gz | \
       docker compose -f docker-compose.prod.yml exec -T postgres psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}"
     ```
   - إذا أُضيفت ملفات وسائط قبل النشر، استرجع مطابقة `MEDIA_ROOT` من `bosla_media_<TIMESTAMP>.tar.gz`.
3. **إعادة تشغيل النسخة المستقرة والتحقق:**
   ```bash
   docker compose -f docker-compose.prod.yml up -d api worker web nginx
   curl -fsS http://127.0.0.1/api/v1/health/ready
   ```
4. **مراجعة سجلات الخطأ (`docker compose -f docker-compose.prod.yml logs --tail=200 api worker`)** قبل إعادة محاولة الترقية.
