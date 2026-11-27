import type { Metadata } from 'next';
import { AppProviders } from '@/lib/auth-context';
import { serverApiGet } from '@/lib/api';
import {
  buildPublicThemeCssText,
  getActiveFontVarClasses,
} from '@/lib/bosla-fonts';
import { BoslaLiveThemeProvider } from '@/components/layout/BoslaLiveThemeProvider';
import './globals.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: {
    default: 'أكاديمية بوصلة | من الطالب إلى المدير — BOSLA Academy',
    template: '%s | أكاديمية بوصلة',
  },
  description:
    'بيئة تعليمية وتطبيقية متخصصة في الثروة الحيوانية والداجنة والطب البيطري وتغذية الحيوان والإدارة التجارية.',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const liveLayout = await serverApiGet<any>('/catalog/live-layout');
  const liveCfg = liveLayout?.layout ?? liveLayout?.config ?? null;
  const activeFontClasses = getActiveFontVarClasses(liveCfg?.typography);
  const themeCss = buildPublicThemeCssText(liveCfg?.typography, liveCfg?.theme);

  return (
    <html
      lang="ar"
      dir="rtl"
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
            __html: `try{var t=localStorage.getItem('bosla_dashboard_theme');document.documentElement.dataset.boslaDashTheme=(t==='light'?'light':'dark');}catch(e){}`,
          }}
        />
      </head>
      <body className="font-sans antialiased">
        <AppProviders>
          <BoslaLiveThemeProvider initialLiveLayout={liveLayout}>
            {children}
          </BoslaLiveThemeProvider>
        </AppProviders>
      </body>
    </html>
  );
}
