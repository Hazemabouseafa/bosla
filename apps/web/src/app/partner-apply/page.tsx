import React from 'react';
import type { Metadata } from 'next';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { BoslaPartnerApplySection } from '@/components/home/BoslaPartnerApplySection';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/partner-apply',
    titleAr: 'انضم كشريك نجاح — أكاديمية بوصلة',
    titleEn: 'Become a Success Partner — BOSLA Academy',
    descriptionAr:
      'شراكات تدريب الشركات، رعاية البرامج، واستضافة الخريجين في قطاع الإنتاج البيطري والزراعي.',
    descriptionEn:
      'Partner with BOSLA Academy for corporate team training, curriculum sponsorship, and field internships.',
  });
}

export default async function PartnerApplyPage() {
  const [{ isEn }, liveLayout] = await Promise.all([
    getRequestI18n(),
    serverApiGet<any>('/catalog/live-layout'),
  ]);
  const liveCfg = liveLayout?.layout ?? liveLayout?.config ?? {};
  const override = liveCfg?.pageOverrides?.['partner-apply'] ?? {};

  return (
    <PublicPageLayout>
      <BoslaPartnerApplySection
        titleAr={
          isEn
            ? override.titleEn ||
              liveCfg?.partner_apply?.titleEn ||
              'Become a BOSLA Success Partner'
            : override.titleAr || liveCfg?.partner_apply?.titleAr || 'انضم كشريك نجاح مع بوصلة'
        }
        subtitleAr={
          isEn
            ? override.subtitleEn ||
              liveCfg?.partner_apply?.subtitleEn ||
              'Institutional workforce training, curriculum sponsorship, and real field internship collaborations.'
            : override.subtitleAr ||
              liveCfg?.partner_apply?.subtitleAr ||
              'شراكات تأهيل الفرق، رعاية المناهج، واستضافة التدريب الميداني في قطاع الإنتاج الحيواني والداجني.'
        }
      />
    </PublicPageLayout>
  );
}
