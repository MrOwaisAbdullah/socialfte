// An agent proposes what to make. Nothing is made or posted from this alone.
import { sql } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { authorizeAgent } from '@/lib/agent-auth';
import { db } from '@/lib/db/client';
import { auditLog } from '@/lib/db/schema';

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const auth = await authorizeAgent(request, body?.brandId, 'briefs:write');
  if (auth instanceof NextResponse) return auth;

  const contentType = typeof body.contentType === 'string' ? body.contentType.trim() : '';
  const goal = typeof body.goal === 'string' ? body.goal.trim() : '';
  if (!contentType || contentType.length > 60 || !goal || goal.length > 2000) {
    return NextResponse.json({ error: 'contentType and goal are needed, and must be short.' }, { status: 400 });
  }
  const { rows } = await db.execute<{ id: string }>(sql`
    INSERT INTO briefs (brand_id, content_type, goal, origin)
    VALUES (${auth.brandId}, ${contentType}, ${goal}, 'agent')
    RETURNING id
  `);
  await db.insert(auditLog).values({
    brandId: auth.brandId,
    actor: `agent:${auth.agent}`,
    action: 'brief_proposed',
    subjectId: rows[0].id,
    payload: { contentType },
  });
  return NextResponse.json({ id: rows[0].id, status: 'proposed' }, { status: 201 });
}
