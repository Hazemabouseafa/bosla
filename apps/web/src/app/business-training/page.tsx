import Link from 'next/link';
import { ArrowUpRight, Building2, MessageCircle } from 'lucide-react';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { getRequestI18n } from '@/i18n/server';

export default async function BusinessTrainingPage() {
  const { isEn } = await getRequestI18n(['public']);
  const choices = [
    { href: '/business-training/consultation', Icon: MessageCircle, title: isEn ? 'Request a consultation' : 'اطلب استشارة', detail: isEn ? 'Tell us what your company needs and we’ll follow up.' : 'احكي لنا عن احتياج شركتك وفريق بوصلة هيتواصل معاك.' },
    { href: '/business-training/company', Icon: Building2, title: isEn ? 'Train your company team' : 'درّب فريق شركتك', detail: isEn ? 'Register your company so we can arrange team training.' : 'سجّل بيانات شركتك علشان نرتّب تدريب لفريقك.' },
  ];
  return <PublicPageLayout><main className="mx-auto max-w-4xl px-5 py-14">
    <h1 className="mb-6 text-3xl font-extrabold sm:text-4xl">{isEn ? 'Training and consulting for companies' : 'التدريب والاستشارات للشركات'}</h1>
    <div className="divide-y divide-[var(--bosla-border-subtle)] border-y border-[var(--bosla-border-subtle)]">
      {choices.map(({ href, Icon, title, detail }) => <Link key={href} href={href} className="flex items-center gap-4 px-2 py-6 hover:bg-white/5">
        <Icon className="h-6 w-6 shrink-0 text-[var(--bosla-accent)]" aria-hidden="true" />
        <div className="min-w-0 flex-1"><h2 className="text-lg font-bold">{title}</h2><p className="mt-1 text-sm text-bosla-muted">{detail}</p></div>
        <ArrowUpRight className="h-5 w-5 shrink-0" aria-hidden="true" />
      </Link>)}
    </div>
  </main></PublicPageLayout>;
}
