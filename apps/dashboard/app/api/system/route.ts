// The System page's settings live in the worker, which applies them at once.
import { NextRequest, NextResponse } from 'next/server';

const WORKER_URL = process.env.WORKER_INTERNAL_URL || 'http://localhost:8000';

async function ask(init?: RequestInit) {
  try {
    const res = await fetch(`${WORKER_URL}/settings`, {
      ...init, signal: AbortSignal.timeout(30_000),
      headers: { 'content-type': 'application/json', 'x-internal-secret': process.env.RENDER_INTERNAL_SECRET || '' },
    });
    const data = await res.json();
    return NextResponse.json(res.ok ? data : { error: data.detail ?? 'The worker refused it.' }, { status: res.status });
  } catch {
    return NextResponse.json({ error: 'Could not reach the worker.' }, { status: 502 });
  }
}

export async function GET() {
  return ask();
}
export async function PUT(request: NextRequest) {
  return ask({ method: 'PUT', body: await request.text() });
}
