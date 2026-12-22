import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { isUuid } from '@/lib/brand-id';
import { db } from '@/lib/db/client';
import { auditLog, brands } from '@/lib/db/schema';
import { getPublicUrl, uploadBuffer } from '@/lib/r2';
import { checkUpload } from '@/lib/upload';

export const runtime = 'nodejs';
const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [brand] = isUuid(id) ? await db.select({ id: brands.id }).from(brands).where(eq(brands.id, id)).limit(1) : [];
  if (!brand) return NextResponse.json({ error: 'Brand not found' }, { status: 404 });
  const file = (await request.formData().catch(() => null))?.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'Choose a picture file.' }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'The logo must be under 5 MB.' }, { status: 413 });
  const buffer = Buffer.from(await file.arrayBuffer());
  const checked = checkUpload(buffer);
  if ('error' in checked || checked.kind !== 'photo') return NextResponse.json({ error: 'Use a PNG, JPG or WebP picture.' }, { status: 400 });

  const key = `brands/${id}/logo/${randomUUID()}.${checked.ext}`;
  await uploadBuffer(key, buffer, checked.mime);
  const logoUrl = getPublicUrl(key);
  await db.update(brands).set({ logoUrl, updatedAt: new Date() }).where(eq(brands.id, id));
  await db.insert(auditLog).values({ brandId: id, actor: 'dashboard', action: 'brand_logo_changed', subjectId: id, payload: {} });
  return NextResponse.json({ logoUrl });
}
