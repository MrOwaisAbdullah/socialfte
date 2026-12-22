// The operator makes and lists agent keys. A key is shown once.
import { desc } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { AGENT_SCOPES, newKey } from '@/lib/agent-keys';
import { currentBrandId } from '@/lib/brand';
import { db } from '@/lib/db/client';
import { agentKeys, auditLog } from '@/lib/db/schema';

export const dynamic = 'force-dynamic';

export async function GET() {
  const brandId = await currentBrandId();
  const rows = await db.select().from(agentKeys).orderBy(desc(agentKeys.createdAt));
  return NextResponse.json(
    rows
      .filter((r) => !r.revokedAt && r.brandIds.includes(brandId))
      .map(({ id, name, scopes, lastUsedAt }) => ({ id, name, scopes, lastUsedAt }))
  );
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 60) return NextResponse.json({ error: 'Give the key a short name.' }, { status: 400 });

  const brandId = await currentBrandId();
  const { key, hash } = newKey();
  const [created] = await db
    .insert(agentKeys)
    .values({ name, keyHash: hash, brandIds: [brandId], scopes: [...AGENT_SCOPES] })
    .returning({ id: agentKeys.id });
  await db.insert(auditLog).values({
    brandId,
    actor: 'dashboard',
    action: 'agent_key_created',
    subjectId: created.id,
    payload: { name },
  });
  return NextResponse.json({ id: created.id, key }, { status: 201 });
}
