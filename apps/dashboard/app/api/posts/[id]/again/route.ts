import { NextRequest, NextResponse } from 'next/server';
import { isUuid } from '@/lib/brand-id';

export const runtime = 'nodejs';

// POST /api/posts/:id/again : asks the worker for a fresh draft of the same topic.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Review lists several brands, so the request names the post's own. The worker checks it.
  const brandId = (await request.json().catch(() => null))?.brandId;
  if (!isUuid(id) || !isUuid(brandId)) return NextResponse.json({ error: 'post not found' }, { status: 404 });
  const worker = process.env.WORKER_INTERNAL_URL;
  if (!worker) return NextResponse.json({ error: 'WORKER_INTERNAL_URL is not set.' }, { status: 503 });
  try {
    const sent = await fetch(`${worker}/posts/${id}/again`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-secret': process.env.RENDER_INTERNAL_SECRET ?? '' },
      body: JSON.stringify({ brand_id: brandId }),
    });
    if (sent.ok) return NextResponse.json({ ok: true }, { status: 202 });
    const reply = (await sent.json().catch(() => null)) as { detail?: unknown } | null;
    const error = typeof reply?.detail === 'string' ? reply.detail : 'The worker refused.';
    return NextResponse.json({ error }, { status: sent.status });
  } catch {
    return NextResponse.json({ error: 'Could not reach the worker.' }, { status: 502 });
  }
}
