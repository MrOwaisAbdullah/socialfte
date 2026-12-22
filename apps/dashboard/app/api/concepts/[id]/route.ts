import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { currentBrandId } from '@/lib/brand';
import { db } from '@/lib/db/client';
import { concepts } from '@/lib/db/schema';

// PATCH /api/concepts/[id] - Approve or reject a concept
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await request.json();
  const { state } = body; // 'approved' or 'rejected'

  if (!['approved', 'rejected'].includes(state)) {
    return NextResponse.json({ error: 'Invalid state' }, { status: 400 });
  }

  const changed = await db
    .update(concepts)
    .set({
      state,
      updatedAt: new Date(),
      ...(state === 'approved' && { approvedAt: new Date() }),
    })
    .where(and(eq(concepts.id, id), eq(concepts.brandId, await currentBrandId())))
    .returning({ id: concepts.id });
  if (changed.length === 0) {
    return NextResponse.json({ error: 'Concept not found' }, { status: 404 });
  }

  return NextResponse.json({ success: true });
}
