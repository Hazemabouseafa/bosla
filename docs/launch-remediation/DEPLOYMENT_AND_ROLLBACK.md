# دليل النشر الإنتاجي والنسخ الاحتياطي وخطة التراجع — BOSLA Academy
**Production Deployment, Environment Security, Migration & Rollback Runbook**

---

## 1. قائمة التحقق الصارمة لمتغيرات بيئة الإنتاج (`.env.production`)

يفرض الخادم دالة [`assertProductionSecurityEnv`](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/packages/config/src/index.ts#L82-L125) عند بدء التشغيل (`NODE_ENV=production`). سيفشل الإقلاع صراحةً (بدون تسريب القيم السرية في السجل) إذا غاب أو ضعف أي متغير مما يلي:

| المتغير | القيد الإلزامي في الإنتاج | ملاحظات |
|---|---|---|
| `NODE_ENV` | `production` | يفعل فحص الأسرار الصارم ويعطل Swagger افتراضياً. |
| `COOKIE_SECURE` | `"true"` | **مطلوب صراحة** خلف Nginx / Coolify SSL/TLS. |
| `ENABLE_HSTS` | `"true"` | يفعّل ترويسة `Strict-Transport-Security` في Next.js والـ API. |
| `ALLOW_TEST_GOOGLE_TOKENS` | `"false"` (أو غير مضبوط) | محظور تماماً في الإنتاج. |
| `ALLOW_INMEMORY_REDIS` | `"false"` (أو غير مضبوط) | محظور تماماً؛ يلزم اتصال `REDIS_URL` حقيقي للجلسات وBullMQ. |
| `SESSION_SECRET` | `>= 32` حرف عشوائي فريد | يُحظر أي secret احتياطي أو يبدأ بـ `dev_only_replace_with_`. |
| `RECOVERY_CODE_PEPPER` | `>= 32` حرف عشوائي فريد | لتجزئة أكواد الاسترداد ذات الاستخدام الواحد. |
| `PLAYBACK_TOKEN_SECRET` | `>= 32` حرف عشوائي فريد | لتوقيع روابط بث HLS والـ WebVTT. |
| `PAYMOB_CONFIG_ENCRYPTION_KEY` / `PAYMENT_GATEWAY_ENCRYPTION_KEY` | `>= 16` (ويُوصى بـ `>= 32`) حرف عشوائي | **ملاحظة:** يجب استخدام نفس قيمة التشفير التي حُفظت بها مفاتيح Paymob؛ تم توحيد القراءة والكتابة عبر `paymob-config.helper.ts`. |
| `INTEGRATION_CONFIG_ENCRYPTION_KEY` | `>= 16` حرف عشوائي (إن ضُبطت) | لتشفير إعدادات Google OAuth وSMTP المحفوظة من اللوحة. |
| `PAYMOB_HMAC_SECRET` | المفتاح الحقيقي من Paymob Live (ليس القيمة التجريبية) | يُمنع تشغيل الإنتاج بالقيمة الاحتياطية التجريبية. |
| `WEBAUTHN_RP_ID` / `WEBAUTHN_ORIGIN` / `APP_URL` / `CORS_ORIGINS` | الدومين الإنتاجي الفعلي (`https://...`) | مطابقة تامة لبصمة Passkey ونطاق الكوكيز. |
| `ENABLE_SWAGGER` | `"false"` (افتراضي غير مُفعل في Prod) | يظل `/api-docs` مغلقاً في الإنتاج ما لم يُفعَّل مؤقتاً لأغراض موثقة. |

---

## 2. ترحيلات قاعدة البيانات الجديدة (`Prisma Migrate Deploy`)

تمت إضافة ترحيلين آمنين تحت `packages/db/prisma/migrations/`:
1. **[0010_launch_remediation_guards/migration.sql](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/packages/db/prisma/migrations/0010_launch_remediation_guards/migration.sql):**
   - تعديل قيود `Foreign Key` في جدول `"DirectPurchase"` على أعمدة `"courseId"`, `"learningPathId"`, `"diplomaId"` إلى **`ON DELETE RESTRICT`** لمنع أي حذف عَرَضي متسلسل لسجلات المشتريات المدفوعة (`AUD-SEC-09`).
   - **تحقق مسبق قبل التشغيل:** التأكد من عدم وجود صفوف `DirectPurchase` يتيمة (`ORPHANED`) تشير إلى دورة/مسار/دبلومة محذوفة مسبقاً.
2. **[0011_paymob_config_key_unification/migration.sql](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/packages/db/prisma/migrations/0011_paymob_config_key_unification/migration.sql):**
   - ترحيل وتوحيد أي صف قديم بمفتاح `providerKey = 'paymob'` (أحرف صغيرة) إلى المفتاح القياسي `'PAYMOB'` مع ملء أي حقول فارغة (`COALESCE`) وحذف السجل المكرر `'paymob'`.
   - **تنبيه تشفير مهم:** إذا وُجدت بيانات مشفرة سابقاً بمفتاح التشفير الثانوي (`PAYMENT_GATEWAY_ENCRYPTION_KEY`)، احتفظ بالمتغير نفسه أو أعد إدخال وحفظ مفاتيح Paymob Live من لوحة `/admin/settings` بعد الترقية.

أمر التطبيق القياسي داخل حاوية/بيئة النشر **قبل** تشغيل النسخة الجديدة من `api`/`worker`:
```bash
# 1. أخذ نسخة احتياطية كاملة أولاً
DATABASE_URL="$DATABASE_URL" bash infrastructure/scripts/backup-db.sh
# 2. تطبيق الترحيلات المعلقة
npx prisma migrate deploy --schema=packages/db/prisma/schema.prisma
```

---

## 3. خطوات النشر عبر Docker Compose على السيرفر الحي (VPS / Coolify)

> **ملاحظة تشغيلية:** محلياً على نظام Windows المستخدم في المراجعة، لم يتوفر محرك Docker، لذا يجب تنفيذ التحقق الأولي التالي في بيئة Staging / VPS قبل تحويل الترافيك الحقيقي:

1. التأكد من ضبط `nginx` (`infrastructure/nginx/nginx.conf`) وإصدار شهادات SSL/TLS، مع ربط المجلد المشترك `/var/bosla/media` بين `api` و`worker` و`nginx` (للقراءة فقط في Nginx).
2. تفعيل تدوير سجلات Docker في `docker-compose.prod.yml` (خيار `json-file` بحجم `max-size: "10m"`, `max-file: "3"`) حمايةً لمساحة القرص على خادم `1 vCPU / 2.41 GB RAM`.
3. البناء والتشغيل:
   ```bash
   docker compose -f docker-compose.prod.yml build
   docker compose -f docker-compose.prod.yml up -d
   ```
4. فحص صحة الخدمات (تأكد أن `/api/v1/health` يرجع `HTTP 200` وليس فقط `/health/live`):
   ```bash
   curl -fsS https://your-domain.example/api/v1/health
   docker compose -f docker-compose.prod.yml logs --tail=50 api worker web
   ```
5. التأكد من إقلاع حاوية الويب عبر `CMD ["node", "apps/web/server.js"]` (Standalone فعلي في [Dockerfile.web](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/infrastructure/docker/Dockerfile.web#L51) وليس `next start`).
6. التحقق قبل فتح التسجيل للعامة من:
   - اختبار `1 ج.م` حقيقي عبر Paymob Live + متابعة وصول Webhook في السجل + الاسترداد التجريبي.
   - اختبار إرسال بريد توثيق واسترداد عبر `SMTP` الحي.
   - تجربة رفع فيديو قصير من `/instructor/videos` وتأكيد تحويله في حاوية `worker` وتشغيله على `/learn/[slug]`.

---

## 4. جدولة النسخ الاحتياطي المشفر عن بُعد (`Cron + Offsite`)

تمت ترقية السكربتين [backup-db.sh](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/infrastructure/scripts/backup-db.sh) و[backup-media.sh](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/infrastructure/scripts/backup-media.sh) لدعم: التحقق الذري عبر ملفات `.tmp`، اختبار `gzip -t`، بصمة `.sha256`، التشفير الاختياري `AES-256-CBC + PBKDF2` (`BACKUP_ENCRYPTION_PASSPHRASE`)، النسخ الخارجي لـ `AWS_S3_BACKUP_BUCKET` (أو Cloudflare R2) و`OFFSITE_RCLONE_DEST`، وتنبيه الفشل `BACKUP_ALERT_WEBHOOK_URL`.

مثال جدولة `crontab -e` اليومية على الخادم الحي:
```cron
# Database encrypted backup + offsite sync daily at 02:15 UTC
15 2 * * * DATABASE_URL="postgresql://..." BACKUP_ENCRYPTION_PASSPHRASE="..." AWS_S3_BACKUP_BUCKET="s3://bosla-backups-prod" BACKUP_ALERT_WEBHOOK_URL="https://..." /opt/bosla/infrastructure/scripts/backup-db.sh >> /var/log/bosla-backup-db.log 2>&1

# Media & HLS backup (excluding uploads-tmp) + offsite sync daily at 03:00 UTC
0 3 * * * MEDIA_ROOT="/var/bosla/media" AWS_S3_BACKUP_BUCKET="s3://bosla-backups-prod" BACKUP_ALERT_WEBHOOK_URL="https://..." /opt/bosla/infrastructure/scripts/backup-media.sh >> /var/log/bosla-backup-media.log 2>&1
```

---

## 5. خطة التراجع السريع الآمن (`Rollback Runbook`)

في حال ظهور عطل تشغيلي حرج بعد النشر:

1. **التراجع عن الشيفرة والصور (`Application Rollback`):**
   - إعادة نشر الوسم/الالتزام السابق المستقر (`55184f6` أو آخر وسم إنتاجي ناجح) وبناء/تشغيل الحاويات السابقة فوراً.
   - **ملاحظة التوافق مع الترحيلات:** ترحيل `0010` يغير سلوك `ON DELETE` فقط إلى `RESTRICT` (متوافق عكسياً ولا يكسر القراءة أو الإدخال)، وترحيل `0011` يوحد صف Paymob تحت `'PAYMOB'`. إذا استلزم التراجع العكسي تاماً إلى النسخة القديمة التي كانت تقرأ `'paymob'` فقط دون `0011`، يمكن استعادة نسخة DB المأخوذة قبل الترقية أو إضافة مرآة مؤقتة عند الضرورة فقط، وإن كان الأفضل معالجة الإعداد أو الرجوع مع استعادة النسخة إذا لم تتغير معاملات عملاء.
2. **التراجع عن إعدادات الموقع الحية (`Live Editor Rollback`):**
   - يدعم المحرر المرئي الرجوع الفوري لآخر نسخة منشورة سليمة عبر `SiteLayoutRevision` (`POST /api/v1/admin/live-editor/rollback/:revisionId`) وإبطال كاش Next.js عبر `/api/revalidate` دون أي إعادة نشر للحاويات.
3. **الاستعادة الكاملة للقاعدة أو الوسائط من النسخة الاحتياطية:**
   - التحقق من السلامة أولاً: `sha256sum -c bosla_academy_YYYYMMDD_HHMMSSZ.sql.gz.sha256`
   - فك التشفير (إن فُعّل): `openssl enc -d -aes-256-cbc -pbkdf2 -in ...sql.gz.enc -out ...sql.gz -pass env:BACKUP_ENCRYPTION_PASSPHRASE`
   - الاستعادة إلى قاعدة نظيفة: `gunzip -c bosla_academy_....sql.gz | psql "$TARGET_DATABASE_URL"`
   - التحقق الآلي من إمكانية الاستعادة دورياً عبر تشغيل [verify-backup-restore.sh](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/infrastructure/scripts/verify-backup-restore.sh) في بيئة معزولة.
