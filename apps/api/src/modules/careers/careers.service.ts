import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { Prisma } from '@bosla/db';
import {
  careerOperationalStateSchema,
  careerOpportunityUpsertSchema,
  careerPublishLocaleSchema,
  careersPolicyUpdateSchema,
  jobApplicationNoteCreateSchema,
  jobApplicationPublicSchema,
  jobApplicationStatusUpdateSchema,
  type BoslaLocale,
  type JobApplicationStatusValue,
} from '@bosla/shared';
import { AuditService } from '../../core/audit.service';
import type { AuthenticatedContextUser } from '../../core/decorators';
import { PrismaService } from '../../core/prisma.service';
import { RedisService } from '../../core/redis.service';
import { IntegrationsMailService } from '../integrations-mail/integrations-mail.service';
import { MediaStorageService } from '../video/media-storage.service';
import {
  generateJobSlugCandidate,
  generateUnpredictableJobRef,
  inspectAndValidateCvFile,
  type UploadedCvInput,
} from './cv-security';

export const CAREERS_POLICY_SETTING_KEY = 'careers_policy';

export interface CareersPolicyConfig {
  adminNotificationEmail: string;
  retentionDays: number;
  maxCvSizeMb: number;
}

const DEFAULT_CAREERS_POLICY: CareersPolicyConfig = {
  adminNotificationEmail: '',
  retentionDays: 180,
  maxCvSizeMb: 5,
};

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const EMPLOYMENT_LABEL: Record<string, { ar: string; en: string }> = {
  FULL_TIME: { ar: 'دوام كامل', en: 'Full-Time' },
  PART_TIME: { ar: 'دوام جزئي', en: 'Part-Time' },
  CONTRACT: { ar: 'تعاقد', en: 'Contract' },
  FREELANCE: { ar: 'عمل حر / بالمشروع', en: 'Freelance' },
  INTERNSHIP: { ar: 'تدريب عملي', en: 'Internship' },
};

const WORK_MODE_LABEL: Record<string, { ar: string; en: string }> = {
  ONSITE: { ar: 'حضوري', en: 'On-site' },
  REMOTE: { ar: 'عن بُعد', en: 'Remote' },
  HYBRID: { ar: 'هجين', en: 'Hybrid' },
};

@Injectable()
export class CareersService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(MediaStorageService) private readonly storage: MediaStorageService,
    @Inject(IntegrationsMailService) private readonly mail: IntegrationsMailService,
  ) {}

  private normalizeLocale(raw?: string | null): BoslaLocale {
    return raw?.toLowerCase().startsWith('en') ? 'en' : 'ar';
  }

  private async resolvePolicy(): Promise<CareersPolicyConfig> {
    const row = await this.prisma.siteSetting
      .findUnique({ where: { key: CAREERS_POLICY_SETTING_KEY } })
      .catch(() => null);
    const val = (row?.value as Record<string, unknown> | null) ?? {};
    return {
      adminNotificationEmail:
        typeof val.adminNotificationEmail === 'string'
          ? val.adminNotificationEmail.trim()
          : DEFAULT_CAREERS_POLICY.adminNotificationEmail,
      retentionDays:
        typeof val.retentionDays === 'number' && val.retentionDays >= 30
          ? val.retentionDays
          : DEFAULT_CAREERS_POLICY.retentionDays,
      maxCvSizeMb:
        typeof val.maxCvSizeMb === 'number' && val.maxCvSizeMb >= 1 && val.maxCvSizeMb <= 10
          ? val.maxCvSizeMb
          : DEFAULT_CAREERS_POLICY.maxCvSizeMb,
    };
  }

  private async resolveEffectiveAdminEmail(policy: CareersPolicyConfig): Promise<string | null> {
    if (policy.adminNotificationEmail && policy.adminNotificationEmail.includes('@')) {
      return policy.adminNotificationEmail;
    }
    const platformRow = await this.prisma.siteSetting
      .findUnique({ where: { key: 'platform' } })
      .catch(() => null);
    const platformVal = (platformRow?.value as Record<string, unknown> | null) ?? {};
    const supportEmail =
      typeof platformVal.supportEmail === 'string' ? platformVal.supportEmail.trim() : '';
    if (supportEmail && supportEmail.includes('@')) {
      return supportEmail;
    }
    const smtp = await this.mail.resolveSmtpConfig();
    if (smtp.fromEmail && smtp.fromEmail.includes('@')) {
      return smtp.fromEmail;
    }
    return null;
  }

  private isDeadlinePassed(deadline: Date | null | undefined, now = new Date()): boolean {
    return Boolean(deadline && deadline.getTime() <= now.getTime());
  }

  private serializePublicJob(job: any, locale: BoslaLocale, now = new Date()) {
    const isEn = locale === 'en';
    const deadlinePassed = this.isDeadlinePassed(job.applicationDeadline, now);
    const canApply = !job.isArchived && !job.isClosed && !deadlinePassed;
    const empFallback = EMPLOYMENT_LABEL[job.employmentTypeCode] || EMPLOYMENT_LABEL.FULL_TIME;
    const modeFallback = WORK_MODE_LABEL[job.workMode] || WORK_MODE_LABEL.ONSITE;

    const localizedTitle = isEn ? job.titleEn || job.titleAr : job.titleAr;
    const localizedDept = isEn ? job.departmentEn || job.departmentAr : job.departmentAr;
    const localizedLoc = isEn ? job.locationEn || job.locationAr : job.locationAr;
    const localizedEmp = isEn
      ? job.employmentTypeEn || empFallback.en
      : job.employmentTypeAr || empFallback.ar;
    const localizedSummary = isEn ? job.summaryEn || job.summaryAr : job.summaryAr;
    const localizedResp = isEn ? job.responsibilitiesEn || '' : job.responsibilitiesAr || '';
    const localizedReq = isEn ? job.requirementsEn || '' : job.requirementsAr || '';
    const localizedExp = isEn
      ? job.experienceRequiredEn || ''
      : job.experienceRequiredAr || '';

    return {
      id: job.id,
      slug: job.slug,
      locale,
      title: localizedTitle,
      titleAr: job.titleAr,
      titleEn: job.titleEn,
      department: localizedDept,
      departmentAr: job.departmentAr,
      departmentEn: job.departmentEn,
      location: localizedLoc,
      locationAr: job.locationAr,
      locationEn: job.locationEn,
      workMode: job.workMode,
      workModeLabel: isEn ? modeFallback.en : modeFallback.ar,
      employmentTypeCode: job.employmentTypeCode,
      employmentType: localizedEmp,
      employmentTypeAr: job.employmentTypeAr || empFallback.ar,
      employmentTypeEn: job.employmentTypeEn || empFallback.en,
      summary: localizedSummary,
      summaryAr: job.summaryAr,
      summaryEn: job.summaryEn,
      responsibilities: localizedResp,
      requirements: localizedReq,
      experienceRequired: localizedExp,
      salaryVisible: Boolean(job.salaryVisible),
      salaryMin: job.salaryVisible ? job.salaryMin : null,
      salaryMax: job.salaryVisible ? job.salaryMax : null,
      salaryCurrency: job.salaryVisible ? job.salaryCurrency || 'EGP' : null,
      applicationDeadline: job.applicationDeadline ? job.applicationDeadline.toISOString() : null,
      headcount: job.headcount ?? 1,
      applyUrl: job.applyUrl || null,
      isClosed: Boolean(job.isClosed),
      isDeadlinePassed: deadlinePassed,
      canApply,
      closedReason: job.isClosed ? 'CLOSED' : deadlinePassed ? 'DEADLINE_PASSED' : null,
      arPublished: Boolean(job.arPublished),
      enPublished: Boolean(job.enPublished),
      updatedAt: job.updatedAt?.toISOString?.() ?? new Date().toISOString(),
    };
  }

  // ============================================================================
  // PUBLIC CATALOG & APPLICATION SUBMISSION
  // ============================================================================

  async listPublishedPublicJobs(rawLocale?: string) {
    const locale = this.normalizeLocale(rawLocale);
    const now = new Date();
    const rows = await this.prisma.careerOpportunity.findMany({
      where: {
        isArchived: false,
        isClosed: false,
        ...(locale === 'en' ? { enPublished: true } : { arPublished: true }),
        OR: [{ applicationDeadline: null }, { applicationDeadline: { gt: now } }],
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    });
    return rows.map((job) => this.serializePublicJob(job, locale, now));
  }

  async getPublicJobBySlug(slugOrId: string, rawLocale?: string) {
    const locale = this.normalizeLocale(rawLocale);
    const clean = slugOrId.trim();
    const job = await this.prisma.careerOpportunity.findFirst({
      where: {
        OR: [{ slug: clean }, { id: clean }],
      },
    });

    if (!job || job.isArchived) {
      throw new NotFoundException(
        locale === 'en' ? 'This career opening is unavailable.' : 'الوظيفة غير موجودة أو غير متاحة.',
      );
    }

    const publishedForLocale = locale === 'en' ? job.enPublished : job.arPublished;
    if (!publishedForLocale) {
      throw new NotFoundException(
        locale === 'en'
          ? 'This career opening has not been published in English.'
          : 'هذه الوظيفة غير منشورة باللغة العربية.',
      );
    }

    return this.serializePublicJob(job, locale);
  }

  async submitPublicApplication(params: {
    slugOrId: string;
    rawBody: unknown;
    file: UploadedCvInput | undefined;
    ipAddress?: string;
  }) {
    const rawObj = (params.rawBody ?? {}) as Record<string, unknown>;
    const normalizedBody: Record<string, unknown> = {
      ...rawObj,
      privacyConsentAccepted:
        rawObj.privacyConsentAccepted === true ||
        rawObj.privacyConsentAccepted === 'true' ||
        rawObj.privacyConsentAccepted === '1' ||
        rawObj.privacyConsentAccepted === 'on',
      submissionLocale: rawObj.submissionLocale === 'en' ? 'en' : 'ar',
    };
    const locale: BoslaLocale = normalizedBody.submissionLocale === 'en' ? 'en' : 'ar';
    const isEn = locale === 'en';

    // Anti-spam rate limit (per IP + vacancy + global IP)
    const ipKey = (params.ipAddress || 'unknown').replace(/[^a-zA-Z0-9.:_-]/g, '_');
    const [jobRate, ipRate] = await Promise.all([
      this.redis.incrementRateLimit(`careers:apply:${ipKey}:${params.slugOrId}`, 60),
      this.redis.incrementRateLimit(`careers:apply:ip:${ipKey}`, 60),
    ]);
    if (jobRate.count > 10 || ipRate.count > 20) {
      throw new HttpException(
        isEn
          ? 'Too many application attempts detected. Please wait a minute and try again.'
          : 'تم تجاوز الحد المسموح لمحاولات التقديم. يُرجى الانتظار دقيقة ثم المحاولة مجدداً.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const parsed = jobApplicationPublicSchema.safeParse(normalizedBody);
    if (!parsed.success) {
      const firstErr = parsed.error.issues[0];
      throw new BadRequestException({
        code: 'CAREER_VALIDATION_ERROR',
        message: firstErr?.message || (isEn ? 'Invalid application payload' : 'بيانات طلب التوظيف غير صالحة'),
        field: firstErr?.path?.[0] || null,
      });
    }
    const dto = parsed.data;

    const cleanTarget = params.slugOrId.trim();
    const job = await this.prisma.careerOpportunity.findFirst({
      where: {
        OR: [{ slug: cleanTarget }, { id: cleanTarget }],
      },
    });
    if (!job || job.isArchived) {
      throw new NotFoundException({
        code: 'CAREER_NOT_FOUND',
        message: isEn ? 'This job vacancy is no longer available.' : 'الوظيفة غير موجودة أو غير متاحة.',
      });
    }

    const isLocalePublished = locale === 'en' ? job.enPublished : job.arPublished;
    if (!isLocalePublished) {
      throw new BadRequestException({
        code: 'CAREER_NOT_PUBLISHED',
        message: isEn
          ? 'Applications are not open for this language version of the vacancy.'
          : 'التقديم غير متاح لنسخة هذه الوظيفة لأنها غير منشورة.',
      });
    }

    const now = new Date();
    if (job.isClosed) {
      throw new BadRequestException({
        code: 'CAREER_APPLICATIONS_CLOSED',
        message: isEn
          ? 'Applications for this vacancy are currently closed.'
          : 'التقديم على هذه الوظيفة مغلق حاليًا.',
      });
    }
    if (this.isDeadlinePassed(job.applicationDeadline, now)) {
      throw new BadRequestException({
        code: 'CAREER_DEADLINE_PASSED',
        message: isEn
          ? 'The application deadline for this vacancy has passed.'
          : 'انتهى الموعد النهائي للتقديم على هذه الوظيفة.',
      });
    }

    // Check idempotency key replay BEFORE inspecting file / writing disk
    if (dto.idempotencyKey) {
      const existingReplay = await this.prisma.jobApplication.findUnique({
        where: {
          jobId_idempotencyKey: {
            jobId: job.id,
            idempotencyKey: dto.idempotencyKey,
          },
        },
        select: {
          referenceCode: true,
          submissionLocale: true,
          confirmationEmailSentAt: true,
        },
      });
      if (existingReplay) {
        return {
          ok: true,
          idempotentReplay: true,
          referenceCode: existingReplay.referenceCode,
          submissionLocale: existingReplay.submissionLocale,
          mail: {
            dispatched: Boolean(existingReplay.confirmationEmailSentAt),
            warning: null,
          },
        };
      }
    }

    const emailNormalized = dto.applicantEmail.trim().toLowerCase();
    const existingByEmail = await this.prisma.jobApplication.findUnique({
      where: {
        jobId_emailNormalized: {
          jobId: job.id,
          emailNormalized,
        },
      },
      select: { id: true },
    });
    if (existingByEmail) {
      throw new ConflictException({
        code: 'CAREER_DUPLICATE_APPLICATION',
        message: isEn
          ? 'An application with this email address has already been received for this position.'
          : 'تم استلام طلب توظيف مسبقًا بهذا البريد الإلكتروني لهذه الوظيفة.',
      });
    }

    const policy = await this.resolvePolicy();
    const validatedCv = inspectAndValidateCvFile({
      file: params.file,
      maxSizeMb: policy.maxCvSizeMb,
      locale,
    });

    await this.storage.ensureDirectories();
    const cvAbsPath = this.storage.resolveSafeSubpath(
      this.storage.privateCvsDir,
      validatedCv.storageKey,
    );
    await fs.writeFile(cvAbsPath, validatedCv.buffer, { mode: 0o600 });

    const referenceCode = generateUnpredictableJobRef();
    let createdApp: { id: string; referenceCode: string; submissionLocale: string };

    try {
      createdApp = await this.prisma.$transaction(async (tx) => {
        const app = await tx.jobApplication.create({
          data: {
            referenceCode,
            jobId: job.id,
            applicantName: dto.applicantName,
            applicantEmail: dto.applicantEmail.trim(),
            emailNormalized,
            phone: dto.phone.trim(),
            portfolioUrl: dto.portfolioUrl?.trim() || null,
            coverMessage: dto.coverMessage?.trim() || null,
            submissionLocale: locale,
            privacyConsentAccepted: true,
            privacyConsentAt: now,
            idempotencyKey: dto.idempotencyKey || null,
            status: 'NEW',
            cvStorageKey: validatedCv.storageKey,
            cvOriginalName: validatedCv.displayFilename,
            cvMimeType: validatedCv.mimeType,
            cvSizeBytes: validatedCv.sizeBytes,
            cvSha256: validatedCv.sha256,
            submittedIp: params.ipAddress || null,
          },
          select: {
            id: true,
            referenceCode: true,
            submissionLocale: true,
          },
        });

        await tx.jobApplicationStatusLog.create({
          data: {
            applicationId: app.id,
            fromStatus: null,
            toStatus: 'NEW',
            actorId: 'APPLICANT',
            actorName: dto.applicantName,
            noteText: isEn ? 'Application submitted' : 'تم تقديم طلب التوظيف',
          },
        });

        return app;
      });
    } catch (err: any) {
      await fs.unlink(cvAbsPath).catch(() => {});
      if (err?.code === 'P2002') {
        if (dto.idempotencyKey) {
          const replay = await this.prisma.jobApplication.findUnique({
            where: {
              jobId_idempotencyKey: {
                jobId: job.id,
                idempotencyKey: dto.idempotencyKey,
              },
            },
            select: {
              referenceCode: true,
              submissionLocale: true,
              confirmationEmailSentAt: true,
            },
          });
          if (replay) {
            return {
              ok: true,
              idempotentReplay: true,
              referenceCode: replay.referenceCode,
              submissionLocale: replay.submissionLocale,
              mail: { dispatched: Boolean(replay.confirmationEmailSentAt), warning: null },
            };
          }
        }
        throw new ConflictException({
          code: 'CAREER_DUPLICATE_APPLICATION',
          message: isEn
            ? 'An application with this email address has already been received for this position.'
            : 'تم استلام طلب توظيف مسبقًا بهذا البريد الإلكتروني لهذه الوظيفة.',
        });
      }
      throw err;
    }

    // Internal Notifications to Admin & Academy Manager users (non-fatal)
    await this.dispatchInternalAdminNotifications({
      applicationId: createdApp.id,
      referenceCode: createdApp.referenceCode,
      applicantName: dto.applicantName,
      jobTitleAr: job.titleAr,
      jobTitleEn: job.titleEn || job.titleAr,
    }).catch(() => {});

    // Non-fatal Outbound Emails (Applicant receipt in submissionLocale + Admin notification)
    let mailDispatched = false;
    let mailWarning: string | null = null;
    try {
      const jobTitleForApplicant = isEn ? job.titleEn || job.titleAr : job.titleAr;
      const applicantRes = await this.mail.dispatchEmail({
        dedupeKey: `career:applicant-receipt:${createdApp.id}`,
        category: 'CAREER_APPLICATION_RECEIPT',
        recipientEmail: dto.applicantEmail.trim(),
        recipientName: dto.applicantName,
        subjectAr: isEn
          ? `Application Received (${createdApp.referenceCode}) — ${jobTitleForApplicant}`
          : `تأكيد استلام طلب التوظيف (${createdApp.referenceCode}) — ${jobTitleForApplicant}`,
        textAr: isEn
          ? `Hello ${dto.applicantName},\n\nThank you for applying for "${jobTitleForApplicant}" at BOSLA Academy.\nYour reference code: ${createdApp.referenceCode}\n\nOur hiring team will review your application and contact you if shortlisted.`
          : `مرحباً ${dto.applicantName}،\n\nتم استلام طلبك للتقديم على وظيفة "${jobTitleForApplicant}" في أكاديمية بوصلة بنجاح.\nالرقم المرجعي لطلبك: ${createdApp.referenceCode}\n\nسيقوم فريق التوظيف بمراجعة الطلب والتواصل معك عند الترشيح للمراحل التالية.`,
        htmlAr: isEn
          ? `<div dir="ltr" style="font-family:Arial,sans-serif;line-height:1.7;color:#0C1444;padding:20px;">
              <h2 style="color:#5E22DC;">Application Received</h2>
              <p>Hello <strong>${escapeHtml(dto.applicantName)}</strong>,</p>
              <p>We received your application for <strong>${escapeHtml(jobTitleForApplicant)}</strong> at BOSLA Academy.</p>
              <p>Reference Code: <strong style="font-family:monospace;">${escapeHtml(createdApp.referenceCode)}</strong></p>
              <p style="font-size:12px;color:#475569;">Please keep this reference code for your records.</p>
            </div>`
          : `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.7;color:#0C1444;padding:20px;">
              <h2 style="color:#5E22DC;">تم استلام طلب التوظيف بنجاح</h2>
              <p>مرحباً <strong>${escapeHtml(dto.applicantName)}</strong>،</p>
              <p>نؤكد استلام طلبك على وظيفة <strong>${escapeHtml(jobTitleForApplicant)}</strong> لدى أكاديمية بوصلة.</p>
              <p>الرقم المرجعي للطلب: <strong style="font-family:monospace;">${escapeHtml(createdApp.referenceCode)}</strong></p>
              <p style="font-size:12px;color:#475569;">احتفظ بهذا الرقم للمتابعة عند التواصل.</p>
            </div>`,
        payload: {
          applicationId: createdApp.id,
          referenceCode: createdApp.referenceCode,
          submissionLocale: locale,
        },
      });
      mailDispatched = applicantRes.ok;
      if (!applicantRes.ok && applicantRes.warningAr) {
        mailWarning = applicantRes.warningAr;
      }

      const adminEmail = await this.resolveEffectiveAdminEmail(policy);
      let adminMailOk = false;
      if (adminEmail) {
        const adminRes = await this.mail.dispatchEmail({
          dedupeKey: `career:admin-alert:${createdApp.id}`,
          category: 'CAREER_APPLICATION_ADMIN_ALERT',
          recipientEmail: adminEmail,
          recipientName: 'BOSLA Recruitment Admin',
          subjectAr: `طلب توظيف جديد (${createdApp.referenceCode}) — ${job.titleAr}`,
          textAr: `وصل طلب توظيف جديد على وظيفة "${job.titleAr}".\nالمرجع: ${createdApp.referenceCode}\nلغة التقديم: ${locale.toUpperCase()}\nيرجى الدخول إلى لوحة التحكم (/admin/careers?tab=applications) للمراجعة.`,
          htmlAr: `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.7;color:#0C1444;padding:20px;">
              <h2 style="color:#5E22DC;">وصول طلب توظيف جديد</h2>
              <p>الوظيفة: <strong>${escapeHtml(job.titleAr)}</strong></p>
              <p>الرقم المرجعي: <strong style="font-family:monospace;">${escapeHtml(createdApp.referenceCode)}</strong></p>
              <p>لغة التقديم: <strong>${escapeHtml(locale.toUpperCase())}</strong></p>
              <p>لمراجعة الطلب وتنزيل السيرة الذاتية يرجى الدخول إلى لوحة التحكم &larr; الوظائف وطلبات التوظيف.</p>
            </div>`,
          payload: {
            applicationId: createdApp.id,
            referenceCode: createdApp.referenceCode,
          },
        });
        adminMailOk = adminRes.ok;
      }

      if (applicantRes.ok || adminMailOk) {
        await this.prisma.jobApplication.update({
          where: { id: createdApp.id },
          data: {
            ...(applicantRes.ok ? { confirmationEmailSentAt: new Date() } : {}),
            ...(adminMailOk ? { adminEmailSentAt: new Date() } : {}),
          },
        });
      }
    } catch {
      mailWarning =
        isEn
          ? 'Application saved, but outbound email could not be sent right now.'
          : 'تم حفظ الطلب بنجاح، لكن تعذر إرسال البريد الإلكتروني حالياً.';
    }

    await this.audit.log({
      actorId: null,
      actorRole: null,
      action: 'CAREER_APPLICATION_SUBMITTED',
      entityType: 'JobApplication',
      entityId: createdApp.id,
      ipAddress: params.ipAddress,
      metadata: {
        actorType: 'PUBLIC_APPLICANT',
        jobId: job.id,
        referenceCode: createdApp.referenceCode,
        submissionLocale: locale,
      },
    });

    return {
      ok: true,
      idempotentReplay: false,
      referenceCode: createdApp.referenceCode,
      submissionLocale: createdApp.submissionLocale,
      mail: {
        dispatched: mailDispatched,
        warning: mailWarning,
      },
    };
  }

  private async dispatchInternalAdminNotifications(params: {
    applicationId: string;
    referenceCode: string;
    applicantName: string;
    jobTitleAr: string;
    jobTitleEn: string;
  }) {
    const admins = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        OR: [
          { role: { in: ['SUPER_ADMIN', 'ADMIN', 'ACADEMY_MANAGER'] } },
          {
            assignedUserRoles: {
              some: {
                role: { code: { in: ['SUPER_ADMIN', 'ADMIN', 'ACADEMY_MANAGER'] } },
              },
            },
          },
        ],
      },
      select: { id: true },
    });
    if (admins.length === 0) return;

    await this.prisma.notification.createMany({
      data: admins.map((a) => ({
        userId: a.id,
        type: 'CAREER_APPLICATION_RECEIVED',
        titleAr: `طلب توظيف جديد: ${params.jobTitleAr}`,
        titleEn: `New Job Application: ${params.jobTitleEn}`,
        bodyAr: `تقدّم ${params.applicantName} برقم مرجعي ${params.referenceCode}.`,
        bodyEn: `${params.applicantName} submitted application ${params.referenceCode}.`,
        actionUrl: '/admin/careers?tab=applications',
        dedupKey: `career_app:${params.applicationId}:${a.id}`,
      })),
      skipDuplicates: true,
    });
  }

  // ============================================================================
  // ADMIN VACANCIES MANAGEMENT
  // ============================================================================

  async listJobsForAdmin() {
    const jobs = await this.prisma.careerOpportunity.findMany({
      orderBy: [{ isArchived: 'asc' }, { sortOrder: 'asc' }, { createdAt: 'desc' }],
      include: {
        _count: {
          select: { applications: true },
        },
      },
    });

    const groupedStatuses = await this.prisma.jobApplication.groupBy({
      by: ['jobId', 'status'],
      _count: { _all: true },
    });
    const statusMap = new Map<string, Record<string, number>>();
    for (const row of groupedStatuses) {
      const entry = statusMap.get(row.jobId) ?? {};
      entry[row.status] = row._count._all;
      statusMap.set(row.jobId, entry);
    }

    return jobs.map((job) => ({
      ...job,
      applicationsCount: job._count.applications,
      statusBreakdown: statusMap.get(job.id) ?? {},
    }));
  }

  private async resolveUniqueSlug(baseSlug: string, excludeId?: string | null): Promise<string> {
    let candidate = baseSlug;
    for (let i = 0; i < 6; i++) {
      const existing = await this.prisma.careerOpportunity.findUnique({
        where: { slug: candidate },
        select: { id: true },
      });
      if (!existing || existing.id === excludeId) return candidate;
      candidate = generateJobSlugCandidate(baseSlug);
    }
    return generateJobSlugCandidate(baseSlug);
  }

  async saveCareerOpportunity(adminId: string, rawInput: unknown, ipAddress?: string) {
    const body = (rawInput || {}) as Record<string, unknown>;
    const parsed = careerOpportunityUpsertSchema.parse(body);
    const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : null;
    const existing = id
      ? await this.prisma.careerOpportunity.findUnique({ where: { id } })
      : null;
    if (id && !existing) {
      throw new NotFoundException('الوظيفة المطلوب تعديلها غير موجودة');
    }

    const empFallback = EMPLOYMENT_LABEL[parsed.employmentTypeCode] || EMPLOYMENT_LABEL.FULL_TIME;
    const deadlineDate = parsed.applicationDeadline?.trim()
      ? new Date(parsed.applicationDeadline.trim())
      : null;
    if (deadlineDate && Number.isNaN(deadlineDate.getTime())) {
      throw new BadRequestException('تاريخ الموعد النهائي للتقديم غير صالح');
    }

    // Strict independent language publishing rules:
    // - Creating a new vacancy from Admin Dashboard defaults BOTH AR & EN to draft (false) unless
    //   legacy quick-CMS caller passes explicit isPublished=true without arPublished/enPublished flags.
    let nextArPublished = existing ? existing.arPublished : false;
    let nextEnPublished = existing ? existing.enPublished : false;

    if (parsed.arPublished !== undefined) {
      nextArPublished = parsed.arPublished;
    } else if (parsed.isPublished !== undefined && parsed.enPublished === undefined) {
      nextArPublished = parsed.isPublished;
    }
    if (parsed.enPublished !== undefined) {
      nextEnPublished = parsed.enPublished;
    }

    const titleEnClean = parsed.titleEn?.trim() || null;
    const summaryEnClean = parsed.summaryEn?.trim() || null;
    if (nextEnPublished && (!titleEnClean || titleEnClean.length < 3 || !summaryEnClean || summaryEnClean.length < 10)) {
      throw new BadRequestException(
        'لا يمكن نشر النسخة الإنجليزية قبل إدخال المسمى الوظيفي والوصف الوظيفي بالإنجليزية',
      );
    }

    const desiredSlug = parsed.slug?.trim()
      ? parsed.slug.trim()
      : existing?.slug || generateJobSlugCandidate(titleEnClean || parsed.titleAr);
    const slug = await this.resolveUniqueSlug(desiredSlug, id);

    const nextIsClosed = parsed.isClosed ?? existing?.isClosed ?? false;
    const nextIsArchived = parsed.isArchived ?? existing?.isArchived ?? false;
    const now = new Date();

    const data: Prisma.CareerOpportunityUncheckedCreateInput = {
      slug,
      titleAr: parsed.titleAr,
      titleEn: titleEnClean,
      departmentAr: parsed.departmentAr?.trim() || null,
      departmentEn: parsed.departmentEn?.trim() || null,
      locationAr: parsed.locationAr?.trim() || null,
      locationEn: parsed.locationEn?.trim() || null,
      workMode: parsed.workMode,
      employmentTypeCode: parsed.employmentTypeCode,
      employmentTypeAr: parsed.employmentTypeAr?.trim() || empFallback.ar,
      employmentTypeEn: parsed.employmentTypeEn?.trim() || empFallback.en,
      summaryAr: parsed.summaryAr,
      summaryEn: summaryEnClean,
      responsibilitiesAr: parsed.responsibilitiesAr?.trim() || null,
      responsibilitiesEn: parsed.responsibilitiesEn?.trim() || null,
      requirementsAr: parsed.requirementsAr?.trim() || null,
      requirementsEn: parsed.requirementsEn?.trim() || null,
      experienceRequiredAr: parsed.experienceRequiredAr?.trim() || null,
      experienceRequiredEn: parsed.experienceRequiredEn?.trim() || null,
      salaryMin: parsed.salaryMin ?? null,
      salaryMax: parsed.salaryMax ?? null,
      salaryCurrency: parsed.salaryCurrency || 'EGP',
      salaryVisible: parsed.salaryVisible,
      applicationDeadline: deadlineDate,
      headcount: parsed.headcount,
      applyUrl: parsed.applyUrl?.trim() || null,
      applyEmail: parsed.applyEmail?.trim() || null,
      arPublished: nextArPublished,
      enPublished: nextEnPublished,
      isPublished: Boolean(nextArPublished || nextEnPublished),
      isClosed: nextIsClosed,
      closedAt: nextIsClosed ? existing?.closedAt ?? now : null,
      isArchived: nextIsArchived,
      archivedAt: nextIsArchived ? existing?.archivedAt ?? now : null,
      sortOrder: parsed.sortOrder,
      ...(existing ? {} : { createdById: adminId }),
    };

    const saved = existing
      ? await this.prisma.careerOpportunity.update({ where: { id: existing.id }, data })
      : await this.prisma.careerOpportunity.create({ data });

    await this.audit.log({
      actorId: adminId,
      actorRole: 'ADMIN',
      action: existing ? 'CAREER_OPPORTUNITY_UPDATED' : 'CAREER_OPPORTUNITY_CREATED',
      entityType: 'CareerOpportunity',
      entityId: saved.id,
      ipAddress,
      metadata: {
        slug: saved.slug,
        arPublished: saved.arPublished,
        enPublished: saved.enPublished,
        isClosed: saved.isClosed,
        isArchived: saved.isArchived,
      },
    });

    const appCount = await this.prisma.jobApplication.count({ where: { jobId: saved.id } });
    return { ...saved, applicationsCount: appCount };
  }

  async setJobLocalePublish(
    actor: AuthenticatedContextUser,
    jobId: string,
    rawBody: unknown,
    ipAddress?: string,
  ) {
    const parsed = careerPublishLocaleSchema.parse(rawBody ?? {});
    const job = await this.prisma.careerOpportunity.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundException('الوظيفة غير موجودة');

    if (parsed.published) {
      if (parsed.locale === 'ar' && (!job.titleAr?.trim() || !job.summaryAr?.trim() || job.summaryAr.trim().length < 10)) {
        throw new BadRequestException('يرجى استكمال المسمى والوصف العربي قبل نشر النسخة العربية');
      }
      if (parsed.locale === 'en' && (!job.titleEn?.trim() || !job.summaryEn?.trim() || job.summaryEn.trim().length < 10)) {
        throw new BadRequestException('يرجى استكمال المسمى والوصف الإنجليزي قبل نشر النسخة الإنجليزية');
      }
    }

    const nextAr = parsed.locale === 'ar' ? parsed.published : job.arPublished;
    const nextEn = parsed.locale === 'en' ? parsed.published : job.enPublished;

    const updated = await this.prisma.careerOpportunity.update({
      where: { id: job.id },
      data: {
        arPublished: nextAr,
        enPublished: nextEn,
        isPublished: Boolean(nextAr || nextEn),
      },
      include: { _count: { select: { applications: true } } },
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'CAREER_OPPORTUNITY_LOCALE_PUBLISH_UPDATED',
      entityType: 'CareerOpportunity',
      entityId: job.id,
      ipAddress,
      metadata: { locale: parsed.locale, published: parsed.published },
    });

    return { ...updated, applicationsCount: updated._count.applications };
  }

  async setJobOperationalState(
    actor: AuthenticatedContextUser,
    jobId: string,
    rawBody: unknown,
    ipAddress?: string,
  ) {
    const parsed = careerOperationalStateSchema.parse(rawBody ?? {});
    const job = await this.prisma.careerOpportunity.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundException('الوظيفة غير موجودة');

    const now = new Date();
    const nextClosed = parsed.isClosed !== undefined ? parsed.isClosed : job.isClosed;
    const nextArchived = parsed.isArchived !== undefined ? parsed.isArchived : job.isArchived;

    const updated = await this.prisma.careerOpportunity.update({
      where: { id: job.id },
      data: {
        isClosed: nextClosed,
        closedAt: nextClosed ? job.closedAt ?? now : null,
        isArchived: nextArchived,
        archivedAt: nextArchived ? job.archivedAt ?? now : null,
      },
      include: { _count: { select: { applications: true } } },
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'CAREER_OPPORTUNITY_STATE_UPDATED',
      entityType: 'CareerOpportunity',
      entityId: job.id,
      ipAddress,
      metadata: { isClosed: nextClosed, isArchived: nextArchived },
    });

    return { ...updated, applicationsCount: updated._count.applications };
  }

  async deleteCareerOpportunity(adminId: string, id: string, ipAddress?: string) {
    const existing = await this.prisma.careerOpportunity.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('الوظيفة غير موجودة');

    const appsCount = await this.prisma.jobApplication.count({ where: { jobId: id } });
    if (appsCount > 0) {
      throw new ConflictException(
        `لا يمكن حذف هذه الوظيفة لأنها مرتبطة بـ ${appsCount} من طلبات التوظيف — يمكنك إغلاقها أو أرشفتها للحفاظ على سجل المتقدمين.`,
      );
    }

    await this.prisma.careerOpportunity.delete({ where: { id } });
    await this.audit.log({
      actorId: adminId,
      actorRole: 'ADMIN',
      action: 'CAREER_OPPORTUNITY_DELETED',
      entityType: 'CareerOpportunity',
      entityId: id,
      ipAddress,
    });
    return { deleted: true, id };
  }

  // ============================================================================
  // ADMIN JOB APPLICATIONS MANAGEMENT & PRIVATE CV DOWNLOADS
  // ============================================================================

  async listApplicationsForAdmin(filters: {
    jobId?: string;
    status?: string;
    q?: string;
    fromDate?: string;
    toDate?: string;
    includeArchived?: boolean;
  }) {
    const where: Prisma.JobApplicationWhereInput = {};
    if (filters.jobId?.trim()) {
      where.jobId = filters.jobId.trim();
    }
    if (filters.status?.trim()) {
      where.status = filters.status.trim() as JobApplicationStatusValue;
    }
    if (filters.includeArchived === false) {
      where.job = { isArchived: false };
    }
    if (filters.fromDate || filters.toDate) {
      where.createdAt = {};
      if (filters.fromDate) {
        const d = new Date(filters.fromDate);
        if (!Number.isNaN(d.getTime())) where.createdAt.gte = d;
      }
      if (filters.toDate) {
        const d = new Date(filters.toDate);
        if (!Number.isNaN(d.getTime())) {
          d.setHours(23, 59, 59, 999);
          where.createdAt.lte = d;
        }
      }
    }
    if (filters.q?.trim()) {
      const q = filters.q.trim();
      where.OR = [
        { referenceCode: { contains: q, mode: 'insensitive' } },
        { applicantName: { contains: q, mode: 'insensitive' } },
        { applicantEmail: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q } },
      ];
    }

    const apps = await this.prisma.jobApplication.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      take: 250,
      select: {
        id: true,
        referenceCode: true,
        jobId: true,
        applicantName: true,
        applicantEmail: true,
        phone: true,
        portfolioUrl: true,
        coverMessage: true,
        submissionLocale: true,
        status: true,
        cvOriginalName: true,
        cvMimeType: true,
        cvSizeBytes: true,
        statusUpdatedAt: true,
        statusUpdatedByName: true,
        confirmationEmailSentAt: true,
        adminEmailSentAt: true,
        createdAt: true,
        job: {
          select: {
            id: true,
            slug: true,
            titleAr: true,
            titleEn: true,
            isClosed: true,
            isArchived: true,
          },
        },
        _count: {
          select: { notes: true, statusLogs: true },
        },
      },
    });

    return apps;
  }

  async getApplicationDetailForAdmin(applicationId: string) {
    const app = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      select: {
        id: true,
        referenceCode: true,
        jobId: true,
        applicantName: true,
        applicantEmail: true,
        phone: true,
        portfolioUrl: true,
        coverMessage: true,
        submissionLocale: true,
        privacyConsentAccepted: true,
        privacyConsentAt: true,
        status: true,
        cvOriginalName: true,
        cvMimeType: true,
        cvSizeBytes: true,
        cvSha256: true,
        statusUpdatedAt: true,
        statusUpdatedById: true,
        statusUpdatedByName: true,
        confirmationEmailSentAt: true,
        adminEmailSentAt: true,
        createdAt: true,
        updatedAt: true,
        job: {
          select: {
            id: true,
            slug: true,
            titleAr: true,
            titleEn: true,
            departmentAr: true,
            departmentEn: true,
            isClosed: true,
            isArchived: true,
          },
        },
        notes: {
          orderBy: [{ createdAt: 'desc' }],
        },
        statusLogs: {
          orderBy: [{ createdAt: 'desc' }],
        },
      },
    });

    if (!app) {
      throw new NotFoundException('طلب التوظيف غير موجود');
    }
    return app;
  }

  async updateApplicationStatus(
    actor: AuthenticatedContextUser,
    applicationId: string,
    rawBody: unknown,
    ipAddress?: string,
  ) {
    const parsed = jobApplicationStatusUpdateSchema.parse(rawBody ?? {});
    const existing = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
    });
    if (!existing) throw new NotFoundException('طلب التوظيف غير موجود');

    const now = new Date();
    const noteClean = parsed.internalNote?.trim() || null;

    await this.prisma.$transaction(async (tx) => {
      await tx.jobApplication.update({
        where: { id: existing.id },
        data: {
          status: parsed.status,
          statusUpdatedAt: now,
          statusUpdatedById: actor.id,
          statusUpdatedByName: actor.fullName,
        },
      });

      await tx.jobApplicationStatusLog.create({
        data: {
          applicationId: existing.id,
          fromStatus: existing.status,
          toStatus: parsed.status,
          actorId: actor.id,
          actorName: actor.fullName,
          noteText: noteClean,
        },
      });

      if (noteClean) {
        await tx.jobApplicationNote.create({
          data: {
            applicationId: existing.id,
            authorId: actor.id,
            authorName: actor.fullName,
            noteText: noteClean,
          },
        });
      }
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'CAREER_APPLICATION_STATUS_UPDATED',
      entityType: 'JobApplication',
      entityId: existing.id,
      ipAddress,
      metadata: {
        referenceCode: existing.referenceCode,
        fromStatus: existing.status,
        toStatus: parsed.status,
      },
    });

    // Explicitly returns detailed application WITHOUT dispatching acceptance/rejection emails
    return this.getApplicationDetailForAdmin(existing.id);
  }

  async addInternalNote(
    actor: AuthenticatedContextUser,
    applicationId: string,
    rawBody: unknown,
    ipAddress?: string,
  ) {
    const parsed = jobApplicationNoteCreateSchema.parse(rawBody ?? {});
    const existing = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      select: { id: true, referenceCode: true },
    });
    if (!existing) throw new NotFoundException('طلب التوظيف غير موجود');

    const note = await this.prisma.jobApplicationNote.create({
      data: {
        applicationId: existing.id,
        authorId: actor.id,
        authorName: actor.fullName,
        noteText: parsed.noteText,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'CAREER_APPLICATION_NOTE_ADDED',
      entityType: 'JobApplication',
      entityId: existing.id,
      ipAddress,
      metadata: { referenceCode: existing.referenceCode, noteId: note.id },
    });

    return note;
  }

  async issueCvDownloadToken(
    actor: AuthenticatedContextUser,
    applicationId: string,
    ipAddress?: string,
  ) {
    const app = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      select: {
        id: true,
        referenceCode: true,
        cvStorageKey: true,
        cvOriginalName: true,
        cvMimeType: true,
      },
    });
    if (!app) throw new NotFoundException('طلب التوظيف غير موجود');

    const filePath = this.storage.resolveSafeSubpath(
      this.storage.privateCvsDir,
      app.cvStorageKey,
    );
    try {
      await fs.access(filePath);
    } catch {
      throw new NotFoundException('ملف السيرة الذاتية غير متاح على المخزن');
    }

    const expiresInSeconds = 60;
    const token = this.storage.signCvDownloadToken({
      applicationId: app.id,
      actorId: actor.id,
      exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'CAREER_CV_DOWNLOAD_TOKEN_ISSUED',
      entityType: 'JobApplication',
      entityId: app.id,
      ipAddress,
      metadata: { referenceCode: app.referenceCode },
    });

    return {
      token,
      expiresInSeconds,
      downloadUrl: `/api/v1/careers/cv-download?token=${encodeURIComponent(token)}`,
    };
  }

  private async resolveCvFileInternal(applicationId: string) {
    const app = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      select: {
        id: true,
        referenceCode: true,
        cvStorageKey: true,
        cvOriginalName: true,
        cvMimeType: true,
      },
    });
    if (!app) throw new NotFoundException('طلب التوظيف غير موجود');

    const filePath = this.storage.resolveSafeSubpath(
      this.storage.privateCvsDir,
      app.cvStorageKey,
    );
    try {
      await fs.access(filePath);
    } catch {
      throw new NotFoundException('ملف السيرة الذاتية غير متاح');
    }

    const ext = path.extname(app.cvStorageKey) || '.pdf';
    return {
      filePath,
      mimeType: app.cvMimeType,
      downloadFilename: `${app.referenceCode}${ext}`,
      originalName: app.cvOriginalName,
    };
  }

  async resolveCvFileForAdmin(
    actor: AuthenticatedContextUser,
    applicationId: string,
    ipAddress?: string,
  ) {
    const resolved = await this.resolveCvFileInternal(applicationId);
    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'CAREER_CV_DOWNLOADED',
      entityType: 'JobApplication',
      entityId: applicationId,
      ipAddress,
    });
    return resolved;
  }

  async resolveCvFileBySignedToken(token: string) {
    const payload = this.storage.verifyCvDownloadToken((token || '').trim());
    if (!payload) {
      throw new BadRequestException('رابط تنزيل السيرة الذاتية غير صالح أو منتهي الصلاحية');
    }
    const resolved = await this.resolveCvFileInternal(payload.applicationId);
    await this.audit.log({
      actorId: payload.actorId,
      actorRole: 'ADMIN',
      action: 'CAREER_CV_DOWNLOADED_TOKEN',
      entityType: 'JobApplication',
      entityId: payload.applicationId,
    });
    return resolved;
  }

  async deleteApplicationAndFiles(
    actor: AuthenticatedContextUser,
    applicationId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      select: { id: true, referenceCode: true, cvStorageKey: true },
    });
    if (!existing) throw new NotFoundException('طلب التوظيف غير موجود');

    const cvPath = this.storage.resolveSafeSubpath(
      this.storage.privateCvsDir,
      existing.cvStorageKey,
    );

    await this.prisma.jobApplication.delete({ where: { id: existing.id } });
    await fs.unlink(cvPath).catch(() => {});

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'CAREER_APPLICATION_PURGED',
      entityType: 'JobApplication',
      entityId: existing.id,
      ipAddress,
      metadata: { referenceCode: existing.referenceCode },
    });

    return { deleted: true, id: existing.id, referenceCode: existing.referenceCode };
  }

  // ============================================================================
  // CAREERS RETENTION & NOTIFICATION EMAIL POLICY
  // ============================================================================

  async getCareersPolicyForAdmin() {
    const [policy, smtp, effectiveAdminEmail] = await Promise.all([
      this.resolvePolicy(),
      this.mail.resolveSmtpConfig(),
      this.resolveEffectiveAdminEmail(await this.resolvePolicy()),
    ]);

    return {
      ...policy,
      effectiveAdminEmail,
      smtpEnabled: Boolean(smtp.isEnabled && smtp.host && smtp.fromEmail),
      smtpHostConfigured: Boolean(smtp.host),
      missingOperationalSettings: [
        ...(!smtp.isEnabled || !smtp.host || !smtp.fromEmail ? ['SMTP_NOT_ENABLED'] : []),
        ...(!effectiveAdminEmail ? ['ADMIN_NOTIFICATION_EMAIL_MISSING'] : []),
      ],
    };
  }

  async updateCareersPolicyForAdmin(
    actor: AuthenticatedContextUser,
    rawBody: unknown,
    ipAddress?: string,
  ) {
    const parsed = careersPolicyUpdateSchema.parse(rawBody ?? {});
    const value: CareersPolicyConfig = {
      adminNotificationEmail: parsed.adminNotificationEmail?.trim() || '',
      retentionDays: parsed.retentionDays,
      maxCvSizeMb: parsed.maxCvSizeMb,
    };

    await this.prisma.siteSetting.upsert({
      where: { key: CAREERS_POLICY_SETTING_KEY },
      update: { value: value as unknown as Prisma.InputJsonValue, updatedById: actor.id },
      create: {
        key: CAREERS_POLICY_SETTING_KEY,
        value: value as unknown as Prisma.InputJsonValue,
        updatedById: actor.id,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'CAREERS_POLICY_UPDATED',
      entityType: 'SiteSetting',
      entityId: CAREERS_POLICY_SETTING_KEY,
      ipAddress,
      metadata: { retentionDays: value.retentionDays, maxCvSizeMb: value.maxCvSizeMb },
    });

    return this.getCareersPolicyForAdmin();
  }
}
