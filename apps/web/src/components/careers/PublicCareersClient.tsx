'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Briefcase, CalendarClock, MapPin } from 'lucide-react';
import { API_BASE_URL } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';
import { PageHero } from '@/components/layout/PageHero';
import { AlertBanner, Badge, Button, Card } from '@/components/ui/primitives';
import {
  formatSalaryRangeText,
  getEmploymentTypeLabel,
  getWorkModeLabel,
} from '@/components/admin/careers-ui-meta';

export function PublicCareersClient({
  initialLocale,
  initialJobs,
}: {
  initialLocale: 'ar' | 'en';
  initialJobs: any[];
}) {
  const { locale, previewContentLocale, t, formatNumber, formatDate } = useI18n();
  const activeLocale = previewContentLocale ?? locale;
  const effectiveIsEn = activeLocale === 'en';
  const [jobs, setJobs] = useState<any[]>(initialJobs);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (activeLocale === initialLocale) {
      setJobs(initialJobs);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch(`${API_BASE_URL}/catalog/careers?locale=${activeLocale}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then((payload) => {
        if (cancelled) return;
        const list = Array.isArray(payload) ? payload : payload?.data ?? [];
        setJobs(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) setJobs([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeLocale, initialJobs, initialLocale]);

  const ArrowIcon = effectiveIsEn ? ArrowRight : ArrowLeft;

  return (
    <div dir={effectiveIsEn ? 'ltr' : 'rtl'}>
      <PageHero
        badge={
          <span data-bosla-i18n-key="careers.badge">{t('careers.badge')}</span> as unknown as string
        }
        title={
          <span data-bosla-i18n-key="careers.heroTitle">{t('careers.heroTitle')}</span> as unknown as string
        }
        highlight={
          <span data-bosla-i18n-key="careers.heroHighlight">
            {t('careers.heroHighlight')}
          </span> as unknown as string
        }
        subtitle={
          <span data-bosla-i18n-key="careers.heroSubtitle">
            {t('careers.heroSubtitle')}
          </span> as unknown as string
        }
        align="center"
      />

      <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 space-y-6">
        {loading ? (
          <Card className="p-8 text-center text-sm text-[#A9B1E0]">
            {effectiveIsEn ? 'Loading open vacancies...' : 'جاري تحميل الوظائف المتاحة...'}
          </Card>
        ) : jobs.length === 0 ? (
          <Card className="p-8 text-center space-y-4" data-testid="careers-empty-state">
            <Briefcase className="mx-auto h-10 w-10 text-[#8CA2FF]" />
            <h2
              data-bosla-i18n-key="careers.noJobs"
              className="text-xl font-extrabold text-[#EEF0FF]"
            >
              {t('careers.noJobs')}
            </h2>
            <p
              data-bosla-i18n-key="careers.noJobsDesc"
              className="text-sm text-[#A9B1E0] max-w-lg mx-auto"
            >
              {t('careers.noJobsDesc')}
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              <Link href="/courses">
                <Button variant="primary">
                  <span data-bosla-i18n-key="courses.exploreAll">{t('courses.exploreAll')}</span>
                </Button>
              </Link>
              <Link href="/support">
                <Button variant="outline">
                  {effectiveIsEn ? 'Support & Help Center' : 'مركز الدعم والمساعدة'}
                </Button>
              </Link>
            </div>
          </Card>
        ) : (
          <div className="space-y-4">
            <AlertBanner
              tone="info"
              title={t('careers.openCountBanner', {
                count: formatNumber(jobs.length),
              })}
            >
              <span data-bosla-i18n-key="careers.openCountDesc">{t('careers.openCountDesc')}</span>
            </AlertBanner>

            <div className="grid gap-5 md:grid-cols-2">
              {jobs.map((job) => {
                const jobTitle = effectiveIsEn ? job.titleEn || job.titleAr : job.titleAr;
                const dept = effectiveIsEn
                  ? job.departmentEn || job.departmentAr
                  : job.departmentAr;
                const loc = effectiveIsEn ? job.locationEn || job.locationAr : job.locationAr;
                const summary = effectiveIsEn ? job.summaryEn || job.summaryAr : job.summaryAr;
                const empType = getEmploymentTypeLabel(job.employmentTypeCode, effectiveIsEn);
                const workMode = getWorkModeLabel(job.workMode, effectiveIsEn);
                const salaryText = job.salaryVisible
                  ? formatSalaryRangeText({
                      salaryMin: job.salaryMin,
                      salaryMax: job.salaryMax,
                      salaryCurrency: job.salaryCurrency,
                      isEn: effectiveIsEn,
                      formatNumber,
                    })
                  : null;

                return (
                  <Card
                    key={job.id}
                    data-testid={`public-career-card-${job.slug || job.id}`}
                    data-bosla-dynamic-source="career_opportunity"
                    className="p-6 flex flex-col justify-between gap-4 border-[#22307A]"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="purple">{workMode}</Badge>
                        <Badge tone="info">{empType}</Badge>
                        {dept && <Badge tone="neutral">{dept}</Badge>}
                        {salaryText && <Badge tone="success">{salaryText}</Badge>}
                      </div>
                      <h2 className="text-lg font-extrabold text-[#EEF0FF]">
                        <Link
                          href={`/careers/${job.slug || job.id}`}
                          className="hover:text-[#8CA2FF] transition-colors"
                        >
                          {jobTitle}
                        </Link>
                      </h2>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-[#A9B1E0]">
                        {loc && (
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-[#8CA2FF]" />
                            {loc}
                          </span>
                        )}
                        {job.applicationDeadline && (
                          <span className="inline-flex items-center gap-1.5">
                            <CalendarClock className="h-3.5 w-3.5 text-[#F5B94A]" />
                            {effectiveIsEn ? 'Deadline:' : 'حتى:'} {formatDate(job.applicationDeadline)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm leading-relaxed text-[#C2CAF2] line-clamp-3 whitespace-pre-line">
                        {summary}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#22307A] pt-4">
                      <Link href={`/careers/${job.slug || job.id}`}>
                        <Button variant="outline" size="sm">
                          <span data-bosla-i18n-key="careers.viewDetails">
                            {t('careers.viewDetails')}
                          </span>
                        </Button>
                      </Link>
                      <Link href={`/careers/${job.slug || job.id}#apply-form`}>
                        <Button
                          variant="primary"
                          size="sm"
                          data-testid={`career-card-apply-${job.slug || job.id}`}
                        >
                          <span data-bosla-i18n-key="careers.applyNow">{t('careers.applyNow')}</span>
                          <ArrowIcon className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
