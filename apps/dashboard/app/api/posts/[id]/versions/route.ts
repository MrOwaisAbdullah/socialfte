import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { assets, draftVersions, posts } from '@/lib/db/schema';
import { currentBrandId } from '@/lib/brand';
import { isUuid } from '@/lib/brand-id';
import { getPublicUrl } from '@/lib/r2';
import { latestVersion, postHash, restoreVersion, saveEdit, type Content } from '@/lib/versions';
import type { Edits } from '@/lib/review';

export const runtime = 'nodejs';

const EDITABLE = ['review', 'approved', 'failed', 'rejected', 'skipped', 'draft'];
const TEXT_FIELDS = ['caption', 'headline', 'support', 'cta', 'surface', 'layout'] as const;

async function find(id: string) {
  if (!isUuid(id)) return null;
  const brandId = await currentBrandId();
  return (await db.select().from(posts).where(and(eq(posts.id, id), eq(posts.brandId, brandId))))[0] ?? null;
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const post = await find((await params).id);
  if (!post) return NextResponse.json({ error: 'post not found' }, { status: 404 });
  const rows = await db.select().from(draftVersions).where(eq(draftVersions.postId, post.id)).orderBy(desc(draftVersions.version));
  return NextResponse.json(rows.map((v) => ({
    version: v.version, by: v.createdBy, layout: v.layoutFamily, createdAt: v.createdAt,
    pages: (v.content as Content).pages ?? [],
  })));
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const post = await find((await params).id);
  if (!post) return NextResponse.json({ error: 'post not found' }, { status: 404 });
  if (!EDITABLE.includes(post.state)) {
    return NextResponse.json({ error: 'This post has already been sent.' }, { status: 409 });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'invalid JSON body' }, { status: 400 });
  if (body.contentHash !== postHash(post, await latestVersion(post.id))) {
    return NextResponse.json({ error: 'This post changed. Refresh and try again.' }, { status: 409 });
  }

  if (Number.isInteger(body.restore)) {
    const restored = await restoreVersion(post, body.restore);
    return NextResponse.json(restored, { status: 'error' in restored ? 404 : 200 });
  }

  const edits: Edits = {};
  for (const key of TEXT_FIELDS) {
    if (typeof body[key] === 'string') edits[key] = body[key].trim().slice(0, key === 'caption' ? 2200 : 200);
  }
  if (typeof body.assetId === 'string') {
    const [photo] = isUuid(body.assetId)
      ? await db.select().from(assets).where(and(eq(assets.id, body.assetId), eq(assets.brandId, post.brandId)))
      : [];
    if (!photo || photo.rejectReason || (photo.hasPeople && !photo.consent)) {
      return NextResponse.json({ error: 'That photo cannot be used.' }, { status: 400 });
    }
    edits.imageUrl = photo.r2Key.startsWith('http') ? photo.r2Key : getPublicUrl(photo.r2Key);
    edits.protect = photo.protect ?? undefined;
  }
  if (Object.keys(edits).length === 0) return NextResponse.json({ error: 'Nothing to change.' }, { status: 400 });

  const result = await saveEdit(post, edits, request.url);
  return NextResponse.json(result, { status: 'error' in result ? 422 : 200 });
}
