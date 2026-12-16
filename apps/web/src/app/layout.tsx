import { ConnectionStatus } from '@/components/layout/ConnectionStatus';
import { StudentDock } from '@/components/layout/StudentDock';
import { BoslaBrandProvider, BoslaPreloader } from '@/components/layout/BoslaBrand';
import type { Metadata } from 'next';
import { AppProviders } from '@/lib/auth-context';
import { serverApiGet } from '@/lib/api';
import {
  buildPublicThemeCssText,
  getActiveFontVarClasses,
} from '@/lib/bosla-fonts';
import { BoslaLiveThemeProvider } from '@/components/layout/BoslaLiveThemeProvider';
import { I18nProvider } from '@/i18n/I18nProvider';
import { getBoslaDir } from '@/i18n/types';
import { getRequestLocale, getServerDictionaries } from '@/i18n/server';
import { resolvePublicSiteUrl } from '@/lib/site-url';
import './bosla-fonts.css';
import './globals.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const isEn = locale === 'en';
  const baseUrl = resolvePublicSiteUrl();

  return {
    manifest: '/manifest.webmanifest',
    icons: { apple: '/icons/bosla/app-192.png' },
    title: {
      default: isEn
        ? 'BOSLA Academy | From Student to Field Director'
        : 'أكاديمية بوصلة | من الطالب إلى المدير — BOSLA Academy',
      template: isEn ? '%s | BOSLA Academy' : '%s | أكاديمية بوصلة',
    },
    description: isEn
      ? 'Specialized practical education and field training in veterinary medicine, poultry & livestock production, animal nutrition, and agribusiness management.'
      : 'بيئة تعليمية وتطبيقية متخصصة في الثروة الحيوانية والداجنة والطب البيطري وتغذية الحيوان والإدارة التجارية.',
    alternates: {
      canonical: isEn ? `${baseUrl}?lang=en` : baseUrl,
      languages: {
        ar: `${baseUrl}?lang=ar`,
        en: `${baseUrl}?lang=en`,
        'x-default': baseUrl,
      },
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getRequestLocale();
  const dir = getBoslaDir(locale);
  const initialEntries = getServerDictionaries(locale, ['common', 'public', 'auth']);
  const [liveLayout, brand] = await Promise.all([serverApiGet<any>(`/catalog/live-layout?locale=${locale}`), serverApiGet<{ logoUrl: string | null }>('/catalog/brand')]);
  const liveCfg = liveLayout?.layout ?? liveLayout?.config ?? null;
  const initialI18nOverrides =
    liveLayout?.i18nOverrides && typeof liveLayout.i18nOverrides === 'object'
      ? { [locale]: liveLayout.i18nOverrides as Record<string, string> }
      : undefined;
  const activeFontClasses = getActiveFontVarClasses(liveCfg?.typography);
  const themeCss = buildPublicThemeCssText(liveCfg?.typography, liveCfg?.theme);
  const customHeadingFont = liveCfg?.typography?.customHeadingFont;
  const customBodyFont = liveCfg?.typography?.customBodyFont;
  const customFontPreloads = Array.from(
    new Map(
      [customHeadingFont, customBodyFont]
        .filter((f: any): f is { url: string; format: string } => Boolean(f?.url))
        .map((f) => [f.url, f]),
    ).values(),
  );

  return (
    <html
      lang={locale}
      dir={dir}
      suppressHydrationWarning
      className={activeFontClasses}
    >
      <head>
        {customFontPreloads.map((font) => (
          <link
            key={font.url}
            rel="preload"
            as="font"
            href={font.url}
            type={
              font.format === 'woff2'
                ? 'font/woff2'
                : font.format === 'woff'
                  ? 'font/woff'
                  : font.format === 'opentype'
                    ? 'font/otf'
                    : 'font/ttf'
            }
            crossOrigin="anonymous"
          />
        ))}
        <style
          id="bosla-public-theme-tokens"
          dangerouslySetInnerHTML={{ __html: themeCss }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(sessionStorage.getItem('bosla-intro-seen'))document.documentElement.setAttribute('data-bosla-intro-seen','');}catch(e){}try{document.documentElement.dataset.boslaPublicMode=localStorage.getItem('bosla_public_mode')==='light'?'light':'dark';var t=localStorage.getItem('bosla_dashboard_theme');document.documentElement.dataset.boslaDashTheme=(t==='dark'?'dark':'light');var m=document.cookie.match(/(?:^|;\\s*)bosla_locale=(ar|en)(?:;|$)/);if(m){document.documentElement.lang=m[1];document.documentElement.dir=(m[1]==='en'?'ltr':'rtl');}}catch(e){}`,
          }}
        />
      </head>
      <body className="antialiased">
        <I18nProvider
          initialLocale={locale}
          initialScopes={['common', 'public', 'auth']}
          initialEntries={initialEntries}
          initialI18nOverrides={initialI18nOverrides}
        >
          <AppProviders>
            <BoslaLiveThemeProvider initialLiveLayout={liveLayout}>
              <BoslaBrandProvider logoUrl={brand?.logoUrl}>
                <BoslaPreloader />
                {children}
                <ConnectionStatus />
                <StudentDock />
              </BoslaBrandProvider>
            </BoslaLiveThemeProvider>
          </AppProviders>
        </I18nProvider>
      </body>
    </html>
  );
}
