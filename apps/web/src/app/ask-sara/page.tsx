import React from 'react';
import type { Metadata } from 'next';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { AskSaraPageClient } from '@/components/assistant/AskSaraPageClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  const liveLayout = await serverApiGet<any>(`/catalog/live-layout?pageKey=ask-sara&locale=${locale}`);
  const assistant = liveLayout?.layout?.assistant;
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/ask-sara',
    titleAr: assistant?.pageTitleAr || 'اسأل سارة — المساعد الذكي',
    titleEn: assistant?.pageTitleEn || 'Ask Sara — AI Assistant',
    descriptionAr: 'تواصل مباشرة مع مساعد سارة على Muse AI للاستفسار عن كورسات وبرامج أكاديمية بوصلة.',
    descriptionEn: 'Chat with Sara on Muse AI for instant answers on BOSLA Academy courses and memberships.',
  });
}

export default async function AskSaraPage() {
  const { locale } = await getRequestI18n();
  const liveLayout = await serverApiGet<any>(`/catalog/live-layout?pageKey=ask-sara&locale=${locale}`);
  return <AskSaraPageClient initialAssistant={liveLayout?.layout?.assistant ?? null} />;
}
