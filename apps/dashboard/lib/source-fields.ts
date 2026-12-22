// What the owner types when adding a source. The worker does the fetching and checks the address again.
export const TRUST = { other: 'A report', primary: 'The original (official notice, the study itself)' } as const;

export function parseSource(body: unknown) {
  const input = (body ?? {}) as Record<string, unknown>;
  const text = (key: string) => (typeof input[key] === 'string' ? (input[key] as string).trim() : '');
  let url: URL;
  try {
    url = new URL(text('url'));
  } catch {
    return { error: 'Paste the full web address.' } as const;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return { error: 'Only ordinary web addresses.' } as const;
  if (url.href.length > 2000) return { error: 'That address is too long.' } as const;
  const published = text('publishedAt');
  const publishedAt = published ? new Date(published) : null;
  if (publishedAt && (Number.isNaN(publishedAt.getTime()) || publishedAt > new Date())) return { error: 'The publish date cannot be in the future.' } as const;
  return {
    source: {
      url: url.href, story: text('story').slice(0, 120) || null,
      trust: input.trust === 'primary' ? 'primary' : 'other', publishedAt,
    },
  } as const;
}
