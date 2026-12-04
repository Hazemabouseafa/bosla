import type { Metadata } from 'next';
import { getBoslaPolicySpec, type BoslaPolicySlug } from '@bosla/shared';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';

export async function generateBoslaPolicyMetadata(slug: BoslaPolicySlug): Promise<Metadata> {
  const spec = getBoslaPolicySpec(slug);
  const [{ locale }, cmsPage] = await Promise.all([
    getRequestI18n(['common', 'public']),
    serverApiGet<any>(`/catalog/pages/${slug}`).catch(() => null),
  ]);

  return buildLocalizedPageMetadata({
    locale,
    pathname: spec.route,
    titleAr: cmsPage?.seoTitleAr || cmsPage?.titleAr || spec.titleAr,
    titleEn: cmsPage?.seoTitleEn || cmsPage?.titleEn || spec.titleEn,
    descriptionAr: cmsPage?.seoDescriptionAr || spec.seoDescriptionAr,
    descriptionEn: cmsPage?.seoDescriptionEn || spec.seoDescriptionEn,
  });
}

export async function loadBoslaPolicyPageData(slug: BoslaPolicySlug) {
  const { locale } = await getRequestI18n(['common', 'public']);
  const [cmsPage, liveLayout] = await Promise.all([
    serverApiGet<any>(`/catalog/pages/${slug}`).catch(() => null),
    serverApiGet<any>(`/catalog/live-layout?pageKey=${slug}&locale=${locale}`).catch(() => null),
  ]);
  return { cmsPage, liveLayout };
}
