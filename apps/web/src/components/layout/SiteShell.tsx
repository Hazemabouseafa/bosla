'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Compass,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useI18n, I18nScopeLoader } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { ScrollMotionSystem } from '@/components/motion/ScrollMotionSystem';
import { normalizeLiveEditorPageKey } from '@bosla/shared';
import { BoslaSiteEditTrigger } from '@/components/live-editor/BoslaSiteEditTrigger';
import {
  BoslaEditorialLink,
  normalizeFooterHref,
  resolveEditorialHref,
} from '@/components/live-editor/BoslaEditorialLink';
import { Button, NativeModal, inputClassName } from '@/components/ui/primitives';
import { BoslaUnifiedNavbar } from './BoslaUnifiedNavbar';

export function SiteHeader({ isRolePortal = false }: { isRolePortal?: boolean }) {
  const router = useRouter();
  const { user, requiresPasskeyEnrollment } = useAuth();
  const { t } = useI18n();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const isUnlocked = Boolean(user && !requiresPasskeyEnrollment);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchTerm.trim();
    setSearchOpen(false);
    router.push(q ? `/courses?q=${encodeURIComponent(q)}` : '/courses');
  };

  return (
    <>
      <ScrollMotionSystem />
      <BoslaUnifiedNavbar
        isRolePortal={isRolePortal}
        variant="page"
        onOpenSearch={isUnlocked ? () => setSearchOpen(true) : undefined}
      />

      {isUnlocked && (
        <NativeModal
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          title={t('nav.quickSearchLabel')}
        >
          <form onSubmit={handleSearchSubmit} className="space-y-4">
            <p className="text-sm text-bosla-muted">
              {t('nav.quickSearchModalPlaceholder')}
            </p>
            <div className="flex gap-2">
              <input
                type="search"
                className={inputClassName}
                placeholder={t('nav.quickSearchPlaceholder')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                autoFocus
              />
              <Button type="submit" variant="primary">
                {t('nav.search')}
              </Button>
            </div>
          </form>
        </NativeModal>
      )}
    </>
  );
}

export function SiteFooter({ isRolePortal = false }: { isRolePortal?: boolean }) {
  const { user, requiresPasskeyEnrollment } = useAuth();
  const { locale, t, pickValue } = useI18n();
  const { liveConfig, editorContentLocale, liveLayoutMeta } = useBoslaLiveTheme();
  const activeLocale = editorContentLocale ?? locale;
  const isUnlocked = Boolean(user && !requiresPasskeyEnrollment);
  const [showFooterCta, setShowFooterCta] = useState(true);
  const [fallbackLiveMeta, setFallbackLiveMeta] = useState<any | null>(null);

  useEffect(() => {
    if (liveLayoutMeta?.sectionVisibility) {
      setShowFooterCta(liveLayoutMeta.sectionVisibility.footerCta !== false);
    }
  }, [liveLayoutMeta]);

  useEffect(() => {
    let active = true;
    fetch(`/api/v1/catalog/section-visibility?locale=${locale}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((map) => {
        if (active && map) {
          setShowFooterCta(map.footerCta !== false);
        }
      })
      .catch(() => {});
    if (!liveConfig) {
      fetch(`/api/v1/catalog/live-layout?locale=${locale}`, { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((layoutRes) => {
          if (active && layoutRes?.layout) {
            setFallbackLiveMeta(layoutRes.layout);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [liveConfig, locale]);

  const liveMeta = liveConfig ?? fallbackLiveMeta;

  const configuredSocials = [
    {
      key: 'facebook',
      linkId: 'social.facebook',
      label: activeLocale === 'en' ? 'Facebook' : 'فيسبوك',
      href: resolveEditorialHref(
        liveMeta,
        'social.facebook',
        activeLocale,
        liveMeta?.social?.facebookUrl || '',
      ),
    },
    {
      key: 'youtube',
      linkId: 'social.youtube',
      label: activeLocale === 'en' ? 'YouTube' : 'يوتيوب',
      href: resolveEditorialHref(
        liveMeta,
        'social.youtube',
        activeLocale,
        liveMeta?.social?.youtubeUrl || '',
      ),
    },
    {
      key: 'linkedin',
      linkId: 'social.linkedin',
      label: activeLocale === 'en' ? 'LinkedIn' : 'لينكدإن',
      href: resolveEditorialHref(
        liveMeta,
        'social.linkedin',
        activeLocale,
        liveMeta?.social?.linkedinUrl || '',
      ),
    },
    {
      key: 'instagram',
      linkId: 'social.instagram',
      label: activeLocale === 'en' ? 'Instagram' : 'إنستجرام',
      href: resolveEditorialHref(
        liveMeta,
        'social.instagram',
        activeLocale,
        liveMeta?.social?.instagramUrl || '',
      ),
    },
    {
      key: 'x',
      linkId: 'social.x',
      label: 'X',
      href: resolveEditorialHref(
        liveMeta,
        'social.x',
        activeLocale,
        liveMeta?.social?.xUrl || '',
      ),
    },
  ].filter((item) => Boolean(item.href && /^https?:\/\//i.test(item.href)));

  const configuredWhatsapp = (liveMeta?.contact?.whatsapp || '').replace(/[^\d]/g, '');
  const footerWhatsappHref = resolveEditorialHref(
    liveMeta,
    'footer.whatsapp',
    activeLocale,
    configuredWhatsapp ? `https://wa.me/${configuredWhatsapp}` : '',
  );
  const fLink = (id: string, fallback: string) =>
    normalizeFooterHref(resolveEditorialHref(liveMeta, id, activeLocale, fallback), fallback, true);
  const footerTagline = pickValue(
    liveMeta?.footer?.taglineAr,
    liveMeta?.footer?.taglineEn,
    t('footer.intro'),
  ).text;
  const careersLinkText = pickValue(
    liveMeta?.footer?.careersLabelAr,
    liveMeta?.footer?.careersLabelEn,
    t('nav.careers'),
  ).text;
  const verifyLinkText = pickValue(
    liveMeta?.footer?.verifyLabelAr,
    liveMeta?.footer?.verifyLabelEn,
    t('nav.verifyCert'),
  ).text;
  const privacyLinkText = pickValue(
    liveMeta?.footer?.privacyLabelAr,
    liveMeta?.footer?.privacyLabelEn,
    t('nav.privacy'),
  ).text;
  const termsLinkText = pickValue(
    liveMeta?.footer?.termsLabelAr,
    liveMeta?.footer?.termsLabelEn,
    t('nav.terms'),
  ).text;
  const returnRefundLinkText = pickValue(
    liveMeta?.footer?.returnRefundLabelAr,
    liveMeta?.footer?.returnRefundLabelEn,
    t('nav.returnRefund'),
  ).text;

  return (
    <footer
      className={`relative mt-16 overflow-hidden border-t ${
        isRolePortal
          ? 'border-bosla-line bg-bosla-deep text-bosla-muted'
          : 'border-[#8CA2FF]/16 bg-[#070D2B] text-[#A9B1E0]'
      }`}
    >
      <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6">
        {showFooterCta && (
          <div className="mb-10 flex flex-col gap-5 rounded-2xl bosla-liquid-glass p-6 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-4">
              <span
                className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${
                  isRolePortal
                    ? 'border-bosla-line bg-bosla-surface text-bosla-tealText'
                    : 'border-[#C084FC]/30 bg-[#6B21A8]/18 text-[#C084FC]'
                }`}
              >
                <Compass className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <p
                  data-bosla-i18n-key="footer.bannerCtaTitle"
                  className={`text-base font-semibold sm:text-lg ${
                    isRolePortal ? 'text-bosla-ink' : 'text-[#EEF0FF]'
                  }`}
                >
                  {t('footer.bannerCtaTitle')}
                </p>
                <p
                  data-bosla-i18n-key={isUnlocked ? 'footer.bannerCtaUserDesc' : 'footer.bannerCtaGuestDesc'}
                  className={`mt-1 text-sm ${isRolePortal ? 'text-bosla-muted' : 'text-[#A9B1E0]'}`}
                >
                  {isUnlocked ? t('footer.bannerCtaUserDesc') : t('footer.bannerCtaGuestDesc')}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              {isUnlocked ? (
                <>
                  <Link href="/student">
                    <Button variant="primary" size="md">
                      {t('dashRoute.STUDENT')}
                    </Button>
                  </Link>
                  <Link href="/courses">
                    <Button variant="outline" size="md">
                      {t('courses.exploreAll')}
                    </Button>
                  </Link>
                </>
              ) : (
                <>
                  <BoslaEditorialLink
                    href={fLink('footer.register', '/register')}
                    linkId={!isRolePortal ? 'footer.register' : undefined}
                  >
                    <Button variant="primary" size="md">
                      {t('nav.startJourney')}
                    </Button>
                  </BoslaEditorialLink>
                  <BoslaEditorialLink
                    href={fLink('footer.login', '/login')}
                    linkId={!isRolePortal ? 'footer.login' : undefined}
                  >
                    <Button variant="outline" size="md">
                      {t('nav.login')}
                    </Button>
                  </BoslaEditorialLink>
                </>
              )}
            </div>
          </div>
        )}

        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2 space-y-4">
            <div className="flex items-center gap-3">
              <img
                src="/images/brand/bosla-logo.webp"
                alt={t('brand.logoAlt')}
                width={44}
                height={44}
                className="h-11 w-11 rounded-xl border border-bosla-line bg-bosla-surface p-1 object-contain"
              />
              <div className="mb-1">
                <p className={`text-base font-semibold ${isRolePortal ? 'text-bosla-ink' : 'text-[#EEF0FF]'}`}>
                  {t('brand.name')} — {t('brand.shortName')}
                </p>
                <p
                  data-bosla-i18n-key="brand.tagline"
                  className={`text-xs font-medium ${isRolePortal ? 'text-bosla-tealText' : 'text-[#8CA2FF]'}`}
                >
                  {t('brand.tagline')}
                </p>
              </div>
            </div>
            <p data-bosla-i18n-key="footer.intro" className="max-w-md text-sm leading-[1.7]">{footerTagline}</p>
            {(configuredSocials.length > 0 || footerWhatsappHref) && (
              <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs font-medium">
                {configuredSocials.map((s) => (
                  <BoslaEditorialLink
                    key={s.linkId}
                    href={s.href}
                    linkId={!isRolePortal ? s.linkId : undefined}
                    data-testid={`footer-social-${s.key}`}
                    className="inline-flex min-h-[38px] items-center rounded-lg border border-bosla-line bg-bosla-surface px-3.5 text-bosla-ink hover:border-bosla-borderActive transition-colors"
                  >
                    {s.label}
                  </BoslaEditorialLink>
                ))}
                {footerWhatsappHref && (
                  <BoslaEditorialLink
                    href={footerWhatsappHref}
                    linkId={!isRolePortal ? 'footer.whatsapp' : undefined}
                    className="inline-flex min-h-[38px] items-center rounded-lg border border-bosla-success/40 bg-bosla-surface px-3.5 text-bosla-success hover:border-bosla-success transition-colors"
                  >
                    WhatsApp
                  </BoslaEditorialLink>
                )}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <p className={`flex items-center gap-1.5 text-sm font-semibold ${isRolePortal ? 'text-bosla-ink' : 'text-[#EEF0FF]'}`}>
              <BookOpen className={`h-4 w-4 ${isRolePortal ? 'text-bosla-tealText' : 'text-[#8CA2FF]'}`} />
              {t('footer.programsHeading')}
            </p>
            <ul className="space-y-1.5 text-sm">
              <li><BoslaEditorialLink href={fLink('footer.allCourses', '/courses')} linkId={!isRolePortal ? 'footer.allCourses' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('nav.courses')}</BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.learningPaths', '/learning-paths')} linkId={!isRolePortal ? 'footer.learningPaths' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('nav.learningPaths')}</BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.diplomas', '/diplomas')} linkId={!isRolePortal ? 'footer.diplomas' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('nav.diplomas')}</BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.events', '/events')} linkId={!isRolePortal ? 'footer.events' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('nav.events')}</BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.pricing', '/pricing')} linkId={!isRolePortal ? 'footer.pricing' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('nav.pricing')}</BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.instructors', '/instructors')} linkId={!isRolePortal ? 'footer.instructors' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.instructors">{t('nav.instructors')}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.teaching', '/teaching')} linkId={!isRolePortal ? 'footer.teaching' : undefined} data-testid="footer-teaching-link" className="inline-block py-1 text-bosla-tealText font-medium hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.teachWithBosla">{t('nav.teachWithBosla')}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.applyInstructor', '/apply-instructor')} linkId={!isRolePortal ? 'footer.applyInstructor' : undefined} data-testid="footer-apply-instructor-link" className="inline-block py-1 text-bosla-tealText font-medium hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.applyInstructor">{t('nav.applyInstructor')}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.careers', '/careers')} linkId={!isRolePortal ? 'footer.careers' : undefined} data-testid="footer-careers-link" className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.careers" data-bosla-live-field="footer.careersLabel">{careersLinkText}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.verify', '/certificates/verify')} linkId={!isRolePortal ? 'footer.verify' : undefined} data-testid="footer-verify-link" className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.verifyCert" data-bosla-live-field="footer.verifyLabel">{verifyLinkText}</span></BoslaEditorialLink></li>
            </ul>
          </div>

          <div className="space-y-3">
            <p className={`flex items-center gap-1.5 text-sm font-semibold ${isRolePortal ? 'text-bosla-ink' : 'text-[#EEF0FF]'}`}>
              <Award className={`h-4 w-4 ${isRolePortal ? 'text-bosla-tealText' : 'text-[#8CA2FF]'}`} />
              <span data-bosla-i18n-key="footer.supportHeading">{t('footer.supportHeading')}</span>
            </p>
            <ul className="space-y-1.5 text-sm">
              <li><Link href="/student" prefetch={false} className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="dashRoute.STUDENT">{t('dashRoute.STUDENT')}</span></Link></li>
              <li><Link href="/org" prefetch={false} className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.orgsB2b">{t('nav.orgsB2b')}</span></Link></li>
              <li><BoslaEditorialLink href={fLink('footer.support', '/support')} linkId={!isRolePortal ? 'footer.support' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="dashRoute.SUPPORT">{t('dashRoute.SUPPORT')}</span></BoslaEditorialLink></li>
              <li><Link href="/recovery" className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('auth.recoveryTitle')}</Link></li>
              <li><BoslaEditorialLink href={fLink('footer.partnerApply', '/partner-apply')} linkId={!isRolePortal ? 'footer.partnerApply' : undefined} data-testid="footer-partner-apply-link" className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.partnerApply">{t('nav.partnerApply')}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.contact', '/contact')} linkId={!isRolePortal ? 'footer.contact' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.contact">{t('nav.contact')}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.about', '/about')} linkId={!isRolePortal ? 'footer.about' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.about">{t('nav.about')}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.privacy', '/privacy')} linkId={!isRolePortal ? 'footer.privacy' : undefined} data-testid="footer-privacy-link" className="inline-flex min-h-[36px] items-center py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.privacy" data-bosla-live-field="footer.privacyLabel">{privacyLinkText}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.terms', '/terms')} linkId={!isRolePortal ? 'footer.terms' : undefined} data-testid="footer-terms-link" className="inline-flex min-h-[36px] items-center py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.terms" data-bosla-live-field="footer.termsLabel">{termsLinkText}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.returnRefund', '/return-refund')} linkId={!isRolePortal ? 'footer.returnRefund' : undefined} data-testid="footer-return-refund-link" className="inline-flex min-h-[36px] items-center py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.returnRefund" data-bosla-live-field="footer.returnRefundLabel">{returnRefundLinkText}</span></BoslaEditorialLink></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-bosla-line pt-6 text-xs sm:text-sm sm:flex-row">
          <p className="flex items-center gap-2">
            <UserCheck className={`h-4 w-4 ${isRolePortal ? 'text-bosla-tealText' : 'text-[#8CA2FF]'}`} />
            <span>{t('brand.footerCopyright', { year: String(new Date().getFullYear()) })}</span>
          </p>
          <p className={isRolePortal ? 'text-bosla-tealText' : 'text-[#8CA2FF]/85'}>
            {t('brand.footerTagline')}
          </p>
        </div>
      </div>
    </footer>
  );
}

export function PublicPageLayout({
  children,
  isRolePortal = false,
}: {
  children: React.ReactNode;
  isRolePortal?: boolean;
}) {
  const pathname = usePathname();
  const { t, dir } = useI18n();
  const pageKey = normalizeLiveEditorPageKey(pathname);

  return (
    <div
      dir={dir}
      className={`flex min-h-screen flex-col ${
        isRolePortal
          ? 'bosla-dash-root bg-bosla-void text-bosla-ink'
          : 'bosla-public-scope bg-[#080F3A] text-[#EDEDFD]'
      }`}
    >
      {isRolePortal && <I18nScopeLoader scopes={['learning', 'dashboard']} />}
      <div data-bosla-section="header" data-bosla-section-label={t('nav.mainSite')}>
        <SiteHeader isRolePortal={isRolePortal} />
      </div>
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <div data-bosla-section="footer" data-bosla-section-label="Footer">
        <SiteFooter isRolePortal={isRolePortal} />
      </div>
      <BoslaSiteEditTrigger pageKey={pageKey} />
    </div>
  );
}

export function InstructorShell({ children }: { children: React.ReactNode }) {
  return (
    <PublicPageLayout isRolePortal>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</div>
    </PublicPageLayout>
  );
}
