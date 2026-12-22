// Which status a person may move a post to, from each status. Anything missing
// is refused, so a stale tab or a second click cannot re-approve a sent post.
export const POST_TRANSITIONS: Record<string, string[]> = {
  draft: ['approved', 'rejected', 'skipped'],
  render: ['approved', 'rejected', 'skipped'],
  review: ['approved', 'rejected', 'skipped'],
  approved: ['review', 'rejected', 'skipped'],
  failed: ['approved', 'rejected'],
  rejected: ['approved'],
  skipped: ['approved'],
  tiktok_ready: ['published', 'skipped'],
  // Only a person who has looked at the platform can settle these.
  publish_unknown: ['published', 'approved', 'rejected'],
  publishing: [],
  published: [],
};

export function canMove(from: string, to: string): boolean {
  return POST_TRANSITIONS[from]?.includes(to) ?? false;
}

export const STATE_LABELS: Record<string, string> = {
  draft: 'Draft',
  render: 'Rendering',
  review: 'Needs review',
  approved: 'Scheduled',
  publishing: 'Sending',
  published: 'Published',
  tiktok_ready: 'Ready for TikTok',
  publish_unknown: 'Check if live',
  failed: 'Failed',
  rejected: 'Rejected',
  skipped: 'Skipped',
};
