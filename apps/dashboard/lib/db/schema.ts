// Drizzle schema — Week 2, Story 3 (research.md Decision 3).
// Mirrors apps/worker/db/schema.sql exactly. That SQL file is the source of
// truth (see its own header comment) — this file, and Python's models.py,
// must never diverge from it.
import { sql } from 'drizzle-orm';
import {
  pgTable,
  uuid,
  text,
  integer,
  real,
  boolean,
  timestamp,
  jsonb,
  vector,
  index,
  numeric,
} from 'drizzle-orm/pg-core';

// EMBED_DIMENSIONS (docs/socialfte-spec-v2.md §7) — currently 1536
// (openai/text-embedding-3-small). Must match schema.sql's caption_vec exactly.
const EMBED_DIMENSIONS = 1536;

export const templates = pgTable('templates', {
  id: uuid().defaultRandom().primaryKey(),
  slug: text().notNull().unique(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const assets = pgTable(
  'assets',
  {
    id: uuid().defaultRandom().primaryKey(),
    brandId: uuid('brand_id').notNull(),
    r2Key: text('r2_key').notNull(),
    originalFilename: text('original_filename'),
    piece: text(),
    tier: text(),
    variant: text(),
    qualityScore: integer('quality_score'),
    lightingOk: boolean('lighting_ok'),
    compositionOk: boolean('composition_ok'),
    rejectReason: text('reject_reason'),
    description: text(),
    focusX: real('focus_x'),
    focusY: real('focus_y'),
    protect: jsonb(),
    hasPeople: boolean('has_people'),
    isRender: boolean('is_render'),
    hasText: boolean('has_text'),
    consent: boolean().notNull().default(false),
    timesUsed: integer('times_used').notNull().default(0),
    kind: text().notNull().default('photo'),
    processed: boolean().notNull().default(true),
    syncOk: boolean('sync_ok'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_assets_times_used').on(table.timesUsed),
    index('idx_assets_kind_processed').on(table.kind, table.processed),
  ]
);

export const concepts = pgTable(
  'concepts',
  {
    id: uuid().defaultRandom().primaryKey(),
    brandId: uuid('brand_id').notNull(),
    assetId: uuid('asset_id').references(() => assets.id).notNull(),
    conceptType: text('concept_type').notNull(),
    headlines: jsonb().notNull().$type<string[]>(),
    captions: jsonb().notNull().$type<string[]>(),
    creativeDirection: text('creative_direction'),
    suggestedTemplates: jsonb('suggested_templates').$type<string[]>(),
    animationStyle: text('animation_style'),
    state: text().notNull().default('draft'),
    approvedBy: uuid('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    usageCount: integer('usage_count').notNull().default(0),
    performanceScore: jsonb('performance_score').$type<number>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_concepts_asset_id').on(table.assetId),
    index('idx_concepts_state').on(table.state),
    index('idx_concepts_type_state').on(table.conceptType, table.state),
  ]
);

export const posts = pgTable(
  'posts',
  {
    id: uuid().defaultRandom().primaryKey(),
    brandId: uuid('brand_id').notNull(),
    isTest: boolean('is_test').notNull().default(false),
    platform: text().notNull(),
    format: text().notNull(),
    state: text().notNull(),
    templateId: uuid('template_id').references(() => templates.id),
    assetId: uuid('asset_id').references(() => assets.id),
    conceptId: uuid('concept_id').references(() => concepts.id),
    caption: text(),
    captionVec: vector('caption_vec', { dimensions: EMBED_DIMENSIONS }),
    renderUrl: text('render_url'),
    coverFrameCandidates: jsonb('cover_frame_candidates'),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    externalId: text('external_id'),
    error: text(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_posts_state_scheduled').on(table.state, table.scheduledAt),
    index('idx_posts_platform_state').on(table.platform, table.state),
  ]
);

export const publications = pgTable(
  'publications',
  {
    id: uuid().defaultRandom().primaryKey(),
    brandId: uuid('brand_id').notNull(),
    postId: uuid('post_id').references(() => posts.id, { onDelete: 'set null' }),
    platform: text().notNull(),
    status: text().notNull().default('sending'),
    externalId: text('external_id'),
    error: text(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [index('ix_publications_post_id').on(table.postId)]
);

export const metrics = pgTable('metrics', {
  id: uuid().defaultRandom().primaryKey(),
  brandId: uuid('brand_id').notNull(),
  postId: uuid('post_id').notNull().references(() => posts.id),
  window: text().notNull(),
  reach: integer(),
  likes: integer(),
  saves: integer(),
  comments: integer(),
  shares: integer(),
  error: text(),
  collectedAt: timestamp('collected_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid().defaultRandom().primaryKey(),
    brandId: uuid('brand_id'),
    actor: text().notNull(),
    action: text().notNull(),
    subjectId: text('subject_id'),
    payload: jsonb(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_audit_log_created_at').on(table.createdAt)]
);

export const credentials = pgTable('credentials', {
  id: uuid().defaultRandom().primaryKey(),
  platform: text().notNull().unique(),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  meta: jsonb(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const jobRuns = pgTable(
  'job_runs',
  {
    id: uuid().defaultRandom().primaryKey(),
    jobId: text('job_id').notNull(),
    trigger: text().notNull(),
    status: text().notNull().default('running'),
    error: text(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [index('idx_job_runs_job_id_started_at').on(table.jobId, table.startedAt)]
);

export const jobSchedules = pgTable('job_schedules', {
  jobId: text('job_id').primaryKey(),
  cronExpression: text('cron_expression').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const brandConfig = pgTable('brand_config', {
  key: text().primaryKey().default('default'),
  brandName: text('brand_name'),
  tagline: text(),
  primaryColor: text('primary_color'),
  accentColor: text('accent_color'),
  lightColor: text('light_color'),
  darkColor: text('dark_color'),
  mutedColor: text('muted_color'),
  secondaryColor: text('secondary_color'),
  inkColor: text('ink_color'),
  fontHeading: text('font_heading'),
  fontBody: text('font_body'),
  logoUrl: text('logo_url'),
  socialHandle: text('social_handle'),
  phone: text(),
  website: text(),
  showBrandMark: boolean('show_brand_mark').notNull().default(true),
  captionLanguage: text('caption_language'),
  // Mirrors schema.sql's target_platforms exactly — was missing here entirely
  // (added to schema.sql/models.py by an earlier commit but never mirrored
  // into this file), so app/api/settings/route.ts's brandConfig.targetPlatforms
  // read didn't exist on the inferred row type and failed `next build`'s
  // typecheck step.
  targetPlatforms: text('target_platforms')
    .array()
    .default(sql`ARRAY['facebook', 'instagram', 'youtube_shorts', 'tiktok']::text[]`),
  setupComplete: boolean('setup_complete').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const brands = pgTable('brands', {
  id: uuid().defaultRandom().primaryKey(),
  slug: text().notNull().unique(),
  name: text(),
  status: text().notNull().default('setup'),
  tagline: text(),
  primaryColor: text('primary_color'),
  accentColor: text('accent_color'),
  lightColor: text('light_color'),
  darkColor: text('dark_color'),
  mutedColor: text('muted_color'),
  secondaryColor: text('secondary_color'),
  inkColor: text('ink_color'),
  aiImages: boolean('ai_images').notNull().default(false),
  fontHeading: text('font_heading'),
  fontBody: text('font_body'),
  logoUrl: text('logo_url'),
  socialHandle: text('social_handle'),
  phone: text(),
  website: text(),
  showBrandMark: boolean('show_brand_mark').notNull().default(true),
  captionLanguage: text('caption_language'),
  targetPlatforms: text('target_platforms').array(),
  setupComplete: boolean('setup_complete').notNull().default(false),
  timezone: text().notNull().default('Asia/Karachi'),
  vertical: text(),
  about: text(),
  voice: jsonb().$type<{ guide?: string }>(),
  caps: jsonb().$type<Record<string, number>>(),
  posting: jsonb().$type<{ per_day?: number; times?: string[]; days?: number[]; shapes?: Record<string, string> }>(),
  monthlyBudgetUsd: numeric('monthly_budget_usd'),
  publishingPaused: boolean('publishing_paused').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Never select secret_encrypted here: only the worker can read a token.
export const socialAccounts = pgTable('social_accounts', {
  id: uuid().defaultRandom().primaryKey(),
  brandId: uuid('brand_id').notNull(),
  platform: text().notNull(),
  externalAccountId: text('external_account_id').notNull().default(''),
  displayName: text('display_name'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  status: text().notNull().default('active'),
});

export const agentKeys = pgTable('agent_keys', {
  id: uuid().defaultRandom().primaryKey(),
  name: text().notNull(),
  keyHash: text('key_hash').notNull().unique(),
  brandIds: uuid('brand_ids').array().notNull(),
  scopes: text().array().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});

export const facts = pgTable('facts', {
  id: uuid().defaultRandom().primaryKey(),
  brandId: uuid('brand_id').notNull(),
  kind: text().notNull(),
  subject: text(),
  statement: text().notNull(),
  value: jsonb(),
  validFrom: timestamp('valid_from', { withTimezone: true }),
  validUntil: timestamp('valid_until', { withTimezone: true }),
  consentRef: text('consent_ref'),
  confirmedBy: text('confirmed_by'),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const briefs = pgTable('briefs', {
  id: uuid().defaultRandom().primaryKey(),
  brandId: uuid('brand_id').notNull(),
  contentType: text('content_type').notNull(),
  status: text().notNull().default('proposed'),
  payload: jsonb(),
});

// Immutable: an edit makes a new row.
export const draftVersions = pgTable('draft_versions', {
  id: uuid().defaultRandom().primaryKey(),
  brandId: uuid('brand_id').notNull(),
  postId: uuid('post_id').notNull(),
  version: integer().notNull(),
  content: jsonb().notNull(),
  layoutFamily: text('layout_family'),
  tokens: jsonb(),
  claims: jsonb(),
  createdBy: text('created_by').notNull(),
  contentHash: text('content_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const renditions = pgTable('renditions', {
  id: uuid().defaultRandom().primaryKey(),
  brandId: uuid('brand_id').notNull(),
  draftVersionId: uuid('draft_version_id').notNull(),
  role: text().notNull(),
  position: integer().notNull().default(0),
  url: text(),
  mime: text(),
  width: integer(),
  height: integer(),
  status: text().notNull().default('queued'),
  checks: jsonb(),
});

export const reviewDecisions = pgTable('review_decisions', {
  id: uuid().defaultRandom().primaryKey(),
  brandId: uuid('brand_id').notNull(),
  draftVersionId: uuid('draft_version_id').notNull(),
  contentHash: text('content_hash').notNull(),
  decision: text().notNull(),
  reasonCode: text('reason_code'),
  note: text(),
  actor: text().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// Web pages that news and number posts rest on. The worker reads them.
export const sources = pgTable('sources', {
  id: uuid().defaultRandom().primaryKey(),
  brandId: uuid('brand_id').notNull(),
  url: text().notNull(),
  story: text(),
  publisher: text(),
  title: text(),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  excerpt: text(),
  trust: text().notNull().default('other'),
  status: text().notNull().default('new'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// One setting of the installation. Only the worker writes these (its app_settings.py).
export const appSettings = pgTable('app_settings', {
  name: text().primaryKey(),
  value: jsonb().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
