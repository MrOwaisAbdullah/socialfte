// A source is marked removed, not deleted, so it stays clear what an old post relied on.
import { and, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { currentBrandId } from '@/lib/brand';
import { isUuid } from '@/lib/brand-id';
import { db } from '@/lib/db/client';
import { auditLog, sources } from '@/lib/db/schema';

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const brandId = await currentBrandId();
  const removed = isUuid(id)
    ? await db.update(sources).set({ status: 'removed' })
        .where(and(eq(sources.id, id), eq(sources.brandId, brandId))).returning({ id: sources.id })
    : [];
  if (removed.length === 0) return NextResponse.json({ error: 'Source not found' }, { status: 404 });
  await db.insert(auditLog).values({ brandId, actor: 'dashboard', action: 'source_removed', subjectId: id, payload: {} });
  return NextResponse.json({ ok: true });
}
