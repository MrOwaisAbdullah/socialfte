import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { BRAND_COOKIE } from '@/lib/brand';
import { isUuid } from '@/lib/brand-id';
import { db } from '@/lib/db/client';
import { brands } from '@/lib/db/schema';

export async function POST(request: NextRequest) {
  const { id } = (await request.json().catch(() => ({}))) as { id?: string };
  const [brand] = isUuid(id) ? await db.select({ id: brands.id }).from(brands).where(eq(brands.id, id)).limit(1) : [];
  if (!brand) return NextResponse.json({ error: 'Brand not found' }, { status: 404 });

  const response = NextResponse.json({ ok: true });
  response.cookies.set(BRAND_COOKIE, brand.id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
