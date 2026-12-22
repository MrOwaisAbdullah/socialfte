import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { templateEntry, validateTemplateProps } from '@/components/templates/registry';
import { resolveAspect, type Aspect } from '@/components/templates/aspect';
import { uploadBuffer, getPublicUrl, getText } from '@/lib/r2';
import { FIRST_BRAND, isUuid } from '@/lib/brand-id';
import { withPage } from '@/lib/render/browser';
import { intendedText, measurePage } from '@/lib/render/measure.mjs';

// Puppeteer needs the Node.js runtime — the Edge runtime cannot launch a
// browser (research.md Decision 4).
export const runtime = 'nodejs';

const ASPECTS: Aspect[] = ['square', 'feed', 'reel'];

type Output = {
  role: Aspect;
  url: string;
  delivery_url: string;
  width: number;
  height: number;
  measured: unknown;
};

export async function POST(request: NextRequest) {
  // 1. Auth — checked before any other work (FR-013).
  const secret = request.headers.get('x-render-secret');
  if (!secret || secret !== process.env.RENDER_INTERNAL_SECRET) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const { templateId, props, aspect, outputs, brand, brandId, requestId } = body as {
    brandId?: string;
    templateId?: string;
    props?: Record<string, unknown>;
    aspect?: Aspect;
    outputs?: Aspect[];
    brand?: unknown;
    // The same id and size returns the stored result instead of rendering again (B51).
    requestId?: string;
  };

  // 2. Validate templateId + props (FR-014) — reject before rendering.
  if (!templateId || !templateEntry(templateId)) {
    return NextResponse.json({ error: `unknown templateId: ${templateId}` }, { status: 400 });
  }
  const missing = validateTemplateProps(templateId, props ?? {});
  if (missing.length > 0) {
    return NextResponse.json({ error: `missing required props: ${missing.join(', ')}` }, { status: 400 });
  }
  if (!brand) {
    return NextResponse.json({ error: 'missing brand' }, { status: 400 });
  }
  const roles: Aspect[] = outputs?.length ? outputs : [aspect ?? 'square'];
  if (roles.some((role) => !ASPECTS.includes(role))) {
    return NextResponse.json({ error: `outputs must be among ${ASPECTS.join(', ')}` }, { status: 400 });
  }
  if (requestId !== undefined && !/^[A-Za-z0-9-]{8,80}$/.test(requestId)) {
    return NextResponse.json({ error: 'invalid requestId' }, { status: 400 });
  }
  const folder = `brands/${isUuid(brandId) ? brandId : FIRST_BRAND}/renders`;

  async function renderOne(role: Aspect): Promise<Output> {
    const name = `${folder}/${requestId ? `${requestId}-${role}` : randomUUID()}`;
    if (requestId) {
      const stored = await getText(`${name}.json`);
      if (stored) return JSON.parse(stored) as Output;
    }
    const { width, height } = resolveAspect(role);
    const previewUrl = new URL('/render-preview', request.url);
    previewUrl.searchParams.set('templateId', templateId!);
    previewUrl.searchParams.set('props', JSON.stringify(props));
    previewUrl.searchParams.set('aspect', role);
    previewUrl.searchParams.set('brand', JSON.stringify(brand));

    const shot = await withPage(async (page) => {
      page.setDefaultNavigationTimeout(60_000);
      await page.setViewport({ width, height, deviceScaleFactor: 1 });
      const response = await page.goto(previewUrl.toString(), { waitUntil: 'networkidle0' });
      // A non-2xx page still "loads": Chrome shows its own error screen, which
      // once got published as a post. So the status is checked.
      if (!response || !response.ok()) {
        throw new Error(
          `render-preview returned ${response ? response.status() : 'no response'} for templateId=${templateId}`
        );
      }
      // Every image must have loaded, or the picture shows a broken icon.
      const failedImages = await page.evaluate(() =>
        Promise.all(
          Array.from(document.querySelectorAll('img')).map(
            (img) =>
              new Promise<string | null>((resolve) => {
                if (img.complete) {
                  resolve(img.naturalWidth === 0 ? img.src : null);
                  return;
                }
                img.onload = () => resolve(null);
                img.onerror = () => resolve(img.src);
              }),
          ),
        ).then((results) => results.filter((src): src is string => src !== null))
      );
      if (failedImages.length > 0) {
        throw new Error(`Image(s) failed to load during render: ${failedImages.join(', ')}`);
      }
      await page.evaluate(() => document.fonts.ready);
      const screenshot = await page.screenshot({
        type: 'jpeg', // the only image format Instagram accepts
        quality: 95,
        clip: { x: 0, y: 0, width, height },
      });
      // After the picture is taken: measuring hides the words for a moment.
      const measured = await measurePage(page, intendedText(props ?? {}));
      return { screenshot, measured };
    });

    await uploadBuffer(`${name}.jpg`, Buffer.from(shot.screenshot), 'image/jpeg');
    const url = getPublicUrl(`${name}.jpg`);
    const output = { role, url, delivery_url: url, width, height, measured: shot.measured };
    if (requestId) await uploadBuffer(`${name}.json`, Buffer.from(JSON.stringify(output)), 'application/json');
    return output;
  }

  try {
    const rendered: Output[] = [];
    for (const role of roles) rendered.push(await renderOne(role));
    return NextResponse.json({ url: rendered[0].url, outputs: rendered });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'render failed' },
      { status: 502 }
    );
  }
}
