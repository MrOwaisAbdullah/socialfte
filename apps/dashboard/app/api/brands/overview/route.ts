import { NextResponse } from 'next/server';
import { currentBrandId } from '@/lib/brand';
import { brandOverviews } from '@/lib/overview';

export const dynamic = 'force-dynamic';

export async function GET() {
  const [current, brands] = await Promise.all([currentBrandId(), brandOverviews()]);
  return NextResponse.json({ current, brands });
}
