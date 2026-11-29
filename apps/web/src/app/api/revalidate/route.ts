import { revalidatePath, revalidateTag } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';
import { getServerApiBase } from '@/lib/api';

const SAFE_PATH_RE = /^\/([a-zA-Z0-9/_-]{0,120})$/;
const SAFE_TAG_RE = /^[a-zA-Z0-9:_-]{1,64}$/;

export async function POST(req: NextRequest) {
  try {
    const cookieHeader = req.headers.get('cookie') || '';
    if (!cookieHeader) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }
    const meRes = await fetch(`${getServerApiBase()}/api/v1/auth/me`, {
      headers: { cookie: cookieHeader },
      cache: 'no-store',
    });
    if (!meRes.ok) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }
    const meJson = await meRes.json();
    const user = meJson?.user ?? meJson?.data?.user ?? null;
    const roleSet = new Set<string>([
      ...(user?.role ? [String(user.role)] : []),
      ...(Array.isArray(user?.roles) ? user.roles.map(String) : []),
    ]);
    const permSet = new Set<string>(
      Array.isArray(user?.permissions) ? user.permissions.map(String) : [],
    );

    const canRevalidate =
      roleSet.has('ADMIN') ||
      roleSet.has('SUPER_ADMIN') ||
      roleSet.has('ACADEMY_MANAGER') ||
      permSet.has('settings.manage') ||
      permSet.has('courses.publish');

    if (!user || !canRevalidate) {
      return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
    }

    let body: { paths?: unknown; tags?: unknown } = {};
    try {
      body = (await req.json()) ?? {};
    } catch {
      body = {};
    }

    const revalidatedPaths: string[] = [];
    const revalidatedTags: string[] = [];

    if (Array.isArray(body.paths) && body.paths.length > 0) {
      for (const candidate of body.paths.slice(0, 20)) {
        if (typeof candidate === 'string' && SAFE_PATH_RE.test(candidate)) {
          revalidatePath(candidate);
          revalidatedPaths.push(candidate);
        }
      }
    }
    if (Array.isArray(body.tags) && body.tags.length > 0) {
      for (const candidate of body.tags.slice(0, 20)) {
        if (typeof candidate === 'string' && SAFE_TAG_RE.test(candidate)) {
          revalidateTag(candidate);
          revalidatedTags.push(candidate);
        }
      }
    }

    if (revalidatedPaths.length === 0 && revalidatedTags.length === 0) {
      revalidatePath('/', 'layout');
      revalidatedPaths.push('/');
    }

    return NextResponse.json({
      revalidated: true,
      paths: revalidatedPaths,
      tags: revalidatedTags,
      ts: Date.now(),
    });
  } catch {
    return NextResponse.json({ revalidated: false }, { status: 500 });
  }
}
