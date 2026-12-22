// What was posted for a brand and how it did. Read only.
import { sql } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { authorizeAgent } from '@/lib/agent-auth';
import { db } from '@/lib/db/client';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await authorizeAgent(request, request.nextUrl.searchParams.get('brandId'), 'results:read');
  if (auth instanceof NextResponse) return auth;

  const { rows } = await db.execute(sql`
    SELECT p.id, p.platform, p.format, p.state, p.caption, p.published_at,
           m."window", m.reach, m.likes, m.saves, m.comments, m.shares
    FROM posts p
    LEFT JOIN metrics m ON m.post_id = p.id AND m.brand_id = p.brand_id
    WHERE p.brand_id = ${auth.brandId}
    ORDER BY p.created_at DESC
    LIMIT 200
  `);
  return NextResponse.json(rows);
}
