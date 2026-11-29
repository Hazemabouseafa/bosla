import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, Award, ClipboardCheck, GraduationCap } from 'lucide-react';
import {
  formatLocaleEgp,
  formatLocaleNumber,
  resolveLocalizedField,
} from '@bosla/shared';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { Badge, Button, Card } from '@/components/ui/primitives';
import { DiplomaSubmissionBox } from '@/components/learning/DiplomaSubmissionBox';
import { SmartLearningCta } from '@/components/learning/SmartLearningCta';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [{ locale }, diploma] = await Promise.all([
    getRequestI18n(),
    serverApiGet<any>(`/catalog/diplomas/${encodeURIComponent(slug)}`).catch(() => null),
  ]);

  if (!diploma) {
    return buildLocalizedPageMetadata({
      locale,
      pathname: `/diplomas/${slug}`,
      titleAr: 'الدبلومة غير موجودة | بوصلة',
      titleEn: 'Diploma Not Found | BOSLA',
      descriptionAr: 'الدبلومة المهنية المطلوبة غير متوفرة حالياً.',
      descriptionEn: 'The requested professional diploma is not currently available.',
    });
  }

  return buildLocalizedPageMetadata({
    locale,
    pathname: `/diplomas/${diploma.slug}`,
    titleAr: `${diploma.titleAr} | دبلومات بوصلة`,
    titleEn: `${resolveLocalizedField(diploma.titleAr, diploma.titleEn, 'en').value} | BOSLA Diplomas`,
    descriptionAr: (diploma.descriptionAr || '').slice(0, 160),
    descriptionEn: resolveLocalizedField(
      diploma.descriptionAr || '',
      diploma.descriptionEn,
      'en',
    ).value.slice(0, 160),
  });
}

export default async function DiplomaDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const [{ slug }, { locale, isEn, t }] = await Promise.all([
    params,
    getRequestI18n(['public']),
  ]);
  const diploma = await serverApiGet<any>(
    `/catalog/diplomas/${encodeURIComponent(slug)}`,
  );
  if (!diploma) notFound();

  const ArrowIcon = isEn ? ArrowRight : ArrowLeft;
  const diplomaTitle = resolveLocalizedField(diploma.titleAr, diploma.titleEn, locale).value;
  const diplomaDescription = resolveLocalizedField(
    diploma.descriptionAr,
    diploma.descriptionEn,
    locale,
  ).value;

  return (
    <PublicPageLayout>
      <section className="relative overflow-hidden border-b border-[#8CA2FF]/16 bg-[#070D2B] text-[#EEF0FF] py-12 sm:py-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bosla-blueprint-grid opacity-35"
        />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 space-y-4">
          <div className="hero-seq-1 flex flex-wrap items-center gap-3">
            <p className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#C084FC] tabular-nums">
              <GraduationCap className="h-4 w-4 text-[#C084FC]" />
              {isEn
                ? `Accredited Professional Diploma • ${formatLocaleNumber(diploma.totalHours, locale)} hours`
                : `دبلومة مهنية معتمدة • ${formatLocaleNumber(diploma.totalHours, locale)} ساعة`}
            </p>
            {diploma.includedInMembership === false ? (
              <Badge tone="purple">
                {isEn
                  ? 'Standalone Program (Outside Membership)'
                  : 'برنامج مستقل (غير مشمول في العضوية)'}
              </Badge>
            ) : (
              <Badge tone="success">
                {isEn
                  ? `Included in Membership / Single Purchase ${formatLocaleEgp(diploma.priceCents ?? 180000, locale)}`
                  : `شامل ضمن العضوية / شراء منفرد ${formatLocaleEgp(diploma.priceCents ?? 180000, locale)}`}
              </Badge>
            )}
          </div>
          <h1 className="hero-seq-2 text-3xl font-extrabold text-[#EEF0FF] sm:text-4xl">{diplomaTitle}</h1>
          <p className="hero-seq-3 max-w-3xl text-base leading-[1.8] text-[#A9B1E0]">{diplomaDescription}</p>
          {diploma.instructorAssignments?.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-semibold text-[#A9B1E0]">
                {isEn ? 'Participating Instructors:' : 'المدربون المشاركون في الدبلومة:'}
              </span>
              {diploma.instructorAssignments.map((a: any) => (
                <span
                  key={a.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#8CA2FF]/22 bg-[#0F1A4A] px-3 py-1 text-xs font-semibold text-[#EEF0FF]"
                >
                  {a.instructor?.fullName}
                  <span className="text-[#8CA2FF]">
                    ({resolveLocalizedField(a.roleTitleAr, a.roleTitleEn, locale).value})
                  </span>
                </span>
              ))}
            </div>
          )}
          <div className="hero-seq-4 flex flex-wrap items-center gap-3">
            <SmartLearningCta
              kind="diploma"
              targetId={diploma.id}
              slug={diploma.slug}
              titleAr={diploma.titleAr}
              titleEn={diploma.titleEn}
              priceCents={Number(diploma.priceCents ?? 180000)}
              compareAtPriceCents={diploma.compareAtPriceCents}
              includedInMembership={diploma.includedInMembership !== false}
              allowIndividualPurchase={diploma.allowIndividualPurchase !== false}
              firstCourseSlug={diploma.courses?.[0]?.course?.slug}
            />
            <Link href="/certificates/verify" className="pt-2">
              <Button variant="outline" size="lg">
                <Award className="h-4 w-4" />
                {isEn ? 'Certificate Verification' : 'نموذج التحقق من الشهادة'}
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-6">
          <h2 className="text-xl font-extrabold text-[#EEF0FF] tabular-nums">
            {isEn
              ? `Courses Included in Diploma (${formatLocaleNumber(diploma.courses?.length ?? 0, locale)})`
              : `الكورسات المكونة للدبلومة (${formatLocaleNumber(diploma.courses?.length ?? 0, locale)})`}
          </h2>
          <div className="space-y-3">
            {(diploma.courses ?? []).map((item: any, idx: number) => {
              const v = item.course?.publishedVersion;
              return (
                <Card
                  key={item.id}
                  spotlight
                  className="bosla-card-hover p-5 flex items-center justify-between gap-4"
                >
                  <div>
                    <span className="text-xs sm:text-sm font-bold text-[#8CA2FF] tabular-nums">
                      {isEn
                        ? `Module ${formatLocaleNumber(idx + 1, locale)}`
                        : `الوحدة ${formatLocaleNumber(idx + 1, locale)}`}
                    </span>
                    <h3 className="text-base font-extrabold text-[#EEF0FF]">
                      {
                        resolveLocalizedField(
                          v?.titleAr || item.course?.slug,
                          v?.titleEn,
                          locale,
                        ).value
                      }
                    </h3>
                    <p className="text-xs sm:text-sm text-[#A9B1E0] mt-1 tabular-nums">
                      {isEn ? 'Instructor: ' : 'المدرب: '}
                      {item.course?.instructor?.fullName} •{' '}
                      {t('courses.durationMinutes', {
                        count: formatLocaleNumber(v?.durationMinutes ?? 0, locale),
                      })}
                    </p>
                  </div>
                  <Link href={`/courses/${item.course.slug}`}>
                    <Button variant="outline" size="sm">
                      {t('courses.viewCourse')}
                      <ArrowIcon className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </Card>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <Card spotlight className="p-6">
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-[#EEF0FF] mb-4">
              <ClipboardCheck className="h-5 w-5 text-[#8CA2FF]" />
              {isEn
                ? 'Assessments & Applied Capstone Project'
                : 'التقييمات ومشروع التخرج العملي'}
            </h2>
            {(diploma.assessments ?? []).length === 0 ? (
              <p className="text-sm leading-[1.8] text-[#A9B1E0]">
                {isEn
                  ? 'Your diploma certificate is issued automatically once you pass the assessments of all constituent courses.'
                  : 'يتم احتساب الشهادة تلقائياً فور اجتياز اختبارات الكورسات المكونة للدبلومة.'}
              </p>
            ) : (
              <div className="space-y-4">
                {diploma.assessments.map((ass: any) => (
                  <div key={ass.id} className="space-y-3 rounded-2xl border border-[#8CA2FF]/18 bg-[#0B1440]/85 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-[#EEF0FF]">
                        {resolveLocalizedField(ass.titleAr, ass.titleEn, locale).value}
                      </p>
                      <Badge tone="info" className="tabular-nums">
                        {isEn
                          ? `Pass ${formatLocaleNumber(ass.passingScorePercent, locale)}%`
                          : `النجاح ${formatLocaleNumber(ass.passingScorePercent, locale)}%`}
                      </Badge>
                    </div>
                    <p className="text-sm text-[#A9B1E0]">
                      {resolveLocalizedField(ass.descriptionAr, ass.descriptionEn, locale).value}
                    </p>
                    <DiplomaSubmissionBox assessmentId={ass.id} diplomaSlug={diploma.slug} />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </section>
    </PublicPageLayout>
  );
}
