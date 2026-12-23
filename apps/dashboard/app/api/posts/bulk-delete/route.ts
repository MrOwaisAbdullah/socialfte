import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { posts, auditLog } from "@/lib/db/schema";
import { currentBrandId } from "@/lib/brand";
import { deletePosts } from "@/lib/delete-posts";

export async function POST(request: NextRequest) {
  const { ids } = (await request.json()) as { ids?: string[] };
  if (!ids?.length) {
    return NextResponse.json({ error: "No post IDs provided" }, { status: 400 });
  }

  const brandId = await currentBrandId();
  const mine = and(inArray(posts.id, ids), eq(posts.brandId, brandId));
  const rows = await db.transaction((tx) => deletePosts(tx, mine));

  await db.insert(auditLog).values({
    brandId,
    actor: "dashboard",
    action: "posts_bulk_deleted",
    subjectId: rows.map((r) => r.id).join(","),
    payload: { count: rows.length, platforms: [...new Set(rows.map((r) => r.platform))] },
  });

  return NextResponse.json({ ok: true, deleted: rows.length });
}
