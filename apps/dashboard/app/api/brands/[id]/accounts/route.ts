// A brand's connected accounts. Tokens go straight to the worker, which encrypts
// them. The dashboard never stores or reads one.
import { asc, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { isUuid } from '@/lib/brand-id';
import { db } from '@/lib/db/client';
import { socialAccounts } from '@/lib/db/schema';

export const dynamic = 'force-dynamic';

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Brand not found' }, { status: 404 });
  const accounts = await db
    .select()
    .from(socialAccounts)
    .where(eq(socialAccounts.brandId, id))
    .orderBy(asc(socialAccounts.platform));
  return NextResponse.json(accounts);
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Brand not found' }, { status: 404 });
  const worker = process.env.WORKER_INTERNAL_URL;
  if (!worker) return NextResponse.json({ error: 'WORKER_INTERNAL_URL is not set.' }, { status: 503 });

  const body = await request.json().catch(() => null);
  if (!body?.platform || !body?.access_token) {
    return NextResponse.json({ error: 'A platform and a token are needed.' }, { status: 400 });
  }
  try {
    const sent = await fetch(`${worker}/brands/${id}/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-secret': process.env.RENDER_INTERNAL_SECRET ?? '' },
      body: JSON.stringify({
        platform: body.platform,
        access_token: body.access_token,
        external_id: body.external_id || '',
        display_name: body.display_name || null,
        expires_at: body.expires_at || null,
      }),
    });
    if (sent.ok) return NextResponse.json({ ok: true });
    const reply = (await sent.json().catch(() => null)) as { detail?: unknown } | null;
    const detail = typeof reply?.detail === 'string' ? reply.detail : 'The worker refused the account.';
    return NextResponse.json({ error: detail }, { status: sent.status });
  } catch {
    return NextResponse.json({ error: 'Could not reach the worker.' }, { status: 502 });
  }
}
