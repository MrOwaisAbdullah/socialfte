import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { parseBrandUpdate } from '@/lib/brand-fields';
import { isUuid } from '@/lib/brand-id';
import { db } from '@/lib/db/client';
import { auditLog, brands } from '@/lib/db/schema';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = parseBrandUpdate(await request.json().catch(() => null));
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const [brand] = isUuid(id) ? await db.select().from(brands).where(eq(brands.id, id)).limit(1) : [];
  if (!brand) return NextResponse.json({ error: 'Brand not found' }, { status: 404 });

  const { guide, reelVoice, learn, newEngine, ...values } = parsed.values;
  const voice = {
    ...(guide === undefined ? {} : { guide }),
    ...(reelVoice === undefined ? {} : { reel_voice: reelVoice }),
    ...(learn === undefined ? {} : { learn }),
    ...(newEngine === undefined ? {} : { engine: newEngine ? 'v2' : 'v1' }),
  };
  await db
    .update(brands)
    .set({
      ...values,
      // No guide at all reads as null, so the model is told not to invent facts.
      ...(Object.keys(voice).length === 0 ? {} : { voice: { ...brand.voice, ...voice } }),
      updatedAt: new Date(),
    })
    .where(eq(brands.id, id));
  await db.insert(auditLog).values({
    brandId: id,
    actor: 'dashboard',
    action: 'brand_updated',
    subjectId: id,
    payload: { fields: Object.keys(parsed.values), status: values.status },
  });
  return NextResponse.json({ ok: true });
}
