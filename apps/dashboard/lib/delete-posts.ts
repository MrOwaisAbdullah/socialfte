// Deleting posts for good, with their versions, pictures and results.
import { and, inArray, type SQL } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { metrics, posts } from '@/lib/db/schema';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function deletePosts(tx: Tx, where: SQL | undefined) {
  const ids = (await tx.select({ id: posts.id }).from(posts).where(where).for('update')).map((r) => r.id);
  if (!ids.length) return [];
  // Results point at their post, and the database refuses to leave them without one.
  await tx.delete(metrics).where(inArray(metrics.postId, ids));
  return tx.delete(posts).where(and(where, inArray(posts.id, ids))).returning({ id: posts.id, platform: posts.platform, state: posts.state });
}
