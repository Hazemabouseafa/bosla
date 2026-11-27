import { revalidatePath } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';
import { getServerApiBase } from '@/lib/api';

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
    if (!user || user.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
    }

    revalidatePath('/', 'layout');
    return NextResponse.json({ revalidated: true, ts: Date.now() });
  } catch {
    return NextResponse.json({ revalidated: false }, { status: 500 });
  }
}
