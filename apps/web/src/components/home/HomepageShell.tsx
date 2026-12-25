'use client';

import { BoslaBrandLogo } from '@/components/layout/BoslaBrand';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { getDefaultDashboardForUser } from '@/lib/labels';
import { useI18n } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { BoslaUnifiedNavbar } from '@/components/layout/BoslaUnifiedNavbar';
import { BoslaSiteEditTrigger } from '@/components/live-editor/BoslaSiteEditTrigger';
import {
  BoslaEditorialLink,
  resolveEditorialHref,
} from '@/components/live-editor/BoslaEditorialLink';
import { useHomeLenis } from './BoslaLenisProvider';

export function HomepageShell({
  motionPaused,
  onToggleMotion,
  liveConfig,
  contactFallback,
  careersCount: _careersCount = 0,
  showTrainers = false, showPartners = false,
  onEditorActiveChange,
  onSelectSectionInEditor,
  externalSelectedSection,
  children,
}: {
  motionPaused: boolean;
  onToggleMotion: () => void;
  liveConfig?: any;
  contactFallback?: { whatsapp?: string | null; email?: string | null };
  careersCount?: number;
  showTrainers?: boolean;
  showPartners?: boolean;
  onEditorActiveChange?: (active: boolean) => void;
  onSelectSectionInEditor?: (sectionKey: string) => void;
  externalSelectedSection?: string | null;
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const { locale: uiLocale, t } = useI18n();
  const { editorContentLocale } = useBoslaLiveTheme();
  const activeLocale = editorContentLocale ?? uiLocale;
  const isEn = activeLocale === 'en';
  const hCfg = liveConfig?.header ?? {};
  const fCfg = liveConfig?.footer ?? {};
  const HOME_ANCHORS = [
    {
      linkId: 'header.navCourses',
      href: resolveEditorialHref(liveConfig, 'header.navCourses', activeLocale, '#courses-showcase'),
      field: 'header.navCoursesLabel',
      label:
        (isEn
          ? hCfg.navCoursesLabelEn || hCfg.navCoursesLabelAr
          : hCfg.navCoursesLabelAr) || t('nav.courses'),
    },
    {
      linkId: 'header.navPricing',
      href: resolveEditorialHref(liveConfig, 'header.navPricing', activeLocale, '#pricing'),
      field: 'header.navPricingLabel',
      label:
        (isEn
          ? hCfg.navPricingLabelEn || hCfg.navPricingLabelAr
          : hCfg.navPricingLabelAr) || t('nav.pricing'),
    },
    {
      linkId: 'header.navTrainers',
      href: resolveEditorialHref(liveConfig, 'header.navTrainers', activeLocale, '#trainers'),
      field: 'header.navTrainersLabel',
      label:
        (isEn
          ? hCfg.navTrainersLabelEn || hCfg.navTrainersLabelAr
          : hCfg.navTrainersLabelAr) || t('trainers.badge'),
    },
    {
      linkId: 'header.navPartners',
      href: resolveEditorialHref(liveConfig, 'header.navPartners', activeLocale, '#partners'),
      field: 'header.navPartnersLabel',
      label:
        (isEn
          ? hCfg.navPartnersLabelEn || hCfg.navPartnersLabelAr
          : hCfg.navPartnersLabelAr) || (isEn ? 'Partners' : 'شركاؤنا'),
    },
    {
      linkId: 'header.navContact',
      href: resolveEditorialHref(liveConfig, 'header.navContact', activeLocale, '#contact'),
      field: 'header.navContactLabel',
      label:
        (isEn
          ? hCfg.navContactLabelEn || hCfg.navContactLabelAr
          : hCfg.navContactLabelAr) || t('nav.contact'),
    },
  ];
  const FOOTER_ANCHORS = [
    {
      linkId: 'footer.coursesAnchor',
      href: resolveEditorialHref(liveConfig, 'footer.coursesAnchor', activeLocale, '#courses-showcase'),
      label: HOME_ANCHORS[0].label,
    },
    {
      linkId: 'footer.pricingAnchor',
      href: resolveEditorialHref(liveConfig, 'footer.pricingAnchor', activeLocale, '#pricing'),
      label: HOME_ANCHORS[1].label,
    },
    {
      linkId: 'footer.trainersAnchor',
      href: resolveEditorialHref(liveConfig, 'footer.trainersAnchor', activeLocale, '#trainers'),
      label: HOME_ANCHORS[2].label,
    },
    {
      linkId: 'footer.partnersAnchor',
      href: resolveEditorialHref(liveConfig, 'footer.partnersAnchor', activeLocale, '#partners'),
      label: HOME_ANCHORS[3].label,
    },
    {
      linkId: 'footer.contactAnchor',
      href: resolveEditorialHref(liveConfig, 'footer.contactAnchor', activeLocale, '#contact'),
      label: HOME_ANCHORS[4].label,
    },
  ];
  const lenisControl = useHomeLenis();
  const [scrolled, setScrolled] = useState(false);

  const primaryDash = getDefaultDashboardForUser(user, activeLocale);

  const handleAnchorNav = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string,
  ) => {
    if (!href.startsWith('#')) return;
    const target = document.getElementById(href.slice(1));
    if (!target) return;
    e.preventDefault();
    if (lenisControl) {
      lenisControl.scrollToElement(target, { clearance: 86, duration: 0.55 });
      return;
    }
    const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - 86);
    const dist = Math.abs(top - window.scrollY);
    const reduced =
      motionPaused || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    window.scrollTo({
      top,
      behavior: reduced || dist > window.innerHeight * 1.1 ? ('instant' as ScrollBehavior) : 'smooth',
    });
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        setScrolled(window.scrollY > 28);
        ticking = false;
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const brandNameText = isEn
    ? hCfg.brandNameEn || hCfg.brandNameAr || t('brand.name')
    : hCfg.brandNameAr || t('brand.name');
  const headerLoginLabel = isEn
    ? hCfg.loginLabelEn || hCfg.loginLabelAr || t('nav.login')
    : hCfg.loginLabelAr || t('nav.login');

  const whatsappRaw = liveConfig?.contact?.whatsapp || contactFallback?.whatsapp || '';
  const whatsappClean = whatsappRaw.replace(/[^0-9]/g, '');
  const supportEmail = (liveConfig?.contact?.email || contactFallback?.email || '').trim();
  const footerWhatsappHref = resolveEditorialHref(
    liveConfig,
    'footer.whatsapp',
    activeLocale,
    resolveEditorialHref(liveConfig, 'contact.whatsapp', activeLocale, whatsappClean ? `https://wa.me/${whatsappClean}` : ''),
  );
  const footerEmailHref = resolveEditorialHref(
    liveConfig,
    'footer.email',
    activeLocale,
    resolveEditorialHref(liveConfig, 'contact.email', activeLocale, supportEmail ? `mailto:${supportEmail}` : ''),
  );
  const configuredSocials = [
    {
      key: 'facebook',
      linkId: 'social.facebook',
      label: isEn ? 'Facebook' : 'فيسبوك',
      href: resolveEditorialHref(
        liveConfig,
        'social.facebook',
        activeLocale,
        liveConfig?.social?.facebookUrl || '',
      ),
    },
    {
      key: 'youtube',
      linkId: 'social.youtube',
      label: isEn ? 'YouTube' : 'يوتيوب',
      href: resolveEditorialHref(
        liveConfig,
        'social.youtube',
        activeLocale,
        liveConfig?.social?.youtubeUrl || '',
      ),
    },
    {
      key: 'linkedin',
      linkId: 'social.linkedin',
      label: isEn ? 'LinkedIn' : 'لينكدإن',
      href: resolveEditorialHref(
        liveConfig,
        'social.linkedin',
        activeLocale,
        liveConfig?.social?.linkedinUrl || '',
      ),
    },
    {
      key: 'instagram',
      linkId: 'social.instagram',
      label: isEn ? 'Instagram' : 'إنستجرام',
      href: resolveEditorialHref(
        liveConfig,
        'social.instagram',
        activeLocale,
        liveConfig?.social?.instagramUrl || '',
      ),
    },
    {
      key: 'x',
      linkId: 'social.x',
      label: 'X',
      href: resolveEditorialHref(
        liveConfig,
        'social.x',
        activeLocale,
        liveConfig?.social?.xUrl || '',
      ),
    },
  ].filter((item) => Boolean(item.href && /^https?:\/\//i.test(item.href)));

  return (
    <div
      dir={isEn ? 'ltr' : 'rtl'}
      style={{ backgroundColor: 'var(--bosla-navy-deep)' }}
      className="bosla-public-scope bosla-home-scope flex min-h-screen flex-col text-[var(--bosla-color-ink)]"
    >
      <BoslaUnifiedNavbar
        variant="homepage"
        scrolled={scrolled}
        motionPaused={motionPaused}
        onToggleMotion={onToggleMotion}
        onMobileOpenChange={(open) => lenisControl?.setScrollLocked(open)}
        onAnchorNavigate={(e, h) => handleAnchorNav(e, h)}
      />

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {children}
      </main>

      {/* BOSLA Deep Navy Architectural Footer */}
      <footer
        id="contact"
        data-bosla-section="footer"
        data-bosla-section-label={isEn ? 'Site Footer' : 'تذييل الموقع (Footer)'}
        style={{
          backgroundColor: 'var(--bosla-navy-deep)',
          backgroundImage: 'var(--bosla-band-footer)',
        }}
        className="border-t border-[var(--bosla-home-border)] text-[var(--bosla-color-ink)]"
      >
        <div className="mx-auto max-w-[1320px] px-5 py-14 sm:px-9">
          <div className="grid gap-10 border-b border-[var(--bosla-home-divider)] pb-12 md:grid-cols-12">
            <div className="md:col-span-5 space-y-4">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-11 shrink-0 items-center">
                  <BoslaBrandLogo alt={t('brand.logoAlt')} className="h-11 w-auto max-w-28 object-contain" />
                </span>
                <div>
                  <p className="text-base font-extrabold text-[var(--bosla-color-ink)] bosla-display-font">
                    {brandNameText}
                  </p>
                  <p className="text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
                    <bdi>BOSLA Academy</bdi> — {t('brand.footerTagline')}
                  </p>
                </div>
              </div>
              <p
                data-bosla-live-field="footer.tagline"
                className="max-w-md text-sm leading-[1.8] font-medium text-[var(--bosla-color-ink-muted)]"
              >
                {(isEn
                  ? fCfg.taglineEn || fCfg.taglineAr
                  : fCfg.taglineAr) || t('footer.intro')}
              </p>
              {configuredSocials.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-extrabold">
                  {configuredSocials.map((s) => (
                    <BoslaEditorialLink
                      key={s.linkId}
                      href={s.href}
                      linkId={s.linkId}
                      data-testid={`footer-social-${s.key}`}
                      className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] px-3.5 text-[var(--bosla-color-ink)] hover:border-[var(--bosla-home-border-strong)] hover:text-[var(--bosla-color-purple-ink)] transition-colors"
                    >
                      {s.label}
                    </BoslaEditorialLink>
                  ))}
                </div>
              )}
            </div>

            <div className="md:col-span-3 space-y-3">
              <p
                data-bosla-live-field="footer.exploreLabel"
                className="text-xs font-extrabold text-[var(--bosla-color-purple-ink)]"
              >
                {(isEn ? fCfg.exploreLabelEn || fCfg.exploreLabelAr : fCfg.exploreLabelAr) ||
                  t('footer.programsHeading')}
              </p>
              <ul className="space-y-1.5 text-sm">
                {FOOTER_ANCHORS.filter(item =>
                  (item.linkId !== 'footer.trainersAnchor' || showTrainers) &&
                  (item.linkId !== 'footer.partnersAnchor' || showPartners)
                ).map((item) => (
                  <li key={item.linkId}>
                    <BoslaEditorialLink
                      href={item.href}
                      linkId={item.linkId}
                      onAnchorClick={(e, h) => handleAnchorNav(e, h)}
                      className="inline-block py-1 font-bold text-[var(--bosla-color-ink)] transition-colors hover:text-[var(--bosla-color-purple-ink)]"
                    >
                      {item.label}
                    </BoslaEditorialLink>
                  </li>
                ))}
                <li>
                  <BoslaEditorialLink
                    href={resolveEditorialHref(
                      liveConfig,
                      'footer.partnerApply',
                      activeLocale,
                      resolveEditorialHref(liveConfig, 'contact.partnerCard', activeLocale, '/partner-apply'),
                    )}
                    linkId="footer.partnerApply"
                    liveField="partners.ctaLabel"
                    data-testid="footer-partner-apply-link"
                    className="inline-block py-1 font-bold text-[var(--bosla-color-ink)] hover:text-[var(--bosla-color-purple-ink)]"
                  >
                    {(isEn
                      ? liveConfig?.partners?.ctaLabelEn || liveConfig?.partners?.ctaLabelAr
                      : liveConfig?.partners?.ctaLabelAr) || t('nav.partnerApply')}
                  </BoslaEditorialLink>
                </li>
                <li>
                  <BoslaEditorialLink
                    href={resolveEditorialHref(liveConfig, 'footer.allCourses', activeLocale, resolveEditorialHref(liveConfig, 'contact.portalCourses', activeLocale, '/courses'))}
                    i18nKey="home.footer.allAccredited"
                    linkId="footer.allCourses"
                    className="inline-block py-1 font-extrabold text-[var(--bosla-color-purple-ink)] hover:underline"
                  >
                    {t('home.footer.allAccredited')}
                  </BoslaEditorialLink>
                </li>
                <li>
                  <BoslaEditorialLink
                    href={resolveEditorialHref(liveConfig, 'footer.teaching', activeLocale, '/teaching')}
                    i18nKey="nav.teachWithBosla"
                    linkId="footer.teaching"
                    data-testid="footer-teaching-link"
                    className="inline-block py-1 font-bold text-[var(--bosla-color-ink)] hover:text-[var(--bosla-color-purple-ink)]"
                  >
                    {t('nav.teachWithBosla')}
                  </BoslaEditorialLink>
                </li>
                <li>
                  <BoslaEditorialLink
                    href={resolveEditorialHref(
                      liveConfig,
                      'footer.careers',
                      activeLocale,
                      resolveEditorialHref(liveConfig, 'contact.careersCard', activeLocale, fCfg.careersHref || '/careers'),
                    )}
                    liveField="footer.careersLabel"
                    linkId="footer.careers"
                    data-testid="footer-careers-link"
                    className="inline-block py-1 font-bold text-[var(--bosla-color-ink-muted)] hover:text-[var(--bosla-color-ink)]"
                  >
                    {(isEn
                      ? fCfg.careersLabelEn || fCfg.careersLabelAr
                      : fCfg.careersLabelAr) || t('nav.careers')}
                  </BoslaEditorialLink>
                </li>
              </ul>
            </div>

            <div className="md:col-span-4 space-y-3">
              <p
                data-bosla-live-field="footer.portalLabel"
                className="text-xs font-extrabold text-[var(--bosla-color-purple-ink)]"
              >
                {(isEn ? fCfg.portalLabelEn || fCfg.portalLabelAr : fCfg.portalLabelAr) ||
                  t('home.footer.portalsHeading')}
              </p>
              <ul className="space-y-1.5 text-sm">
                {!user ? (
                  <>
                    <li>
                      <BoslaEditorialLink
                        href={resolveEditorialHref(liveConfig, 'footer.login', activeLocale, resolveEditorialHref(liveConfig, 'contact.portalLogin', activeLocale, '/login'))}
                        linkId="footer.login"
                        className="inline-block py-1 font-bold text-[var(--bosla-color-ink)] hover:text-[var(--bosla-color-purple-ink)]"
                      >
                        {headerLoginLabel}
                      </BoslaEditorialLink>
                    </li>
                    <li>
                      <BoslaEditorialLink
                        href={resolveEditorialHref(liveConfig, 'footer.register', activeLocale, resolveEditorialHref(liveConfig, 'contact.portalPrimaryCta', activeLocale, '/register'))}
                        linkId="footer.register"
                        className="inline-block py-1 font-extrabold text-[var(--bosla-color-purple-ink)] hover:underline"
                      >
                        {t('nav.register')}
                      </BoslaEditorialLink>
                    </li>
                  </>
                ) : (
                  <li>
                    <Link
                      href={primaryDash.href}
                      className="inline-block py-1 font-extrabold text-[var(--bosla-color-ink)] hover:text-[var(--bosla-color-purple-ink)]"
                    >
                      {t('home.nav.learningPortal')}
                    </Link>
                  </li>
                )}
                <li>
                  <BoslaEditorialLink
                    href={resolveEditorialHref(
                      liveConfig,
                      'footer.verify',
                      activeLocale,
                      resolveEditorialHref(liveConfig, 'contact.verifyCard', activeLocale, fCfg.verifyHref || '/certificates/verify'),
                    )}
                    liveField="footer.verifyLabel"
                    linkId="footer.verify"
                    data-testid="footer-verify-link"
                    className="inline-block py-1 font-bold text-[var(--bosla-color-ink-muted)] hover:text-[var(--bosla-color-ink)]"
                  >
                    {(isEn
                      ? fCfg.verifyLabelEn || fCfg.verifyLabelAr
                      : fCfg.verifyLabelAr) || t('nav.verifyCert')}
                  </BoslaEditorialLink>
                </li>
                <li>
                  <BoslaEditorialLink
                    href={resolveEditorialHref(liveConfig, 'contact.supportCard', activeLocale, '/support')}
                    linkId="contact.supportCard"
                    className="inline-block py-1 font-bold text-[var(--bosla-color-ink-muted)] hover:text-[var(--bosla-color-ink)]"
                  >
                    {t('home.contact.supportTitle')}
                  </BoslaEditorialLink>
                </li>
                {(whatsappClean || footerWhatsappHref) && footerWhatsappHref && (
                  <li>
                    <BoslaEditorialLink
                      href={footerWhatsappHref}
                      linkId="footer.whatsapp"
                      className="inline-flex items-center gap-1.5 py-1 font-extrabold text-[var(--bosla-color-success-bg)] hover:underline"
                    >
                      <span data-bosla-i18n-key="home.footer.whatsappLabel">{t('home.footer.whatsappLabel')}</span>
                      {whatsappClean && (
                        <span dir="ltr" className="tabular-nums">
                          +{whatsappClean}
                        </span>
                      )}
                    </BoslaEditorialLink>
                  </li>
                )}
                {(supportEmail || footerEmailHref) && footerEmailHref && (
                  <li>
                    <BoslaEditorialLink
                      href={footerEmailHref}
                      linkId="footer.email"
                      className="inline-block py-1 font-bold text-[var(--bosla-color-ink)] hover:text-[var(--bosla-color-purple-ink)]"
                      dir="ltr"
                    >
                      {supportEmail || footerEmailHref.replace(/^mailto:/i, '')}
                    </BoslaEditorialLink>
                  </li>
                )}
                <li className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 text-xs font-bold text-[var(--bosla-color-ink-muted)]">
                  <BoslaEditorialLink
                    href={resolveEditorialHref(liveConfig, 'footer.privacy', activeLocale, '/privacy')}
                    liveField="footer.privacyLabel"
                    linkId="footer.privacy"
                    data-testid="footer-privacy-link"
                    className="inline-flex min-h-[36px] items-center hover:text-[var(--bosla-color-ink)] underline-offset-4 hover:underline"
                  >
                    {(isEn ? fCfg.privacyLabelEn || fCfg.privacyLabelAr : fCfg.privacyLabelAr) ||
                      t('nav.privacy')}
                  </BoslaEditorialLink>
                  <BoslaEditorialLink
                    href={resolveEditorialHref(liveConfig, 'footer.terms', activeLocale, '/terms')}
                    liveField="footer.termsLabel"
                    linkId="footer.terms"
                    data-testid="footer-terms-link"
                    className="inline-flex min-h-[36px] items-center hover:text-[var(--bosla-color-ink)] underline-offset-4 hover:underline"
                  >
                    {(isEn ? fCfg.termsLabelEn || fCfg.termsLabelAr : fCfg.termsLabelAr) ||
                      t('nav.terms')}
                  </BoslaEditorialLink>
                  <BoslaEditorialLink
                    href={resolveEditorialHref(
                      liveConfig,
                      'footer.returnRefund',
                      activeLocale,
                      '/return-refund',
                    )}
                    liveField="footer.returnRefundLabel"
                    linkId="footer.returnRefund"
                    data-testid="footer-return-refund-link"
                    className="inline-flex min-h-[36px] items-center hover:text-[var(--bosla-color-ink)] underline-offset-4 hover:underline"
                  >
                    {(isEn
                      ? fCfg.returnRefundLabelEn || fCfg.returnRefundLabelAr
                      : fCfg.returnRefundLabelAr) || t('nav.returnRefund')}
                  </BoslaEditorialLink>
                </li>
              </ul>
            </div>
          </div>

          <div className="flex flex-col items-start justify-between gap-3 pt-6 text-xs font-bold text-[var(--bosla-color-ink-muted)] sm:flex-row sm:items-center">
            <p data-bosla-live-field="footer.copyright">
              {(isEn
                ? fCfg.copyrightEn || fCfg.copyrightTextAr || fCfg.copyrightAr
                : fCfg.copyrightTextAr || fCfg.copyrightAr) ||
                t('brand.footerCopyright', { year: new Date().getFullYear() })}
            </p>
            <p data-bosla-live-field="footer.bottomNote">
              {(isEn ? fCfg.bottomNoteEn || fCfg.bottomNoteAr : fCfg.bottomNoteAr) ||
                (isEn
                  ? liveConfig?.contact?.addressEn || liveConfig?.contact?.addressAr
                  : liveConfig?.contact?.addressAr) ||
                (isEn ? 'Cairo, Egypt' : 'القاهرة، جمهورية مصر العربية')}
            </p>
          </div>
        </div>
      </footer>

      <BoslaSiteEditTrigger
        pageKey="home"
        onEditingActiveChange={onEditorActiveChange}
        externalSelectedSection={externalSelectedSection}
        onSelectSectionExternal={onSelectSectionInEditor}
      />
    </div>
  );
}
