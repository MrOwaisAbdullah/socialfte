// What each one does, for a person who did not write it. The order is that of a post's life.
export const KNOWN: Record<string, [string, string]> = {
  compose_batch: ['Make drafts', 'Drafts new posts for each brand at 4:00 on its own clock. It checks often whose turn it is.'],
  create_concepts: ['Think of photo ideas', 'For brands on the first drafting engine.'],
  notify_review: ['Tell you about new drafts', 'Sends the posts waiting for review to Discord.'],
  publish_due: ['Publish approved posts', 'Sends every approved post whose time has come.'],
  collect_metrics: ['Collect results', 'Reads likes, reach and comments from each platform.'],
  weekly_digest: ['Weekly summary', 'Sums up how the week went.'],
  protect_photos: ['Study new photos', 'Finds faces and products, so text never covers them.'],
  retag_assets: ['Describe photos', 'Looks again at photos that were not described.'],
  process_footage: ['Prepare videos', 'Cleans the sound of uploaded videos and picks a cover.'],
  fetch_sources: ['Read news sources', 'Reads new links and drops news that is out of date.'],
  check_renders: ['Finish stuck videos', 'Tries again when a video never came back.'],
  refresh_tokens: ['Renew sign-ins', 'Keeps the connected accounts signed in.'],
};
export const TRIALS: Record<string, [string, string]> = {
  shadow_drafts: ['Make 3 test posts', 'Shows what the new drafting engine does. Test posts appear in Review and can never be published.'],
  shadow_reel: ['Make 1 test reel', 'The same for a video. It can take ten minutes or more.'],
};

/** A failed run in words that say what to do about it. */
export function explainFailure(id: string, error: string): string {
  const title = (KNOWN[id] ?? TRIALS[id])?.[0] ?? id;
  const missing = /\b([A-Z][A-Z0-9_]{3,}) (?:is )?not (?:configured|set)/.exec(error)?.[1];
  if (missing?.startsWith('DISCORD_')) return `Discord messages are off. To get them, set ${missing} on the worker.`;
  if (missing) return `"${title}" cannot run. Set ${missing} on the worker.`;
  return `"${title}" failed last time: ${error.slice(0, 200) || 'no reason was given'}`;
}
