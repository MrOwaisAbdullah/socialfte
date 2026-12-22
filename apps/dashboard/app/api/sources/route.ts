import { and, desc, eq, ne } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { currentBrandId } from '@/lib/brand';
import { db } from '@/lib/db/client';
import { auditLog, sources } from '@/lib/db/schema';
import { parseSource } from '@/lib/source-fields';

export const dynamic = 'force-dynamic';

export async function GET() {
  const rows = await db.select().from(sources)
    .where(and(eq(sources.brandId, await currentBrandId()), ne(sources.status, 'removed')))
    .orderBy(desc(sources.createdAt)).limit(200);
  return NextResponse.json(rows);
}

export async function POST(request: NextRequest) {
  const parsed = parseSource(await request.json().catch(() => null));
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const brandId = await currentBrandId();
  const [created] = await db.insert(sources).values({ brandId, ...parsed.source }).returning({ id: sources.id });
  await db.insert(auditLog).values({ brandId, actor: 'dashboard', action: 'source_added', subjectId: created.id, payload: { url: parsed.source.url } });
  return NextResponse.json({ id: created.id }, { status: 201 });
}
