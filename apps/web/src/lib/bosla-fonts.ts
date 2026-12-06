import {
  BOSLA_FONT_CATALOG,
  type BoslaFontKey,
  type BoslaLiveThemeConfig,
  type BoslaTypographyConfig,
  type BoslaUploadedFontSpec,
  normalizeBoslaFontKey,
  resolveBoslaThemeConfig,
  resolveBoslaTypographyConfig,
} from '@bosla/shared';

interface BoslaLocalFontHandle {
  readonly variable: string;
  readonly className: string;
}

// Self-hosted @font-face declarations and :root --font-* CSS variables live in
// `app/bosla-fonts.css` so builds never fail when Google Fonts CDN changes asset URLs.
export const plusJakarta: BoslaLocalFontHandle = {
  variable: 'bosla-font-plus-jakarta',
  className: 'bosla-font-plus-jakarta',
};

export const ibmArabic: BoslaLocalFontHandle = {
  variable: 'bosla-font-ibm-arabic',
  className: 'bosla-font-ibm-arabic',
};

export const tajawal: BoslaLocalFontHandle = {
  variable: 'bosla-font-tajawal',
  className: 'bosla-font-tajawal',
};

export const cairo: BoslaLocalFontHandle = {
  variable: 'bosla-font-cairo',
  className: 'bosla-font-cairo',
};

export const notoKufi: BoslaLocalFontHandle = {
  variable: 'bosla-font-noto-kufi',
  className: 'bosla-font-noto-kufi',
};

export const readexPro: BoslaLocalFontHandle = {
  variable: 'bosla-font-readex-pro',
  className: 'bosla-font-readex-pro',
};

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
  return Array.from(
    new Set([
      ibmArabic.variable,
      plusJakarta.variable,
      tajawal.variable,
      cairo.variable,
      notoKufi.variable,
      readexPro.variable,
      headingCls,
      bodyCls,
    ]),
  ).join(' ');
}

export function getFontFamilyStackCss(
  fontKeyRaw: unknown,
  customFont?: BoslaUploadedFontSpec | null,
): string {
  const key = normalizeBoslaFontKey(fontKeyRaw);
  const opt = BOSLA_FONT_CATALOG[key];
  const baseStack = `var(${opt.cssVar}), ${opt.fallbackStack}`;
  if (customFont?.familyName) {
    return `'${customFont.familyName}', ${baseStack}`;
  }
  return baseStack;
}

export function buildCustomFontFaceCss(typographyRaw?: unknown): string {
  const typo = resolveBoslaTypographyConfig(typographyRaw);
  const unique = new Map<string, BoslaUploadedFontSpec>();
  for (const f of [typo.customHeadingFont, typo.customBodyFont]) {
    if (f && !unique.has(f.familyName)) {
      unique.set(f.familyName, f);
    }
  }
  if (unique.size === 0) return '';
  return Array.from(unique.values())
    .map(
      (f) => `@font-face {
  font-family: '${f.familyName}';
  src: url('${f.url}') format('${f.format}');
  font-weight: 100 900;
  font-style: normal;
  font-display: swap;
  font-size-adjust: from-font;
}`,
    )
    .join('\n');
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
  const headingStack = getFontFamilyStackCss(typo.headingFont, typo.customHeadingFont);
  const bodyStack = getFontFamilyStackCss(typo.bodyFont, typo.customBodyFont);
  const scale = getHeadingScaleFactor(typo.headingScale);
  const customFontFaces = buildCustomFontFaceCss(typo);

  return `${customFontFaces ? `${customFontFaces}\n` : ''}:root, .bosla-public-scope, .bosla-home-scope {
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
