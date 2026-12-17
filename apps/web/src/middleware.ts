import { NextResponse, type NextRequest } from 'next/server';
import { BOSLA_LOCALE_COOKIE, normalizeBoslaLocale } from '@bosla/shared';

const PROTECTED_PREFIXES = ['/admin', '/student', '/instructor', '/seller', '/org'] as const;

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const queryLang = req.nextUrl.searchParams.get('lang');
  const hasExplicitQueryLang = queryLang === 'ar' || queryLang === 'en';
  const locale = hasExplicitQueryLang
    ? queryLang
    : normalizeBoslaLocale(req.cookies.get(BOSLA_LOCALE_COOKIE)?.value);

  const requiresAuth = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (requiresAuth) {
    const sessionCookie = req.cookies.get('bosla_session')?.value;
    if (!sessionCookie) {
      // The public company entry is separate from the authenticated management portal.
      if (pathname === '/org' && !req.nextUrl.searchParams.has('liveEdit')) {
        const entry = req.nextUrl.clone();
        entry.pathname = '/business-training';
        return NextResponse.redirect(entry);
      }
      const loginUrl = new URL('/login', req.url);
      loginUrl.searchParams.set('next', `${pathname}${search}`);
      const redirectRes = NextResponse.redirect(loginUrl);
      if (hasExplicitQueryLang) {
        redirectRes.cookies.set(BOSLA_LOCALE_COOKIE, locale, {
          path: '/',
          maxAge: 60 * 60 * 24 * 365,
          sameSite: 'lax',
        });
      }
      return redirectRes;
    }
  }

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-bosla-locale', locale);

  const res = NextResponse.next({
    request: { headers: requestHeaders },
  });

  if (hasExplicitQueryLang) {
    res.cookies.set(BOSLA_LOCALE_COOKIE, locale, {
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
      sameSite: 'lax',
    });
  }

  return res;
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/((?!api|_next/static|_next/image|favicon.ico|images|video|assistant|.*\\..*).*)',
  ],
};
