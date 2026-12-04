import type { MetadataRoute } from 'next';
import { resolvePublicSiteUrl } from '@/lib/site-url';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = resolvePublicSiteUrl();

  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/courses',
          '/learning-paths',
          '/diplomas',
          '/pricing',
          '/events',
          '/instructors',
          '/careers',
          '/about',
          '/contact',
          '/partner-apply',
          '/certificates/verify',
          '/privacy',
          '/terms',
          '/return-refund',
        ],
        disallow: [
          '/admin',
          '/student',
          '/instructor',
          '/seller',
          '/org',
          '/support',
          '/cart',
          '/checkout',
          '/learn',
          '/security',
          '/login',
          '/register',
          '/recovery',
          '/api',
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
