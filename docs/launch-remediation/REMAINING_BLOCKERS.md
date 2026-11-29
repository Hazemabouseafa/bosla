# الموانع المتبقية والنقاط غير المتحقق منها محلياً — منصة BOSLA Academy
**Remaining Blockers, External Operational Prerequisites & Accepted Residual Items**

- **تاريخ التحديث:** `2026-11-28`
- **الحالة المحدثة:** تم إغلاق **جميع الموانع البرمجية والأمنية ومنطق الأعمال المحلية (`100%` من بنود P0 وP1 وCI واختبارات E2E الـ 23)**؛ لكن تبقى شروط **بنية تحتية وبيئة تشغيل حية** خارجة عن نطاق البيئة المحلية المعزولة، وهو ما يمنع منح تصريح إطلاق عام مطلق قبل تنفيذها في بيئة الاستضافة الفعلية.

---

## 1. شروط حتمية قبل الإطلاق التجاري الفعلي (External / Live-Env Conditions)

| المعرف | البند | السبب لعدم التحقق محلياً | خطوات الإقفال على السيرفر الحي | المالك |
|---|---|---|---|---|
| **COND-EXT-01** | **بناء وتشغيل حاويات Docker Compose الحية (`docker` غير مثبّت محلياً)** | نظام المراجعة المحلي (Windows) لا يحتوي على محرك/أمر `docker`. تمت مراجعة [Dockerfile.api](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/infrastructure/docker/Dockerfile.api) و[Dockerfile.worker](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/infrastructure/docker/Dockerfile.worker) و[Dockerfile.web](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/infrastructure/docker/Dockerfile.web) و[docker-compose.prod.yml](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docker-compose.prod.yml) برمجياً فقط دون تشغيل الحاويات فعلياً. | تنفيذ `docker compose -f docker-compose.prod.yml build && up -d` على VPS ومراجعة مخرجات `/api/v1/health` واختبار رفع فيديو وتحويله وإعادة تقطيعه عبر حاوية `worker`. | DevOps |
| **COND-EXT-02** | **تشغيل واختبار بوابة Paymob Live بمفاتيح الإنتاج الحقيقية** | محظور تنفيذ مدفوعات مالية حقيقية أو لمس بوابة الإنتاج ضمن بيئة التدقيق المحلية؛ تم التحقق حتى مستوى `PaymobClient` + HMAC Sandbox + توحيد تخزين `'PAYMOB'` (`AUD-SEC-04`). | إدخال مفاتيح Paymob Live عبر لوحة `/admin/settings`، وتشغيل صفقة حية بمبلغ `1 ج.م`، والتأكد من وصول Webhook الإنتاجي والاسترداد الكامل وتطابق القيد المالي. | المالية + DevOps |
| **COND-EXT-03** | **إعداد واختبار خادم البريد الإنتاجي (`SMTP`) + سجلات DNS (`SPF`/`DKIM`/`DMARC`)** | غير متاح إرسال بريد خارجي فعلي أو التحقق من قابلية الوصول للبريد (`deliverability`) محلياً. | إدخال بيانات SMTP في بيئة الإنتاج/لوحة الإعدادات وتأكيد وصول رسائل توثيق البريد واسترداد الحساب في صندوق الوارد وليس Spam. | DevOps |
| **COND-EXT-04** | **التحقق الحي من شهادة SSL/TLS عبر Nginx / Coolify وخصائص الإنتاج** | الدومين الإنتاجي وشهادات Cloudflare/Coolify الحية غير متاحة محلياً؛ محلياً تم تشغيل Next.js عبر `HTTP`. | التأكد من فرض HTTPS بالكامل على الدومين الإنتاجي وضبط `COOKIE_SECURE=true` و`ENABLE_HSTS=true` وتأكيد عمل `WebAuthn Passkeys` على `WEBAUTHN_RP_ID` و`WEBAUTHN_ORIGIN` الإنتاجيين. | DevOps |
| **COND-EXT-05** | **تفعيل جدولة النسخ الاحتياطي المجدول عن بُعد (`cron` + S3/R2 أو rclone)** | سكربتا [backup-db.sh](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/infrastructure/scripts/backup-db.sh) و[backup-media.sh](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/infrastructure/scripts/backup-media.sh) محدّثان ومفحوصان عبر [verify-backup-restore.mjs](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/infrastructure/scripts/verify-backup-restore.mjs)، لكن لم يُربطا بعد بجدول `cron` حي ولا حساب تخزين خارجي (Offsite S3/R2). | إضافة مهام `cron` يومية على الخادم الحي وتزويد متغيرات `BACKUP_ENCRYPTION_PASSPHRASE` و`AWS_S3_BACKUP_BUCKET` (أو `OFFSITE_RCLONE_DEST`) و`BACKUP_ALERT_WEBHOOK_URL` وإجراء استعادة تجريبية واحدة على خادم staging. | DevOps |

---

## 2. مخاطر مقبولة / تحسينات غير مانعة للإطلاق (Non-Blocking Residuals)

1. **تنبيهات `npm audit` المتبقية (`6` ملاحظات — غير تشغيلية في الإنتاج):**
   - بعد ترقية `zod` (`^4.6.7`) و`vitest` (`^4.1.12`)، انخفضت الثغرات من `17` إلى `6` (`0 Critical`, `5 High` في حزم CLI التطويرية `prisma` -> `@prisma/config`/`deepmerge-ts`/`effect` و`postcss` وقت البناء عبر `next`, `1 Moderate`).
   - علاجها وفق `npm audit` يتطلب تغييراً رئيسياً (`prisma@6.12.0` downgrade أو ترقية `next@16.4.6` major)، ما يحمل مخاطر توافق عالية حالياً. الحزم المذكورة لا تُنفذ كمدخلات مستخدم عام في وقت التشغيل (`runtime`) وتُستبعد من حاويات `api`/`worker`. يُوصى بمتابعة ترقيات Next.js وPrisma ضمن دورة صيانة مجدولة بعد الإطلاق.
2. **قيود موارد الخادم المنفرد (`1 vCPU / 2.41 GB RAM`) وحجم فيديو الهيرو (`~3.97 MB`):**
   - `FFMPEG_THREADS=1` و`WORKER_CONCURRENCY=1` يحميان الـ Worker من استنفاد الذاكرة؛ ولكن لا تزال معالجة فيديوهات 1080p الطويلة على نواة واحدة ترفع الحمل مؤقتاً. كما أن `docker-compose.prod.yml` لا يفرض قيود `logging: max-size/max-file` حالياً (يُوصى بإضافتها عند تهيئة الخادم الحي وفق [DEPLOYMENT_AND_ROLLBACK.md](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/launch-remediation/DEPLOYMENT_AND_ROLLBACK.md)).
   - صفحات `/privacy`, `/about`, `/terms` أصبحت تعرض محتوى CMS المعقم، ولأداء الواجهة فقد حققت `/` زمن `LCP = 492 ms` و`CLS = 0.0031`، بينما يظل ضغط فيديو الديسكتوب من `~3.97 MB` إلى `~1.8 MB` وتفعيل محسن صور مناسب لاحقاً تحسيناً موصى به ما بعد الإطلاق.
3. **سياسة الدعوة مقابل الإضافة المباشرة لأعضاء المؤسسات (`OrganizationsService.assignMember`):**
   - تم إغلاق ثغرة المنح المجاني (`AUD-SEC-03`) ومنع ترقية أدوار غير مسموح بها؛ أما سياسة "الإضافة الفورية للمتعلم النشط من مسؤول المؤسسة مقابل إرسال دعوة قبول" بالإضافة لبقية القرارات التجارية فتخضع لتوقيع العميل في [BUSINESS_DECISIONS_REQUIRED.md](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/docs/BUSINESS_DECISIONS_REQUIRED.md).
4. **مواءمة التوثيق التاريخي (`PRODUCT.md`):**
   - لا يزال [PRODUCT.md](file:///C:/Users/w.i/.gemini/antigravity/scratch/bosla-academy/PRODUCT.md) يحتوي على وصف أقدم قبل اعتماد Door Hero وعرض الدورات الحية؛ ولا يعوق ذلك تشغيل المنصة ولكن يُوصى بتحديثه بعد الإطلاق.
5. **سلوك قفل الجلسات عند محاولات الدخول الخاطئة (`lockedUntil`) مقابل القفل الإداري (`LOCKED`):**
   - لتفادي تمكين المهاجم غير المصادق من عمل DoS على جلسة مستخدم نشط عبر 5 محاولات دخول خاطئة، يمنع `lockedUntil` أي تسجيل دخول جديد بكلمة المرور (`403`) بينما يسمح فقط بإكمال استرداد أو دخول بمفتاح الجهاز الحيوي (`WebAuthn Passkey`). أما قفل الحساب إدارياً (`status: LOCKED` أو `SUSPENDED`) فيبطل **جميع الجلسات القائمة فوراً** (`revokedAt = now`) ويحجب أي دخول بـ `401`/`403`.
