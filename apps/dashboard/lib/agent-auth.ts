import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { AgentScope, allows, hashKey } from '@/lib/agent-keys';
import { isUuid } from '@/lib/brand-id';
import { db } from '@/lib/db/client';
import { agentKeys } from '@/lib/db/schema';

/** The agent's name, or the response that refuses it. */
export async function authorizeAgent(
  request: NextRequest,
  brandId: unknown,
  scope: AgentScope
): Promise<{ agent: string; brandId: string } | NextResponse> {
  const key = request.headers.get('authorization')?.match(/^Bearer (sfk_[\w-]+)$/)?.[1];
  const [row] = key ? await db.select().from(agentKeys).where(eq(agentKeys.keyHash, hashKey(key))).limit(1) : [];
  if (!row || row.revokedAt) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!isUuid(brandId) || !allows(row, brandId, scope)) {
    return NextResponse.json({ error: 'This key may not do that for this brand.' }, { status: 403 });
  }
  await db.update(agentKeys).set({ lastUsedAt: new Date() }).where(eq(agentKeys.id, row.id));
  return { agent: row.name, brandId };
}
