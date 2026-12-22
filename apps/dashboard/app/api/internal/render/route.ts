import { NextRequest, NextResponse } from 'next/server';
import { templateEntry, validateTemplateProps } from '@/components/templates/registry';
import { type Aspect } from '@/components/templates/aspect';
import { renderImage, type Output } from '@/lib/render/render';

// Puppeteer needs the Node.js runtime — the Edge runtime cannot launch a
// browser (research.md Decision 4).
export const runtime = 'nodejs';

const ASPECTS: Aspect[] = ['square', 'feed', 'reel'];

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
  try {
    const rendered: Output[] = [];
    for (const role of roles) rendered.push(await renderImage(
      { origin: request.url, templateId, props: props ?? {}, brand, brandId, requestId }, role));
    return NextResponse.json({ url: rendered[0].url, outputs: rendered });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'render failed' },
      { status: 502 }
    );
  }
}
