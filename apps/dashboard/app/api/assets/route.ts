import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { assets } from "@/lib/db/schema";
import { currentBrandId } from "@/lib/brand";
import { getPublicUrl } from "@/lib/r2";

export const dynamic = "force-dynamic";

export async function GET() {
  const allAssets = await db
    .select()
    .from(assets)
    .where(eq(assets.brandId, await currentBrandId()))
    .orderBy(desc(assets.createdAt))
    .limit(200);

  return NextResponse.json(
    allAssets.map((a) => ({
      ...a,
      // The browser cannot read the storage address, so each photo carries its own.
      url: a.r2Key.startsWith("http") ? a.r2Key : getPublicUrl(a.r2Key),
      createdAt: a.createdAt?.toISOString() ?? null,
    }))
  );
}
