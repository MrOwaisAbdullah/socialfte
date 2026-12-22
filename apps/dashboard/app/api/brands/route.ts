// GET lists the brands. POST adds one.
import { asc } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { currentBrandId } from '@/lib/brand';
import { parseBrandUpdate, slugFor } from '@/lib/brand-fields';
import { db } from '@/lib/db/client';
import { auditLog, brands } from '@/lib/db/schema';

export const dynamic = 'force-dynamic';

export async function GET() {
  const all = await db.select().from(brands).orderBy(asc(brands.createdAt));
  return NextResponse.json({ current: await currentBrandId(), brands: all });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  // Everything the guided setup asked, checked as the settings form checks it.
  const parsed = parseBrandUpdate({ ...body, name: body?.name ?? '' });
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { guide, reelVoice, learn, newEngine, status: _status, ...values } = parsed.values;
  const name = values.name as string;
  const voice = { ...(guide ? { guide } : {}), ...(reelVoice ? { reel_voice: reelVoice as string } : {}), ...(newEngine ? { engine: 'v2' } : {}) };

  const taken = (await db.select({ slug: brands.slug }).from(brands)).map((b) => b.slug);
  const [created] = await db
    .insert(brands)
    .values({ ...values, name, slug: slugFor(name, taken), status: 'active', setupComplete: true, voice: Object.keys(voice).length ? voice : null })
    .returning({ id: brands.id });
  await db.insert(auditLog).values({
    brandId: created.id,
    actor: 'dashboard',
    action: 'brand_created',
    subjectId: created.id,
    payload: { name },
  });
  return NextResponse.json({ id: created.id }, { status: 201 });
}
