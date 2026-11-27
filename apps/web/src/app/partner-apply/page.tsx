import React from 'react';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { BoslaPartnerApplySection } from '@/components/home/BoslaPartnerApplySection';
import { serverApiGet } from '@/lib/api';

export const dynamic = 'force-dynamic';

export default async function PartnerApplyPage() {
  const liveLayout = await serverApiGet<any>('/catalog/live-layout');
  const liveCfg = liveLayout?.layout ?? liveLayout?.config ?? {};
  const override = liveCfg?.pageOverrides?.['partner-apply'] ?? {};

  return (
    <PublicPageLayout>
      <BoslaPartnerApplySection
        titleAr={
          override.titleAr ||
          liveCfg?.partner_apply?.titleAr ||
          'انضم كشريك نجاح مع بوصلة'
        }
        subtitleAr={
          override.subtitleAr ||
          liveCfg?.partner_apply?.subtitleAr ||
          'شراكات تأهيل الفرق، رعاية المناهج، واستضافة التدريب الميداني في قطاع الإنتاج الحيواني والداجني.'
        }
      />
    </PublicPageLayout>
  );
}
