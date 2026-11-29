import {
  Cairo,
  IBM_Plex_Sans_Arabic,
  Noto_Kufi_Arabic,
  Plus_Jakarta_Sans,
  Readex_Pro,
  Tajawal,
} from 'next/font/google';
import {
  BOSLA_FONT_CATALOG,
  type BoslaFontKey,
  type BoslaLiveThemeConfig,
  type BoslaTypographyConfig,
  normalizeBoslaFontKey,
  resolveBoslaThemeConfig,
  resolveBoslaTypographyConfig,
} from '@bosla/shared';

export const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-plus-jakarta',
  display: 'swap',
  preload: true,
});

export const ibmArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ibm-arabic',
  display: 'swap',
  preload: true,
});

export const tajawal = Tajawal({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '700'],
  variable: '--font-tajawal',
  display: 'swap',
  preload: false,
});

export const cairo = Cairo({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-cairo',
  display: 'swap',
  preload: false,
});

export const notoKufi = Noto_Kufi_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-kufi',
  display: 'swap',
  preload: false,
});

export const readexPro = Readex_Pro({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-readex-pro',
  display: 'swap',
  preload: false,
});

export const BOSLA_FONT_VAR_CLASS_MAP: Readonly<Record<BoslaFontKey, string>> = {
  IBM_PLEX_SANS_ARABIC: ibmArabic.variable,
  TAJAWAL: tajawal.variable,
  CAIRO: cairo.variable,
  NOTO_KUFI_ARABIC: notoKufi.variable,
  READEX_PRO: readexPro.variable,
};

export const ALL_BOSLA_FONT_VAR_CLASSES = [
  ibmArabic.variable,
  plusJakarta.variable,
  tajawal.variable,
  cairo.variable,
  notoKufi.variable,
  readexPro.variable,
].join(' ');

export function getActiveFontVarClasses(typographyRaw?: unknown): string {
  const typo = resolveBoslaTypographyConfig(typographyRaw);
  const headingCls = BOSLA_FONT_VAR_CLASS_MAP[typo.headingFont];
  const bodyCls = BOSLA_FONT_VAR_CLASS_MAP[typo.bodyFont];
  return Array.from(new Set([ibmArabic.variable, plusJakarta.variable, headingCls, bodyCls])).join(' ');
}

export function getFontFamilyStackCss(fontKeyRaw: unknown): string {
  const key = normalizeBoslaFontKey(fontKeyRaw);
  const opt = BOSLA_FONT_CATALOG[key];
  return `var(${opt.cssVar}), ${opt.fallbackStack}`;
}

export function getHeadingScaleFactor(scale: BoslaTypographyConfig['headingScale']): string {
  if (scale === 'compact') return '0.93';
  if (scale === 'expressive') return '1.07';
  return '1';
}

export function buildPublicThemeCssText(
  typographyRaw?: unknown,
  themeRaw?: unknown,
): string {
  const typo: BoslaTypographyConfig = resolveBoslaTypographyConfig(typographyRaw);
  const theme: BoslaLiveThemeConfig = resolveBoslaThemeConfig(themeRaw);
  const headingStack = getFontFamilyStackCss(typo.headingFont);
  const bodyStack = getFontFamilyStackCss(typo.bodyFont);
  const scale = getHeadingScaleFactor(typo.headingScale);

  return `.bosla-public-scope {
  --bosla-pub-font-heading: ${headingStack};
  --bosla-pub-font-body: ${bodyStack};
  --bosla-pub-heading-scale: ${scale};
  --bosla-pub-navy-primary: ${theme.primaryNavy};
  --bosla-pub-navy-deep: ${theme.deepNavy};
  --bosla-pub-navy-surface: ${theme.surfaceNavy};
  --bosla-pub-purple-royal: ${theme.royalPurple};
  --bosla-pub-purple-deep: ${theme.deepPurple};
  --bosla-pub-text-soft-white: ${theme.softWhite};
}`;
}
