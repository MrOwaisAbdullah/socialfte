// An agent drafts a photo post. It lands in review, where only a person can
// approve it.
import { and, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { authorizeAgent } from '@/lib/agent-auth';
import { isUuid } from '@/lib/brand-id';
import { db } from '@/lib/db/client';
import { assets, auditLog, posts } from '@/lib/db/schema';
import { getPublicUrl } from '@/lib/r2';

const PLATFORMS = ['facebook', 'instagram'];

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const auth = await authorizeAgent(request, body?.brandId, 'drafts:write');
  if (auth instanceof NextResponse) return auth;

  const caption = typeof body.caption === 'string' ? body.caption.trim() : '';
  if (!PLATFORMS.includes(body.platform) || !caption || caption.length > 2200 || !isUuid(body.assetId)) {
    return NextResponse.json({ error: 'platform (facebook or instagram), caption and assetId are needed.' }, { status: 400 });
  }
  const [photo] = await db
    .select()
    .from(assets)
    .where(and(eq(assets.id, body.assetId), eq(assets.brandId, auth.brandId)))
    .limit(1);
  if (!photo) return NextResponse.json({ error: 'No such photo for this brand.' }, { status: 404 });
  // Instagram accepts JPEG only.
  if (photo.kind !== 'photo' || photo.rejectReason || !/\.jpe?g$/i.test(photo.r2Key)) {
    return NextResponse.json({ error: 'A usable JPEG photo is needed.' }, { status: 409 });
  }

  const [created] = await db
    .insert(posts)
    .values({
      brandId: auth.brandId,
      platform: body.platform,
      format: 'image',
      state: 'review',
      assetId: photo.id,
      caption,
      renderUrl: photo.r2Key.startsWith('http') ? photo.r2Key : getPublicUrl(photo.r2Key),
    })
    .returning({ id: posts.id });
  await db.insert(auditLog).values({
    brandId: auth.brandId,
    actor: `agent:${auth.agent}`,
    action: 'draft_created',
    subjectId: created.id,
    payload: { platform: body.platform, assetId: photo.id },
  });
  return NextResponse.json({ id: created.id, state: 'review' }, { status: 201 });
}
