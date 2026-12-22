import { desc, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { currentBrandId } from '@/lib/brand';
import { db } from '@/lib/db/client';
import { auditLog, facts } from '@/lib/db/schema';
import { parseFact } from '@/lib/fact-fields';

export const dynamic = 'force-dynamic';

export async function GET() {
  const rows = await db
    .select()
    .from(facts)
    .where(eq(facts.brandId, await currentBrandId()))
    .orderBy(desc(facts.createdAt))
    .limit(500);
  return NextResponse.json(rows);
}

// The person adding it is stating it is true, so it starts confirmed.
export async function POST(request: NextRequest) {
  const parsed = parseFact(await request.json().catch(() => null));
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const brandId = await currentBrandId();
  const [created] = await db
    .insert(facts)
    .values({ brandId, ...parsed.fact, confirmedBy: 'dashboard', confirmedAt: new Date() })
    .returning({ id: facts.id });
  await db.insert(auditLog).values({
    brandId,
    actor: 'dashboard',
    action: 'fact_added',
    subjectId: created.id,
    payload: { kind: parsed.fact.kind },
  });
  return NextResponse.json({ id: created.id }, { status: 201 });
}
