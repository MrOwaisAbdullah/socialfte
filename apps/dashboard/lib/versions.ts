// A post's versions: reading the newest, and saving an edit as a new one.
import { ASPECT_SIZES } from '@/components/templates/aspect';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { auditLog, draftVersions, facts, posts, renditions, sources } from '@/lib/db/schema';
import { validateTemplateProps, templateEntry } from '@/components/templates/registry';
import { renderImage } from '@/lib/render/render';
import { applyEdits, hashOf, unbackedNumbers, type Edits, type Page } from '@/lib/review';

export type Content = Record<string, unknown> & { pages?: Page[]; brand?: unknown; shape?: 'feed' | 'square' };
type Post = typeof posts.$inferSelect;

export async function latestVersion(postId: string) {
  return (await db.select().from(draftVersions).where(eq(draftVersions.postId, postId))
    .orderBy(desc(draftVersions.version)).limit(1))[0];
}

/** What a reviewer approves. A post from the old engine has no versions. */
export function postHash(post: Pick<Post, 'caption' | 'renderUrl'>, version?: { contentHash: string }) {
  return version?.contentHash ?? hashOf([post.caption, post.renderUrl]);
}

/** Saves the edit as a new version and puts the post back to review. */
export async function saveEdit(post: Post, edits: Edits, origin: string) {
  const version = await latestVersion(post.id);
  const content = (version?.content ?? {}) as Content;
  const visual = Object.keys(edits).some((key) => key !== 'caption');
  const caption = edits.caption ?? post.caption ?? '';
  let pages = content.pages ?? [];
  let urls: string[] | null = null;

  if (visual) {
    if (!version || pages.length === 0) return { error: 'Only the caption of this post can be edited.' };
    pages = applyEdits(pages, edits);
    for (const page of pages) {
      if (!templateEntry(page.layout)) return { error: `Unknown layout: ${page.layout}` };
      const missing = validateTemplateProps(page.layout, page.props);
      if (missing.length) return { error: `That layout also needs: ${missing.join(', ')}` };
    }
    urls = [];
    for (const page of pages) {
      const request = { origin, templateId: page.layout, props: page.props, brand: content.brand, brandId: post.brandId };
      const output = await renderImage({ ...request, requestId: hashOf(request).slice(0, 40) }, content.shape ?? 'feed');
      // The same measurements as a new draft: nothing clipped or unreadable is saved.
      if (output.measured?.failures.length) return { error: `It does not fit: ${output.measured.failures.slice(0, 3).join('. ')}` };
      urls.push(output.url);
    }
  }

  const confirmed = await db.select({ statement: facts.statement }).from(facts)
    .where(and(eq(facts.brandId, post.brandId), isNotNull(facts.confirmedAt)));
  const warnings = unbackedNumbers([edits.caption, edits.headline, edits.support, edits.cta], [
    ...confirmed.map((f) => f.statement),
    ...(await db.select({ title: sources.title, excerpt: sources.excerpt }).from(sources)
      .where(and(eq(sources.brandId, post.brandId), eq(sources.status, 'ok')))).map((s) => `${s.title} ${s.excerpt}`),
  ]);

  const next = { ...content, pages, edited: true };
  if (version) {
    const [saved] = await db.insert(draftVersions).values({
      brandId: post.brandId, postId: post.id, version: version.version + 1, content: next,
      layoutFamily: pages.length === 1 ? pages[0].layout : version.layoutFamily, tokens: version.tokens,
      claims: version.claims, createdBy: 'owner', contentHash: hashOf([next, caption, urls]),
    }).returning({ id: draftVersions.id });
    const before = await db.select().from(renditions).where(eq(renditions.draftVersionId, version.id));
    const rows = urls
      ? urls.map((url, position) => ({ url, position, role: urls!.length > 1 ? 'slide' : 'feed', checks: null }))
      : before;
    if (rows.length) {
      await db.insert(renditions).values(rows.map((r) => ({
        brandId: post.brandId, draftVersionId: saved.id, role: r.role, position: r.position, url: r.url,
        mime: 'image/jpeg', ...ASPECT_SIZES[content.shape ?? 'feed'], status: 'ready', checks: r.checks,
      })));
    }
  }
  await db.update(posts)
    .set({ caption, renderUrl: urls?.[0] ?? post.renderUrl, captionVec: null, state: 'review', updatedAt: new Date() })
    .where(and(eq(posts.id, post.id), eq(posts.state, post.state)));
  await db.insert(auditLog).values({
    brandId: post.brandId, actor: 'dashboard', action: 'post_edited', subjectId: post.id,
    payload: { fields: Object.keys(edits) },
  });
  return { warnings };
}

/** An earlier picture and its words, saved again as the newest. The caption stays as it is. */
export async function restoreVersion(post: Post, number: number) {
  const latest = await latestVersion(post.id);
  const [old] = await db.select().from(draftVersions)
    .where(and(eq(draftVersions.postId, post.id), eq(draftVersions.version, number)));
  if (!latest || !old) return { error: 'That version does not exist.' };
  const shown = await db.select().from(renditions).where(eq(renditions.draftVersionId, old.id)).orderBy(renditions.position);
  if (shown.length === 0) return { error: 'That version has no picture to bring back.' };
  const [saved] = await db.insert(draftVersions).values({
    brandId: post.brandId, postId: post.id, version: latest.version + 1, content: old.content,
    layoutFamily: old.layoutFamily, tokens: old.tokens, claims: old.claims, createdBy: 'owner',
    contentHash: hashOf([old.content, post.caption, latest.version + 1]),
  }).returning({ id: draftVersions.id });
  await db.insert(renditions).values(shown.map((r) => ({
    brandId: post.brandId, draftVersionId: saved.id, role: r.role, position: r.position, url: r.url,
    mime: r.mime, width: r.width, height: r.height, status: r.status, checks: r.checks,
  })));
  const picture = shown.find((r) => r.role !== 'reel') ?? shown[0];
  await db.update(posts)
    .set({ renderUrl: picture.url, state: 'review', updatedAt: new Date() })
    .where(and(eq(posts.id, post.id), eq(posts.state, post.state)));
  await db.insert(auditLog).values({
    brandId: post.brandId, actor: 'dashboard', action: 'post_restored', subjectId: post.id, payload: { version: number },
  });
  return { warnings: [] as string[] };
}
