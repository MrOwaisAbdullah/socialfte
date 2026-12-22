import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { brands } from "@/lib/db/schema";
import { currentBrand, currentBrandId } from "@/lib/brand";

export async function GET() {
  try {
    const brand = await currentBrand();

    const targetPlatforms = brand.targetPlatforms || ["facebook", "instagram", "youtube_shorts", "tiktok"];

    return NextResponse.json({
      targetPlatforms,
    });
  } catch (error) {
    console.error("Failed to fetch settings:", error);
    return NextResponse.json(
      { error: "Failed to fetch settings" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { targetPlatforms } = body;

    if (!Array.isArray(targetPlatforms)) {
      return NextResponse.json(
        { error: "targetPlatforms must be an array" },
        { status: 400 }
      );
    }

    await db.update(brands)
      .set({ targetPlatforms, updatedAt: new Date() })
      .where(eq(brands.id, await currentBrandId()));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to save settings:", error);
    return NextResponse.json(
      { error: "Failed to save settings" },
      { status: 500 }
    );
  }
}
