import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { uploadBuffer, getPublicUrl } from "@/lib/r2";
import { checkUpload, MAX_CLIP_BYTES } from "@/lib/upload";
import { currentBrandId } from "@/lib/brand";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "invalid form data" }, { status: 400 });
  }

  const file = formData.get("file");
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: "missing file field" }, { status: 400 });
  }

  if (file.size > MAX_CLIP_BYTES) {
    return NextResponse.json({ error: "File is too large." }, { status: 413 });
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const checked = checkUpload(buffer);
  if ("error" in checked) {
    return NextResponse.json({ error: checked.error }, { status: 400 });
  }
  const { kind, ext, mime } = checked;
  const brandId = await currentBrandId();
  const key = `brands/${brandId}/assets/${randomUUID()}.${ext}`;
  await uploadBuffer(key, buffer, mime);

  const imageUrl = getPublicUrl(key);
  // r2_key is always a random UUID — file.name is the only place any
  // operator-supplied naming (color, product line, etc.) survives at all.
  // Stored so the vision model can use it as a hint (brain/vision.py).
  const { rows } = await db.execute<{ id: string }>(sql`
    INSERT INTO assets (brand_id, r2_key, original_filename, kind, processed, times_used)
    VALUES (${brandId}, ${key}, ${file.name || null}, ${kind}, ${kind === 'photo'}, 0)
    RETURNING id
  `);

  const assetId = rows[0].id;

  // Fire-and-forget: ask worker to tag the image (best effort)
  try {
    const workerUrl = process.env.WORKER_INTERNAL_URL;
    // Clips go through process_footage instead of photo tagging.
    if (workerUrl && kind === "photo") {
      await fetch(`${workerUrl}/vision/tag`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-secret": process.env.RENDER_INTERNAL_SECRET ?? "",
        },
        body: JSON.stringify({ asset_id: assetId, image_url: imageUrl, original_filename: file.name || null }),
      });
    }
  } catch {
    // non-critical
  }

  return NextResponse.json({ id: assetId, url: imageUrl });
}
