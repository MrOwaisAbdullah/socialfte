import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { assets } from "@/lib/db/schema";
import { currentBrandId } from "@/lib/brand";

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
      createdAt: a.createdAt?.toISOString() ?? null,
    }))
  );
}
