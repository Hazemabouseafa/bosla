import {
  sanitizeLiveEditorMultilineString,
  type BoslaLocale,
} from '@bosla/shared';

export interface CmsPageResponseShape {
  titleAr?: string | null;
  titleEn?: string | null;
  seoTitleAr?: string | null;
  seoTitleEn?: string | null;
  seoDescriptionAr?: string | null;
  seoDescriptionEn?: string | null;
  bodyAr?: string | null;
  bodyEn?: string | null;
  sections?: unknown;
}

export function extractCmsPageParagraphs(
  cmsPage: CmsPageResponseShape | null | undefined,
  fallbackParagraphs: readonly string[],
  locale: BoslaLocale = 'ar',
): string[] {
  const candidates: string[] = [];

  if (locale === 'en' && typeof cmsPage?.bodyEn === 'string' && cmsPage.bodyEn.trim()) {
    candidates.push(cmsPage.bodyEn);
  } else if (typeof cmsPage?.bodyAr === 'string' && cmsPage.bodyAr.trim() && locale === 'ar') {
    candidates.push(cmsPage.bodyAr);
  }

  const sections = cmsPage?.sections as any;
  if (sections && typeof sections === 'object' && !Array.isArray(sections)) {
    const primary = locale === 'en' ? sections.bodyEn || sections.contentEn : sections.bodyAr || sections.contentAr;
    if (typeof primary === 'string' && primary.trim()) {
      candidates.push(primary);
    }
  } else if (Array.isArray(sections)) {
    for (const block of sections) {
      if (typeof block === 'string' && block.trim()) {
        if (locale === 'ar') candidates.push(block);
      } else if (block && typeof block === 'object') {
        const text =
          locale === 'en'
            ? (typeof block.bodyEn === 'string' && block.bodyEn) ||
              (typeof block.contentEn === 'string' && block.contentEn) ||
              ''
            : (typeof block.bodyAr === 'string' && block.bodyAr) ||
              (typeof block.contentAr === 'string' && block.contentAr) ||
              '';
        if (text.trim()) candidates.push(text);
      }
    }
  }

  const sanitizedParagraphs = candidates
    .flatMap((chunk) => chunk.replace(/\r\n/g, '\n').split(/\n{2,}/))
    .map((p) => sanitizeLiveEditorMultilineString(p).trim())
    .filter(Boolean);

  return sanitizedParagraphs.length > 0 ? sanitizedParagraphs : [...fallbackParagraphs];
}
