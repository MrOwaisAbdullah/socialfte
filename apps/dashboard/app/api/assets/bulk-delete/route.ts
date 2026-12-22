import { NextRequest, NextResponse } from "next/server";
import { and, count, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { assets, posts } from "@/lib/db/schema";
import { deleteObject } from "@/lib/r2";
import { currentBrandId } from "@/lib/brand";

export async function POST(request: NextRequest) {
  const { ids } = (await request.json()) as { ids?: string[] };
  if (!ids?.length) {
    return NextResponse.json({ error: "No asset IDs provided" }, { status: 400 });
  }

  // Only this brand's assets, whatever ids were sent.
  const own = await db
    .select({ id: assets.id, r2Key: assets.r2Key })
    .from(assets)
    .where(and(inArray(assets.id, ids), eq(assets.brandId, await currentBrandId())));
  if (own.length === 0) {
    return NextResponse.json({ error: "Assets not found" }, { status: 404 });
  }
  const ownIds = own.map((a) => a.id);

  // Check for assets referenced by posts (can't delete)
  const [row] = await db
    .select({ value: count() })
    .from(posts)
    .where(inArray(posts.assetId, ownIds));
  const refCount = row?.value ?? 0;
  if (refCount > 0) {
    return NextResponse.json(
      { error: `${refCount} asset(s) are referenced by posts and can't be deleted` },
      { status: 409 }
    );
  }

  // Delete R2 objects (best-effort)
  for (const row of own) {
    const key = row.r2Key.startsWith("http") ? row.r2Key.split("/").slice(3).join("/") : row.r2Key;
    if (key) await deleteObject(key);
  }

  await db.delete(assets).where(inArray(assets.id, ownIds));

  return NextResponse.json({ ok: true, deleted: own.length });
}
