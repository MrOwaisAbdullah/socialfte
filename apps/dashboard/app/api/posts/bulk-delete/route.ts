import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { posts, auditLog } from "@/lib/db/schema";
import { currentBrandId } from "@/lib/brand";

export async function POST(request: NextRequest) {
  const { ids } = (await request.json()) as { ids?: string[] };
  if (!ids?.length) {
    return NextResponse.json({ error: "No post IDs provided" }, { status: 400 });
  }

  // Fetch posts before deleting for audit log
  const brandId = await currentBrandId();
  const mine = and(inArray(posts.id, ids), eq(posts.brandId, brandId));
  const rows = await db
    .select({ id: posts.id, platform: posts.platform, state: posts.state })
    .from(posts)
    .where(mine);

  await db.delete(posts).where(mine);

  await db.insert(auditLog).values({
    brandId,
    actor: "dashboard",
    action: "posts_bulk_deleted",
    subjectId: rows.map((r) => r.id).join(","),
    payload: { count: rows.length, platforms: [...new Set(rows.map((r) => r.platform))] },
  });

  return NextResponse.json({ ok: true, deleted: rows.length });
}
