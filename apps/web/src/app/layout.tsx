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
import './globals.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const isEn = locale === 'en';
  const baseUrl = (
    process.env.NEXT_PUBLIC_WEB_URL ||
    process.env.WEB_PUBLIC_URL ||
    'https://boslaacademy.com'
  ).replace(/\/$/, '');

  return {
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
  const liveLayout = await serverApiGet<any>(`/catalog/live-layout?locale=${locale}`);
  const liveCfg = liveLayout?.layout ?? liveLayout?.config ?? null;
  const initialI18nOverrides =
    liveLayout?.i18nOverrides && typeof liveLayout.i18nOverrides === 'object'
      ? { [locale]: liveLayout.i18nOverrides as Record<string, string> }
      : undefined;
  const activeFontClasses = getActiveFontVarClasses(liveCfg?.typography);
  const themeCss = buildPublicThemeCssText(liveCfg?.typography, liveCfg?.theme);

  return (
    <html
      lang={locale}
      dir={dir}
      suppressHydrationWarning
      className={activeFontClasses}
    >
      <head>
        <style
          id="bosla-public-theme-tokens"
          dangerouslySetInnerHTML={{ __html: themeCss }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('bosla_dashboard_theme');document.documentElement.dataset.boslaDashTheme=(t==='dark'?'dark':'light');var m=document.cookie.match(/(?:^|;\\s*)bosla_locale=(ar|en)(?:;|$)/);if(m){document.documentElement.lang=m[1];document.documentElement.dir=(m[1]==='en'?'ltr':'rtl');}}catch(e){}`,
          }}
        />
      </head>
      <body className="font-sans antialiased">
        <I18nProvider
          initialLocale={locale}
          initialScopes={['common', 'public', 'auth']}
          initialEntries={initialEntries}
          initialI18nOverrides={initialI18nOverrides}
        >
          <AppProviders>
            <BoslaLiveThemeProvider initialLiveLayout={liveLayout}>
              {children}
            </BoslaLiveThemeProvider>
          </AppProviders>
        </I18nProvider>
      </body>
    </html>
  );
}
