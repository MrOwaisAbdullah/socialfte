// Asks the worker to draft posts for this one brand now.
import { NextRequest, NextResponse } from 'next/server';
import { isUuid } from '@/lib/brand-id';

export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Brand not found' }, { status: 404 });
  const worker = process.env.WORKER_INTERNAL_URL;
  if (!worker) return NextResponse.json({ error: 'WORKER_INTERNAL_URL is not set on the dashboard.' }, { status: 503 });
  try {
    const sent = await fetch(`${worker}/brands/${id}/draft`, {
      method: 'POST', headers: { 'x-internal-secret': process.env.RENDER_INTERNAL_SECRET ?? '' },
    });
    if (sent.ok) return NextResponse.json({ ok: true }, { status: 202 });
    const reply = (await sent.json().catch(() => null)) as { detail?: unknown } | null;
    return NextResponse.json({ error: typeof reply?.detail === 'string' ? reply.detail : 'The worker refused.' }, { status: sent.status });
  } catch {
    return NextResponse.json({ error: 'Could not reach the worker. Is it running?' }, { status: 502 });
  }
}
