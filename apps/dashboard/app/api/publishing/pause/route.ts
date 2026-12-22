import { NextRequest, NextResponse } from 'next/server';
import { ne } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { auditLog, brands } from '@/lib/db/schema';

// Stops or restarts sending for every brand. The worker checks this right before each send.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (typeof body?.paused !== 'boolean') return NextResponse.json({ error: 'paused must be true or false' }, { status: 400 });
  await db.update(brands).set({ publishingPaused: body.paused, updatedAt: new Date() }).where(ne(brands.status, 'archived'));
  await db.insert(auditLog).values({ actor: 'dashboard', action: body.paused ? 'publishing_paused' : 'publishing_resumed', payload: {} });
  return NextResponse.json({ ok: true });
}
