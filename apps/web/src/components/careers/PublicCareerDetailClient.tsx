'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  ExternalLink,
  Lock,
  MapPin,
  Users,
} from 'lucide-react';
import { API_BASE_URL } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';
import { AlertBanner, Badge, Button, Card } from '@/components/ui/primitives';
import {
  formatSalaryRangeText,
  getEmploymentTypeLabel,
  getWorkModeLabel,
} from '@/components/admin/careers-ui-meta';
import { CareerApplicationForm } from './CareerApplicationForm';

export function PublicCareerDetailClient({
  slug,
  initialLocale,
  initialJob,
}: {
  slug: string;
  initialLocale: 'ar' | 'en';
  initialJob: any;
}) {
  const { locale, previewContentLocale, t, formatDate, formatNumber } = useI18n();
  const activeLocale = previewContentLocale ?? locale;
  const isEn = activeLocale === 'en';
  const [job, setJob] = useState<any | null>(initialJob);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (activeLocale === initialLocale) {
      setJob(initialJob);
      setUnavailable(false);
      return;
    }
    let cancelled = false;
    fetch(
      `${API_BASE_URL}/catalog/careers/${encodeURIComponent(slug)}?locale=${activeLocale}`,
      { cache: 'no-store' },
    )
      .then(async (r) => {
        if (!r.ok) return null;
        const json = await r.json();
        return json?.data ?? json;
      })
      .then((data) => {
        if (cancelled) return;
        if (!data) {
          setJob(null);
          setUnavailable(true);
        } else {
          setJob(data);
          setUnavailable(false);
        }
      })
      .catch(() => {
        if (!cancelled) setUnavailable(true);
      });
    return () => {
      cancelled = true;
    };
  }, [activeLocale, initialJob, initialLocale, slug]);

  const BackArrow = isEn ? ArrowLeft : ArrowRight;

  if (unavailable || !job) {
    return (
      <section dir={isEn ? 'ltr' : 'rtl'} className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <Card className="p-8 text-center space-y-4">
          <h1 className="text-xl font-extrabold text-[#EEF0FF]">
            {isEn
              ? 'This vacancy is not available in English'
              : 'هذه الوظيفة غير متاحة بهذه اللغة'}
          </h1>
          <p className="text-sm text-[#A9B1E0]">
            {isEn
              ? 'It may currently be published in Arabic only or has been archived.'
              : 'قد تكون منشورة في النسخة العربية فقط أو تمت أرشفتها.'}
          </p>
          <div className="pt-2">
            <Link href="/careers">
              <Button variant="primary">
                <BackArrow className="h-4 w-4" />
                <span data-bosla-i18n-key="careers.backToList">{t('careers.backToList')}</span>
              </Button>
            </Link>
          </div>
        </Card>
      </section>
    );
  }

  const salaryText = job.salaryVisible
    ? formatSalaryRangeText({
        salaryMin: job.salaryMin,
        salaryMax: job.salaryMax,
        salaryCurrency: job.salaryCurrency,
        isEn,
        formatNumber,
      })
    : null;

  const jobTitle = isEn ? job.titleEn || job.titleAr : job.titleAr;
  const dept = isEn ? job.departmentEn || job.departmentAr : job.departmentAr;
  const loc = isEn ? job.locationEn || job.locationAr : job.locationAr;
  const workModeLabel = getWorkModeLabel(job.workMode, isEn);
  const empTypeLabel = getEmploymentTypeLabel(job.employmentTypeCode, isEn);

  return (
    <div dir={isEn ? 'ltr' : 'rtl'}>
      <section className="border-b border-[#22307A] bg-[#0B1440] py-10 sm:py-14">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-4">
          <Link
            href="/careers"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#8CA2FF] hover:underline"
          >
            <BackArrow className="h-3.5 w-3.5" />
            <span data-bosla-i18n-key="careers.backToList">{t('careers.backToList')}</span>
          </Link>

          <div
            data-bosla-dynamic-source="career_opportunity"
            className="space-y-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="purple">{workModeLabel}</Badge>
              <Badge tone="info">{empTypeLabel}</Badge>
              {dept && <Badge tone="neutral">{dept}</Badge>}
              {salaryText && <Badge tone="success">{salaryText}</Badge>}
            </div>

            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-[#EEF0FF] bosla-display-font">
              {jobTitle}
            </h1>

            <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-[#A9B1E0]">
              {loc && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-[#8CA2FF]" />
                  {loc}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-4 w-4 text-[#8CA2FF]" />
                <span data-bosla-i18n-key="careers.headcountHeading">
                  {t('careers.headcountHeading')}:
                </span>{' '}
                {formatNumber(job.headcount || 1)}
              </span>
              {job.applicationDeadline && (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock className="h-4 w-4 text-[#F5B94A]" />
                  <span data-bosla-i18n-key="careers.deadlineHeading">
                    {t('careers.deadlineHeading')}:
                  </span>{' '}
                  {formatDate(job.applicationDeadline)}
                </span>
              )}
            </div>
          </div>

          {job.canApply && (
            <div className="pt-2 flex flex-wrap gap-3">
              <a href="#apply-form">
                <Button variant="primary" size="md" data-testid="career-detail-apply-jump">
                  <span data-bosla-i18n-key="careers.applyNow">{t('careers.applyNow')}</span>
                </Button>
              </a>
              {job.applyUrl && /^https?:\/\//i.test(job.applyUrl) && (
                <a href={job.applyUrl} target="_blank" rel="noopener noreferrer">
                  <Button variant="outline" size="md">
                    <ExternalLink className="h-4 w-4" />
                    {isEn ? 'External Channel' : 'رابط خارجي إضافي'}
                  </Button>
                </a>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-8">
        <Card
          data-bosla-dynamic-source="career_opportunity"
          className="p-6 sm:p-8 space-y-6 border-[#22307A]"
        >
          <div className="space-y-2">
            <h2 className="text-lg font-extrabold text-[#EEF0FF]">
              {isEn ? 'Role Overview' : 'نبذة عن الوظيفة'}
            </h2>
            <p className="text-sm leading-relaxed text-[#C2CAF2] whitespace-pre-line">
              {job.summary}
            </p>
          </div>

          {job.responsibilities && (
            <div className="space-y-2 border-t border-[#22307A] pt-5">
              <h2
                data-bosla-i18n-key="careers.responsibilitiesHeading"
                className="text-lg font-extrabold text-[#EEF0FF]"
              >
                {t('careers.responsibilitiesHeading')}
              </h2>
              <p className="text-sm leading-relaxed text-[#C2CAF2] whitespace-pre-line">
                {job.responsibilities}
              </p>
            </div>
          )}

          {job.requirements && (
            <div className="space-y-2 border-t border-[#22307A] pt-5">
              <h2
                data-bosla-i18n-key="careers.requirementsHeading"
                className="text-lg font-extrabold text-[#EEF0FF]"
              >
                {t('careers.requirementsHeading')}
              </h2>
              <p className="text-sm leading-relaxed text-[#C2CAF2] whitespace-pre-line">
                {job.requirements}
              </p>
            </div>
          )}

          {job.experienceRequired && (
            <div className="space-y-1.5 border-t border-[#22307A] pt-5">
              <h2
                data-bosla-i18n-key="careers.experienceHeading"
                className="text-base font-extrabold text-[#EEF0FF]"
              >
                {t('careers.experienceHeading')}
              </h2>
              <p className="text-sm text-[#C2CAF2]">{job.experienceRequired}</p>
            </div>
          )}

          {salaryText && (
            <div className="space-y-1 border-t border-[#22307A] pt-5">
              <h2
                data-bosla-i18n-key="careers.salaryHeading"
                className="text-base font-extrabold text-[#EEF0FF]"
              >
                {t('careers.salaryHeading')}
              </h2>
              <p className="text-sm font-bold text-[#77E2B5]">{salaryText}</p>
            </div>
          )}
        </Card>

        {!job.canApply ? (
          <Card
            data-testid="career-closed-banner"
            className="p-6 border-bosla-danger/45 space-y-2"
          >
            <AlertBanner
              tone="danger"
              title={t('careers.closedBannerTitle')}
            >
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-4 w-4 shrink-0" />
                <span data-bosla-i18n-key="careers.closedBannerDesc">
                  {t('careers.closedBannerDesc')}
                </span>
              </span>
            </AlertBanner>
          </Card>
        ) : (
          <CareerApplicationForm
            jobSlug={job.slug || job.id}
            jobTitle={jobTitle}
            locale={activeLocale}
          />
        )}
      </section>
    </div>
  );
}
