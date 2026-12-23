// The log in plain words. An action without an entry here is shown by its own name.
const ACTIONS: Record<string, string> = {
  post_approve: 'Post approved', post_approved: 'Post approved', post_reject: 'Post rejected', post_rejected: 'Post rejected', post_undo: 'Decision taken back', post_review: 'Approval taken back',
  post_published: 'Post published', post_failed: 'Post failed', post_edited: 'Post edited', post_restored: 'Earlier version restored', post_rescheduled: 'Post moved to another time',
  post_deleted: 'Post deleted', posts_bulk_deleted: 'Posts deleted', post_cross_published: 'Post copied to another platform', caption_edited: 'Caption edited',
  post_carousel_success: 'Carousel published', post_ig_carousel_success: 'Carousel published', publish_held: 'Publishing held back', publish_unknown: 'Publishing could not be confirmed',
  publishing_paused: 'All publishing paused', publishing_resumed: 'All publishing resumed',
  drafting_started: 'Started making drafts', drafting_finished: 'Finished making drafts', draft_made: 'Draft made', draft_created: 'Draft added by an AI agent', draft_failed: 'Draft could not be made',
  draft_replaced: 'New version made', draft_again_failed: 'New version could not be made', draft_expired: 'Old news draft removed', test_draft_made: 'Test draft made', test_draft_failed: 'Test draft could not be made',
  reel_made: 'Reel made', test_reel_made: 'Test reel made', render_retried: 'Video started again', render_failed: 'Video could not be made',
  no_candidates: 'No unused photos to draft from', budget_reached: 'Monthly AI budget reached', brand_failed: 'Drafting stopped with an error', week_planned: 'Week planned', brief_proposed: 'Topic suggested by an AI agent',
  brand_created: 'Brand added', brand_updated: 'Brand settings saved', brand_logo_changed: 'Logo changed', guide_adopted: 'Brand guide applied', account_connected: 'Account connected', tokens_encrypted: 'Sign-ins encrypted',
  fact_added: 'Fact added', fact_ended: 'Fact no longer used', source_added: 'News source added', source_removed: 'News source removed', asset_consent: 'Photo permission changed', concept_retired: 'Photo idea used up',
  agent_key_created: 'AI agent key made', agent_key_revoked: 'AI agent key cancelled',
};
const plain = (text: string) => text.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
export const actionName = (action: string) => ACTIONS[action] ?? plain(action);
