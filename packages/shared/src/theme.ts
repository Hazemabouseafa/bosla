export const BOSLA_NAVY_PALETTE_TOKENS = {
  primaryNavy: '#0C1444',
  deepNavy: '#080F3A',
  surfaceNavy: '#142660',
  surfaceElevatedNavy: '#1A3075',
  royalPurple: '#5E22DC',
  deepPurple: '#3002A5',
  softVioletText: '#C9B8FF',
  softWhite: '#EDEDFD',
  mutedIce: '#C5CCF0',
  white: '#FFFFFF',
  borderSubtle: 'rgba(237, 237, 253, 0.14)',
  borderActive: 'rgba(167, 139, 250, 0.5)',
  successInk: '#77E2B5',
  successSurface: '#0F5C4E',
  warningInk: '#F5B94A',
  dangerInk: '#FF9CAA',
} as const;

export const BOSLA_FONT_KEYS = [
  'IBM_PLEX_SANS_ARABIC',
  'TAJAWAL',
  'CAIRO',
  'NOTO_KUFI_ARABIC',
  'READEX_PRO',
] as const;

export type BoslaFontKey = (typeof BOSLA_FONT_KEYS)[number];

export interface BoslaFontOption {
  key: BoslaFontKey;
  familyName: string;
  labelAr: string;
  cssVar: string;
  fallbackStack: string;
  weights: readonly string[];
  isDefault: boolean;
  descriptionAr: string;
  sampleAr: string;
  sampleEn: string;
  license: string;
}

export const BOSLA_FONT_CATALOG: Readonly<Record<BoslaFontKey, BoslaFontOption>> = {
  IBM_PLEX_SANS_ARABIC: {
    key: 'IBM_PLEX_SANS_ARABIC',
    familyName: 'IBM Plex Sans Arabic',
    labelAr: 'IBM Plex Sans Arabic (الافتراضي)',
    cssVar: '--font-ibm-arabic',
    fallbackStack: "'IBM Plex Sans Arabic', system-ui, -apple-system, sans-serif",
    weights: ['400', '500', '600', '700'],
    isDefault: true,
    descriptionAr: 'خط حديث عالي الوضوح للنصوص العربية والإنجليزية والأرقام التخصصية.',
    sampleAr: 'أكاديمية بوصلة — معرفة ميدانية تتحوّل إلى خبرة قيادية',
    sampleEn: 'BOSLA Academy • Veterinary & Agribusiness Leadership',
    license: 'SIL Open Font License 1.1',
  },
  TAJAWAL: {
    key: 'TAJAWAL',
    familyName: 'Tajawal',
    labelAr: 'Tajawal (تجوال)',
    cssVar: '--font-tajawal',
    fallbackStack: "'Tajawal', system-ui, -apple-system, sans-serif",
    weights: ['400', '500', '700'],
    isDefault: false,
    descriptionAr: 'طابع هندسي سلس يمنح العناوين والنصوص إيقاعاً دافئاً وسريع القراءة.',
    sampleAr: 'منهج تطبيقي عملي لقيادات الثروة الحيوانية والداجنة',
    sampleEn: 'Practical Field Protocols & Nutrition Engineering',
    license: 'SIL Open Font License 1.1',
  },
  CAIRO: {
    key: 'CAIRO',
    familyName: 'Cairo',
    labelAr: 'Cairo (القاهرة)',
    cssVar: '--font-cairo',
    fallbackStack: "'Cairo', system-ui, -apple-system, sans-serif",
    weights: ['400', '500', '600', '700'],
    isDefault: false,
    descriptionAr: 'توازن بصري متين يجمع روح الخط الكوفي المعاصر مع وضوح الواجهات الرقمية.',
    sampleAr: 'الكورسات التطبيقية والمسارات المعتمدة في قطاع الإنتاج الحيواني',
    sampleEn: 'Accredited Applied Diplomas & Field Tracks',
    license: 'SIL Open Font License 1.1',
  },
  NOTO_KUFI_ARABIC: {
    key: 'NOTO_KUFI_ARABIC',
    familyName: 'Noto Kufi Arabic',
    labelAr: 'Noto Kufi Arabic (نوتو كوفي)',
    cssVar: '--font-noto-kufi',
    fallbackStack: "'Noto Kufi Arabic', system-ui, -apple-system, sans-serif",
    weights: ['400', '500', '600', '700'],
    isDefault: false,
    descriptionAr: 'حضور معماري رصين يناسب العناوين الرئيسية وشارات الاعتماد الأكاديمي.',
    sampleAr: 'نظام تأهيل مهني يربط التشخيص والإدارة في المزرعة والشركة',
    sampleEn: 'BOSLA Executive Credentials & Verification',
    license: 'SIL Open Font License 1.1',
  },
  READEX_PRO: {
    key: 'READEX_PRO',
    familyName: 'Readex Pro',
    labelAr: 'Readex Pro (ريديكس برو)',
    cssVar: '--font-readex-pro',
    fallbackStack: "'Readex Pro', system-ui, -apple-system, sans-serif",
    weights: ['400', '500', '600', '700'],
    isDefault: false,
    descriptionAr: 'تصميم عريض الحروف يرفع التباين ويمنح العناوين والبيانات قراءة حادة.',
    sampleAr: 'لوحات تطبيقية ومعايير تشغيل قياسية عبر كل مراحل الإنتاج',
    sampleEn: 'Modern Arabic & English Telemetry Typography',
    license: 'SIL Open Font License 1.1',
  },
};

export const BOSLA_FONT_OPTIONS: readonly BoslaFontOption[] = BOSLA_FONT_KEYS.map(
  (k) => BOSLA_FONT_CATALOG[k],
);

export const BOSLA_HEADING_SCALES = ['compact', 'standard', 'expressive'] as const;
export type BoslaHeadingScale = (typeof BOSLA_HEADING_SCALES)[number];

export interface BoslaTypographyConfig {
  headingFont: BoslaFontKey;
  bodyFont: BoslaFontKey;
  headingScale: BoslaHeadingScale;
}

export const DEFAULT_BOSLA_TYPOGRAPHY: BoslaTypographyConfig = {
  headingFont: 'IBM_PLEX_SANS_ARABIC',
  bodyFont: 'IBM_PLEX_SANS_ARABIC',
  headingScale: 'standard',
};

export const BOSLA_THEME_PRESET_IDS = [
  'bosla-navy-royal',
  'bosla-navy-midnight',
  'bosla-navy-indigo',
] as const;

export type BoslaThemePresetId = (typeof BOSLA_THEME_PRESET_IDS)[number];

export interface BoslaThemePreset {
  id: BoslaThemePresetId;
  labelAr: string;
  descriptionAr: string;
  primaryNavy: string;
  deepNavy: string;
  surfaceNavy: string;
  royalPurple: string;
  deepPurple: string;
  softWhite: string;
}

export const BOSLA_THEME_PRESETS: Readonly<Record<BoslaThemePresetId, BoslaThemePreset>> = {
  'bosla-navy-royal': {
    id: 'bosla-navy-royal',
    labelAr: 'كحلي بوصلة الرسمي + بنفسجي ملكي (الافتراضي)',
    descriptionAr: 'الهوية المعتمدة للأكاديمية بأعلى تباين ووضوح بصري.',
    primaryNavy: '#0C1444',
    deepNavy: '#080F3A',
    surfaceNavy: '#142660',
    royalPurple: '#5E22DC',
    deepPurple: '#3002A5',
    softWhite: '#EDEDFD',
  },
  'bosla-navy-midnight': {
    id: 'bosla-navy-midnight',
    labelAr: 'كحلي ليلي عميق + بنفسجي ملكي',
    descriptionAr: 'تباين أعمق للخلفيات لإبراز الكروت والعناصر النشطة.',
    primaryNavy: '#0A113B',
    deepNavy: '#060B2E',
    surfaceNavy: '#122156',
    royalPurple: '#5E22DC',
    deepPurple: '#3002A5',
    softWhite: '#EDEDFD',
  },
  'bosla-navy-indigo': {
    id: 'bosla-navy-indigo',
    labelAr: 'كحلي بحري + بنفسجي مشرق',
    descriptionAr: 'درجة سطح أكثر إشراقاً مع نفس الهوية الكحلية الرسمية.',
    primaryNavy: '#0C1444',
    deepNavy: '#080F3A',
    surfaceNavy: '#182E73',
    royalPurple: '#6A30E8',
    deepPurple: '#3002A5',
    softWhite: '#EDEDFD',
  },
};

export interface BoslaLiveThemeConfig {
  presetId: BoslaThemePresetId;
  primaryNavy: string;
  deepNavy: string;
  surfaceNavy: string;
  royalPurple: string;
  deepPurple: string;
  softWhite: string;
}

export function normalizeBoslaFontKey(
  value: unknown,
  fallback: BoslaFontKey = 'IBM_PLEX_SANS_ARABIC',
): BoslaFontKey {
  if (typeof value !== 'string') return fallback;
  const upper = value.trim().toUpperCase().replace(/[\s-]+/g, '_');
  if ((BOSLA_FONT_KEYS as readonly string[]).includes(upper)) {
    return upper as BoslaFontKey;
  }
  const byFamily = BOSLA_FONT_OPTIONS.find(
    (opt) => opt.familyName.toLowerCase() === value.trim().toLowerCase(),
  );
  return byFamily ? byFamily.key : fallback;
}

export function normalizeBoslaHeadingScale(
  value: unknown,
  fallback: BoslaHeadingScale = 'standard',
): BoslaHeadingScale {
  if (typeof value !== 'string') return fallback;
  const low = value.trim().toLowerCase();
  if ((BOSLA_HEADING_SCALES as readonly string[]).includes(low)) {
    return low as BoslaHeadingScale;
  }
  return fallback;
}

export function resolveBoslaTypographyConfig(raw: unknown): BoslaTypographyConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    headingFont: normalizeBoslaFontKey(src.headingFont, DEFAULT_BOSLA_TYPOGRAPHY.headingFont),
    bodyFont: normalizeBoslaFontKey(src.bodyFont, DEFAULT_BOSLA_TYPOGRAPHY.bodyFont),
    headingScale: normalizeBoslaHeadingScale(src.headingScale, DEFAULT_BOSLA_TYPOGRAPHY.headingScale),
  };
}

export function normalizeBoslaThemePresetId(value: unknown): BoslaThemePresetId {
  if (typeof value === 'string') {
    const low = value.trim().toLowerCase();
    if ((BOSLA_THEME_PRESET_IDS as readonly string[]).includes(low)) {
      return low as BoslaThemePresetId;
    }
  }
  return 'bosla-navy-royal';
}

export const BOSLA_ALLOWED_ACCENTS: Readonly<
  Record<string, { labelAr: string; royalPurple: string; deepPurple: string }>
> = {
  '#5E22DC': {
    labelAr: 'البنفسجي الملكي الرسمي (#5E22DC)',
    royalPurple: '#5E22DC',
    deepPurple: '#3002A5',
  },
  '#4A1FB0': {
    labelAr: 'البنفسجي التطبيقي العميق (#4A1FB0)',
    royalPurple: '#4A1FB0',
    deepPurple: '#2E1075',
  },
  '#6A30E8': {
    labelAr: 'البنفسجي التفاعلي المشرق (#6A30E8)',
    royalPurple: '#6A30E8',
    deepPurple: '#3A1198',
  },
  '#4F22C8': {
    labelAr: 'بنفسجي بوابة القيادة (#4F22C8)',
    royalPurple: '#4F22C8',
    deepPurple: '#2C0A87',
  },
};

export function resolveBoslaThemeConfig(raw: unknown): BoslaLiveThemeConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const presetId = normalizeBoslaThemePresetId(src.presetId);
  const preset = BOSLA_THEME_PRESETS[presetId];
  const rawAccent = typeof src.royalPurple === 'string' ? src.royalPurple.trim().toUpperCase() : '';
  const matchedAccent = BOSLA_ALLOWED_ACCENTS[rawAccent];
  return {
    presetId,
    primaryNavy: preset.primaryNavy,
    deepNavy: preset.deepNavy,
    surfaceNavy: preset.surfaceNavy,
    royalPurple: matchedAccent ? matchedAccent.royalPurple : preset.royalPurple,
    deepPurple: matchedAccent ? matchedAccent.deepPurple : preset.deepPurple,
    softWhite: BOSLA_NAVY_PALETTE_TOKENS.softWhite,
  };
}

export function getBoslaFontOption(key: unknown): BoslaFontOption {
  const norm = normalizeBoslaFontKey(key);
  return BOSLA_FONT_CATALOG[norm];
}
