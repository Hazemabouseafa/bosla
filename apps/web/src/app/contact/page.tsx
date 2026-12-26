import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Award, Briefcase, Building2, LifeBuoy, Mail, PhoneCall } from 'lucide-react';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { PageHero } from '@/components/layout/PageHero';
import { LiveI18nText } from '@/components/live-editor/LiveI18nText';
import { Button, Card } from '@/components/ui/primitives';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/contact',
    titleAr: 'التواصل والدعم — أكاديمية بوصلة',
    titleEn: 'Contact & Partnerships — BOSLA Academy',
    descriptionAr:
      'قنوات الدعم الفني والشراكات المؤسسية وتأهيل فرق الشركات في أكاديمية بوصلة.',
    descriptionEn:
      'Official contact channels for trainee support, institutional partnerships, and corporate training.',
  });
}

export default async function ContactHubPage() {
  const [{ isEn }, liveLayout] = await Promise.all([
    getRequestI18n(['common', 'public']),
    serverApiGet<any>('/catalog/live-layout'),
  ]);
  const layout = liveLayout?.layout;
  const contact = layout?.contact;
  const social = layout?.social;

  const socialItems = [
    { label: isEn ? 'Facebook' : 'فيسبوك', href: social?.facebookUrl },
    { label: isEn ? 'YouTube' : 'يوتيوب', href: social?.youtubeUrl },
    { label: isEn ? 'LinkedIn' : 'لينكدإن', href: social?.linkedinUrl },
    { label: isEn ? 'Instagram' : 'إنستجرام', href: social?.instagramUrl },
    { label: 'X', href: social?.xUrl },
  ].filter((s) => Boolean(s.href && /^https?:\/\//i.test(s.href)));

  return (
    <PublicPageLayout>
      <PageHero
        badgeKey="contactPage.heroBadge"
        titleKey="contactPage.heroTitle"
        highlightKey="contactPage.heroHighlight"
        subtitleKey="contactPage.heroSubtitle"
      />

      <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 space-y-8">
        <div className="grid gap-6 md:grid-cols-2">
          <Card className="p-6 space-y-4 border-bosla-line">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#8CA2FF]/30 bg-bosla-deep text-bosla-tealText">
                <LifeBuoy className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-lg font-extrabold text-bosla-ink">
                  <LiveI18nText k="contactPage.supportTitle" />
                </h2>
                <p className="text-xs text-bosla-muted">
                  <LiveI18nText k="contactPage.supportTag" />
                </p>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-bosla-muted">
              <LiveI18nText k="contactPage.supportDesc" />
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Link href="/support">
                <Button variant="primary" size="sm">
                  <LiveI18nText k="contactPage.supportBtn" />
                </Button>
              </Link>
              <Link href="/certificates/verify">
                <Button variant="outline" size="sm">
                  <Award className="h-4 w-4" />
                  <LiveI18nText k="nav.verifyCert" />
                </Button>
              </Link>
            </div>
          </Card>

          <Card className="p-6 space-y-4 border-bosla-line">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#C084FC]/30 bg-[#6B21A8]/20 text-[#C084FC]">
                <Building2 className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-lg font-extrabold text-bosla-ink">
                  <LiveI18nText k="contactPage.corpTitle" />
                </h2>
                <p className="text-xs text-bosla-muted">
                  <LiveI18nText k="contactPage.corpTag" />
                </p>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-bosla-muted">
              <LiveI18nText k="contactPage.corpDesc" />
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Link href="/partner-apply">
                <Button variant="primary" size="sm">
                  <LiveI18nText k="nav.partnerApply" />
                </Button>
              </Link>
              <Link href="/careers">
                <Button variant="outline" size="sm">
                  <Briefcase className="h-4 w-4" />
                  <LiveI18nText k="nav.careers" />
                </Button>
              </Link>
            </div>
          </Card>
        </div>

        {(contact?.whatsapp || contact?.email || contact?.phone || socialItems.length > 0) && (
          <Card className="p-6 space-y-4 border-bosla-line">
            <h2 className="text-base font-extrabold text-bosla-ink flex items-center gap-2">
              <PhoneCall className="h-4 w-4 text-bosla-tealText" />
              <LiveI18nText k="contactPage.officialHeading" />
            </h2>
            <div className="flex flex-wrap gap-3 text-xs">
              {contact?.whatsapp && (
                <a
                  href={`https://wa.me/${contact.whatsapp.replace(/[^\d]/g, '')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#77E2B5]/35 bg-[#77E2B5]/10 px-4 py-2.5 font-bold text-bosla-success"
                >
                  {isEn ? 'WhatsApp:' : 'واتساب:'} <bdi dir="ltr">{contact.whatsapp}</bdi>
                </a>
              )}
              {contact?.email && (
                <a
                  href={`mailto:${contact.email}`}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#8CA2FF]/35 bg-bosla-deep px-4 py-2.5 font-bold text-bosla-ink"
                >
                  <Mail className="h-3.5 w-3.5 text-bosla-tealText" />
                  <bdi dir="ltr">{contact.email}</bdi>
                </a>
              )}
              {socialItems.map((s) => (
                <a
                  key={s.label}
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#C084FC]/35 bg-[#6B21A8]/15 px-4 py-2.5 font-bold text-[#E9D5FF]"
                >
                  {s.label}
                </a>
              ))}
            </div>
          </Card>
        )}
      </section>
    </PublicPageLayout>
  );
}
