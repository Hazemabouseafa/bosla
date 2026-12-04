import type { MetadataRoute } from 'next';
import { serverApiGet } from '@/lib/api';
import { resolvePublicSiteUrl } from '@/lib/site-url';

export const dynamic = 'force-dynamic';

interface SlugItem {
  slug?: string;
  updatedAt?: string;
  publishedAt?: string;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = resolvePublicSiteUrl();
  const now = new Date();

  const staticRoutes: Array<{
    path: string;
    changeFrequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
    priority: number;
  }> = [
    { path: '/', changeFrequency: 'daily', priority: 1.0 },
    { path: '/courses', changeFrequency: 'daily', priority: 0.9 },
    { path: '/learning-paths', changeFrequency: 'weekly', priority: 0.85 },
    { path: '/diplomas', changeFrequency: 'weekly', priority: 0.85 },
    { path: '/pricing', changeFrequency: 'weekly', priority: 0.85 },
    { path: '/events', changeFrequency: 'weekly', priority: 0.8 },
    { path: '/instructors', changeFrequency: 'weekly', priority: 0.8 },
    { path: '/careers', changeFrequency: 'daily', priority: 0.85 },
    { path: '/about', changeFrequency: 'monthly', priority: 0.7 },
    { path: '/contact', changeFrequency: 'monthly', priority: 0.7 },
    { path: '/partner-apply', changeFrequency: 'monthly', priority: 0.7 },
    { path: '/certificates/verify', changeFrequency: 'monthly', priority: 0.6 },
    { path: '/privacy', changeFrequency: 'yearly', priority: 0.4 },
    { path: '/terms', changeFrequency: 'yearly', priority: 0.4 },
    { path: '/return-refund', changeFrequency: 'yearly', priority: 0.4 },
  ];

  const entries: MetadataRoute.Sitemap = staticRoutes.map((route) => ({
    url: `${baseUrl}${route.path}`,
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  const [courses, paths, diplomas, events, careers] = await Promise.all([
    serverApiGet<SlugItem[]>('/catalog/courses').catch(() => null),
    serverApiGet<SlugItem[]>('/catalog/learning-paths').catch(() => null),
    serverApiGet<SlugItem[]>('/catalog/diplomas').catch(() => null),
    serverApiGet<SlugItem[]>('/events').catch(() => null),
    serverApiGet<SlugItem[]>('/catalog/careers').catch(() => null),
  ]);

  const appendItems = (
    items: SlugItem[] | null | undefined,
    prefix: string,
    priority: number,
  ) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (!item?.slug) continue;
      const dt = item.updatedAt || item.publishedAt;
      entries.push({
        url: `${baseUrl}${prefix}/${encodeURIComponent(item.slug)}`,
        lastModified: dt ? new Date(dt) : now,
        changeFrequency: 'weekly',
        priority,
      });
    }
  };

  appendItems(courses, '/courses', 0.85);
  appendItems(paths, '/learning-paths', 0.8);
  appendItems(diplomas, '/diplomas', 0.8);
  appendItems(events, '/events', 0.75);
  appendItems(careers, '/careers', 0.8);

  return entries;
}
