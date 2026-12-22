// A fact is ended, not deleted, so it stays clear what an old post relied on.
import { and, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { currentBrandId } from '@/lib/brand';
import { isUuid } from '@/lib/brand-id';
import { db } from '@/lib/db/client';
import { auditLog, facts } from '@/lib/db/schema';

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const brandId = await currentBrandId();
  const ended = isUuid(id)
    ? await db
        .update(facts)
        .set({ validUntil: new Date() })
        .where(and(eq(facts.id, id), eq(facts.brandId, brandId)))
        .returning({ id: facts.id })
    : [];
  if (ended.length === 0) return NextResponse.json({ error: 'Fact not found' }, { status: 404 });
  await db.insert(auditLog).values({ brandId, actor: 'dashboard', action: 'fact_ended', subjectId: id, payload: {} });
  return NextResponse.json({ ok: true });
}
