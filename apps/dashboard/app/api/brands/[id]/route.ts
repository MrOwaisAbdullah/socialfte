import { and, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { parseBrandUpdate } from '@/lib/brand-fields';
import { isUuid } from '@/lib/brand-id';
import { db } from '@/lib/db/client';
import { auditLog, brands, briefs } from '@/lib/db/schema';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = parseBrandUpdate(await request.json().catch(() => null));
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const [brand] = isUuid(id) ? await db.select().from(brands).where(eq(brands.id, id)).limit(1) : [];
  if (!brand) return NextResponse.json({ error: 'Brand not found' }, { status: 404 });

  const { guide, reelVoice, learn, ...values } = parsed.values;
  const voice = {
    ...(guide === undefined ? {} : { guide }),
    ...(reelVoice === undefined ? {} : { reel_voice: reelVoice }),
    ...(learn === undefined ? {} : { learn }),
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
  // Topics already planned follow the old schedule. They are planned again.
  if (values.posting) await db.update(briefs).set({ status: 'skipped' }).where(and(eq(briefs.brandId, id), eq(briefs.status, 'proposed')));
  await db.insert(auditLog).values({
    brandId: id,
    actor: 'dashboard',
    action: 'brand_updated',
    subjectId: id,
    payload: { fields: Object.keys(parsed.values), status: values.status },
  });
  return NextResponse.json({ ok: true });
}
