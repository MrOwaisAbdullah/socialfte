import { and, eq, isNull } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { isUuid } from '@/lib/brand-id';
import { db } from '@/lib/db/client';
import { agentKeys, auditLog } from '@/lib/db/schema';

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const revoked = isUuid(id)
    ? await db
        .update(agentKeys)
        .set({ revokedAt: new Date() })
        .where(and(eq(agentKeys.id, id), isNull(agentKeys.revokedAt)))
        .returning({ id: agentKeys.id })
    : [];
  if (revoked.length === 0) return NextResponse.json({ error: 'Key not found' }, { status: 404 });
  await db.insert(auditLog).values({ actor: 'dashboard', action: 'agent_key_revoked', subjectId: id, payload: {} });
  return NextResponse.json({ ok: true });
}
