import { sql, type InferInsertModel, type InferSelectModel } from 'drizzle-orm';
import {
  boolean,
  char,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import {
  assets,
  productMedia,
  productProfileVersions,
  products,
  projects,
  users,
} from '../../../../../shared/database/schema';

const timestampUtc = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const jsonObject = <T extends Record<string, unknown>>(name: string) => jsonb(name).$type<T>();
const jsonArray = <T>(name: string) => jsonb(name).$type<T[]>();

/** Candidate-only mapping for the 12 Design Generation tables. Active schema.ts stays unchanged. */
export const designCampaigns = pgTable('design_campaigns', {
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull().unique('design_campaigns_project_id_unique')
    .references(() => projects.id, { onDelete: 'restrict' }),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'restrict' }),
  revision: integer('revision').default(1).notNull(),
  state: varchar('state', { length: 16 }).notNull(),
  title: varchar('title', { length: 120 }).notNull(),
  referenceIds: jsonArray<string>('reference_ids').notNull(),
  primaryMediaId: uuid('primary_media_id').references(() => productMedia.id, { onDelete: 'restrict' }),
  settings: jsonObject<Record<string, unknown>>('settings').notNull(),
  approvedProfileId: uuid('approved_profile_id').references(() => productProfileVersions.id, { onDelete: 'restrict' }),
  approvedVisualProfileId: uuid('approved_visual_profile_id')
    .references((): AnyPgColumn => designVisualProfiles.id, { onDelete: 'restrict' }),
  identityDigest: char('identity_digest', { length: 64 }).notNull(),
  deletedAt: timestampUtc('deleted_at'),
  deletedBy: uuid('deleted_by').references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestampUtc('created_at').notNull(),
  updatedAt: timestampUtc('updated_at').notNull(),
}, (table) => [
  index('design_campaigns_product_id_idx').on(table.productId),
  index('design_campaigns_deleted_at_idx').on(table.deletedAt),
  check('design_campaigns_revision_check', sql`${table.revision} >= 1`),
  check('design_campaigns_state_check', sql`${table.state} IN ('DRAFT', 'READY')`),
  check('design_campaigns_title_check', sql`char_length(${table.title}) BETWEEN 1 AND 120`),
  check('design_campaigns_reference_ids_check', sql`jsonb_typeof(${table.referenceIds}) = 'array' AND jsonb_array_length(${table.referenceIds}) <= 10`),
  check('design_campaigns_settings_check', sql`jsonb_typeof(${table.settings}) = 'object'`),
  check('design_campaigns_identity_digest_check', sql`${table.identityDigest} ~ '^[a-f0-9]{64}$'`),
  check('design_campaigns_approval_pair_check', sql`(${table.approvedProfileId} IS NULL) = (${table.approvedVisualProfileId} IS NULL)`),
  check('design_campaigns_ready_requires_approval_check', sql`${table.state} <> 'READY' OR (${table.approvedProfileId} IS NOT NULL AND ${table.approvedVisualProfileId} IS NOT NULL)`),
  check('design_campaigns_deleted_pair_check', sql`(${table.deletedAt} IS NULL) = (${table.deletedBy} IS NULL)`),
]);

export const designAnalyses = pgTable('design_analyses', {
  id: uuid('id').primaryKey(),
  campaignId: uuid('campaign_id').notNull().references(() => designCampaigns.id, { onDelete: 'restrict' }),
  sourceDraftRevision: integer('source_draft_revision').notNull(),
  identityDigest: char('identity_digest', { length: 64 }).notNull(),
  factsJson: jsonArray<Record<string, unknown>>('facts_json').notNull(),
  privateReferencesJson: jsonArray<Record<string, unknown>>('private_references_json').notNull(),
  missingFieldsJson: jsonArray<string>('missing_fields_json').notNull(),
  invocationEvidenceJson: jsonObject<Record<string, unknown>>('invocation_evidence_json').notNull(),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  index('design_analyses_campaign_created_idx').on(table.campaignId, sql`${table.createdAt} DESC`),
  check('design_analyses_source_draft_revision_check', sql`${table.sourceDraftRevision} >= 1`),
  check('design_analyses_identity_digest_check', sql`${table.identityDigest} ~ '^[a-f0-9]{64}$'`),
  check('design_analyses_facts_json_check', sql`jsonb_typeof(${table.factsJson}) = 'array'`),
  check('design_analyses_private_references_json_check', sql`jsonb_typeof(${table.privateReferencesJson}) = 'array'`),
  check('design_analyses_missing_fields_json_check', sql`jsonb_typeof(${table.missingFieldsJson}) = 'array'`),
  check('design_analyses_invocation_evidence_json_check', sql`jsonb_typeof(${table.invocationEvidenceJson}) = 'object'`),
]);

export const designVisualProfiles = pgTable('design_visual_profiles', {
  id: uuid('id').primaryKey(),
  campaignId: uuid('campaign_id').notNull().references(() => designCampaigns.id, { onDelete: 'restrict' }),
  analysisId: uuid('analysis_id').notNull().references(() => designAnalyses.id, { onDelete: 'restrict' }),
  productProfileVersionId: uuid('product_profile_version_id').notNull()
    .unique('design_visual_profiles_profile_version_unique')
    .references(() => productProfileVersions.id, { onDelete: 'restrict' }),
  decisionsJson: jsonArray<Record<string, unknown>>('decisions_json').notNull(),
  visualFactsJson: jsonArray<Record<string, unknown>>('visual_facts_json').notNull(),
  approvedFactsJson: jsonArray<Record<string, unknown>>('approved_facts_json').notNull(),
  confirmedBy: uuid('confirmed_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  confirmedAt: timestampUtc('confirmed_at').notNull(),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  index('design_visual_profiles_campaign_confirmed_idx').on(table.campaignId, sql`${table.confirmedAt} DESC`),
  check('design_visual_profiles_decisions_json_check', sql`jsonb_typeof(${table.decisionsJson}) = 'array'`),
  check('design_visual_profiles_visual_facts_json_check', sql`jsonb_typeof(${table.visualFactsJson}) = 'array'`),
  check('design_visual_profiles_approved_facts_json_check', sql`jsonb_typeof(${table.approvedFactsJson}) = 'array'`),
]);

export const designPinnedReferences = pgTable('design_pinned_references', {
  id: uuid('id').primaryKey(),
  scopeKind: varchar('scope_kind', { length: 16 }).notNull(),
  scopeId: uuid('scope_id').notNull(),
  ordinal: integer('ordinal').notNull(),
  mediaId: uuid('media_id').notNull(),
  assetId: uuid('asset_id').notNull().references(() => assets.id, { onDelete: 'restrict' }),
  sourceSha256: char('source_sha256', { length: 64 }).notNull(),
  derivativeSha256: char('derivative_sha256', { length: 64 }).notNull(),
  mimeType: varchar('mime_type', { length: 32 }).notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  isPrimary: boolean('is_primary').notNull(),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  unique('design_pinned_references_scope_ordinal_unique').on(table.scopeKind, table.scopeId, table.ordinal),
  index('design_pinned_references_scope_idx').on(table.scopeKind, table.scopeId),
  index('design_pinned_references_asset_id_idx').on(table.assetId),
  check('design_pinned_references_scope_kind_check', sql`${table.scopeKind} IN ('ANALYSIS', 'GENERATION')`),
  check('design_pinned_references_ordinal_check', sql`${table.ordinal} BETWEEN 1 AND 10`),
  check('design_pinned_references_source_sha256_check', sql`${table.sourceSha256} ~ '^[a-f0-9]{64}$'`),
  check('design_pinned_references_derivative_sha256_check', sql`${table.derivativeSha256} ~ '^[a-f0-9]{64}$'`),
  check('design_pinned_references_mime_type_check', sql`${table.mimeType} IN ('image/jpeg', 'image/png', 'image/webp')`),
  check('design_pinned_references_width_check', sql`${table.width} BETWEEN 1 AND 1536`),
  check('design_pinned_references_height_check', sql`${table.height} BETWEEN 1 AND 1536`),
  check('design_pinned_references_size_bytes_check', sql`${table.sizeBytes} BETWEEN 1 AND 2097152`),
]);

export const designGenerations = pgTable('design_generations', {
  id: uuid('id').primaryKey(),
  campaignId: uuid('campaign_id').notNull().references(() => designCampaigns.id, { onDelete: 'restrict' }),
  generationNo: integer('generation_no').notNull(),
  revision: integer('revision').default(1).notNull(),
  title: varchar('title', { length: 120 }).notNull(),
  settingsJson: jsonObject<Record<string, unknown>>('settings_json').notNull(),
  frozenContextJson: jsonObject<Record<string, unknown>>('frozen_context_json').notNull(),
  snapshotDigest: char('snapshot_digest', { length: 64 }).notNull(),
  planJson: jsonObject<Record<string, unknown>>('plan_json'),
  planDigest: char('plan_digest', { length: 64 }),
  eligibilityDigest: char('eligibility_digest', { length: 64 }).notNull(),
  acceptedFallbacksJson: jsonArray<string>('accepted_fallbacks_json').notNull(),
  initialOutcome: varchar('initial_outcome', { length: 32 }),
  contentStatus: varchar('content_status', { length: 32 }).notNull(),
  createdAt: timestampUtc('created_at').notNull(),
  updatedAt: timestampUtc('updated_at').notNull(),
}, (table) => [
  unique('design_generations_campaign_no_unique').on(table.campaignId, table.generationNo),
  index('design_generations_campaign_no_idx').on(table.campaignId, sql`${table.generationNo} DESC`),
  check('design_generations_generation_no_check', sql`${table.generationNo} >= 1`),
  check('design_generations_revision_check', sql`${table.revision} >= 1`),
  check('design_generations_title_check', sql`char_length(${table.title}) BETWEEN 1 AND 120`),
  check('design_generations_settings_json_check', sql`jsonb_typeof(${table.settingsJson}) = 'object'`),
  check('design_generations_frozen_context_json_check', sql`jsonb_typeof(${table.frozenContextJson}) = 'object'`),
  check('design_generations_snapshot_digest_check', sql`${table.snapshotDigest} ~ '^[a-f0-9]{64}$'`),
  check('design_generations_plan_json_check', sql`${table.planJson} IS NULL OR jsonb_typeof(${table.planJson}) = 'object'`),
  check('design_generations_plan_digest_check', sql`${table.planDigest} IS NULL OR ${table.planDigest} ~ '^[a-f0-9]{64}$'`),
  check('design_generations_plan_pair_check', sql`(${table.planJson} IS NULL) = (${table.planDigest} IS NULL)`),
  check('design_generations_eligibility_digest_check', sql`${table.eligibilityDigest} ~ '^[a-f0-9]{64}$'`),
  check('design_generations_accepted_fallbacks_json_check', sql`jsonb_typeof(${table.acceptedFallbacksJson}) = 'array'`),
  check('design_generations_initial_outcome_check', sql`${table.initialOutcome} IS NULL OR ${table.initialOutcome} IN ('COMPLETED', 'PARTIALLY_COMPLETED', 'REVIEW_REQUIRED', 'FAILED', 'CANCELLED')`),
  check('design_generations_content_status_check', sql`${table.contentStatus} IN ('DISABLED', 'QUEUED', 'RUNNING', 'READY', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED')`),
]);

export const designAssetSlots = pgTable('design_asset_slots', {
  id: uuid('id').primaryKey(),
  generationId: uuid('generation_id').notNull().references(() => designGenerations.id, { onDelete: 'restrict' }),
  ordinal: integer('ordinal').notNull(),
  requestedRole: varchar('requested_role', { length: 32 }).notNull(),
  effectiveRole: varchar('effective_role', { length: 32 }).notNull(),
  revision: integer('revision').default(1).notNull(),
  jobState: varchar('job_state', { length: 32 }).notNull(),
  currentVersionId: uuid('current_version_id')
    .references((): AnyPgColumn => designAssetVersions.id, { onDelete: 'restrict' }),
  candidateVersionId: uuid('candidate_version_id')
    .references((): AnyPgColumn => designAssetVersions.id, { onDelete: 'restrict' }),
  createdAt: timestampUtc('created_at').notNull(),
  updatedAt: timestampUtc('updated_at').notNull(),
}, (table) => [
  unique('design_asset_slots_generation_ordinal_unique').on(table.generationId, table.ordinal),
  unique('design_asset_slots_generation_role_unique').on(table.generationId, table.requestedRole),
  check('design_asset_slots_ordinal_check', sql`${table.ordinal} BETWEEN 1 AND 5`),
  check('design_asset_slots_requested_role_check', sql`${table.requestedRole} IN ('hero', 'packaging', 'lifestyle', 'artistic', 'texture')`),
  check('design_asset_slots_effective_role_check', sql`${table.effectiveRole} IN ('hero', 'packaging', 'lifestyle', 'artistic', 'texture', 'alternate-hero')`),
  check('design_asset_slots_role_pair_check', sql`(${table.requestedRole} = ${table.effectiveRole}) OR (${table.requestedRole} = 'packaging' AND ${table.effectiveRole} = 'alternate-hero')`),
  check('design_asset_slots_revision_check', sql`${table.revision} >= 1`),
  check('design_asset_slots_job_state_check', sql`${table.jobState} IN ('QUEUED', 'RUNNING', 'VERIFYING', 'READY', 'REVIEW_REQUIRED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED')`),
]);

export const designJobs = pgTable('design_jobs', {
  id: uuid('id').primaryKey(),
  campaignId: uuid('campaign_id').notNull().references(() => designCampaigns.id, { onDelete: 'restrict' }),
  generationId: uuid('generation_id').references(() => designGenerations.id, { onDelete: 'restrict' }),
  slotId: uuid('slot_id').references(() => designAssetSlots.id, { onDelete: 'restrict' }),
  operation: varchar('operation', { length: 32 }).notNull(),
  state: varchar('state', { length: 32 }).notNull(),
  stage: varchar('stage', { length: 32 }),
  attempt: integer('attempt').default(0).notNull(),
  maxAttempts: integer('max_attempts').default(3).notNull(),
  revision: integer('revision').default(1).notNull(),
  simulated: boolean('simulated').default(false).notNull(),
  leaseToken: uuid('lease_token'),
  leaseExpiresAt: timestampUtc('lease_expires_at'),
  nextRunAt: timestampUtc('next_run_at'),
  resultAnalysisId: uuid('result_analysis_id').references(() => designAnalyses.id, { onDelete: 'restrict' }),
  resultVersionId: uuid('result_version_id'),
  errorCode: varchar('error_code', { length: 64 }),
  errorMessage: text('error_message'),
  errorRetryable: boolean('error_retryable'),
  requestId: varchar('request_id', { length: 128 }),
  createdAt: timestampUtc('created_at').notNull(),
  updatedAt: timestampUtc('updated_at').notNull(),
  startedAt: timestampUtc('started_at'),
  completedAt: timestampUtc('completed_at'),
}, (table) => [
  index('design_jobs_campaign_created_idx').on(table.campaignId, sql`${table.createdAt} DESC`),
  index('design_jobs_poll_due_idx').on(table.state, table.nextRunAt, table.createdAt),
  uniqueIndex('design_jobs_one_active_analysis_idx').on(table.campaignId)
    .where(sql`${table.operation} = 'ANALYSIS' AND ${table.state} IN ('QUEUED', 'RUNNING', 'CANCEL_PENDING')`),
  uniqueIndex('design_jobs_one_active_campaign_idx').on(table.campaignId)
    .where(sql`${table.operation} = 'CAMPAIGN' AND ${table.state} IN ('QUEUED', 'RUNNING', 'CANCEL_PENDING')`),
  uniqueIndex('design_jobs_one_active_asset_regen_idx').on(table.slotId)
    .where(sql`${table.operation} = 'ASSET_REGEN' AND ${table.state} IN ('QUEUED', 'RUNNING', 'CANCEL_PENDING')`),
  uniqueIndex('design_jobs_one_active_content_regen_idx').on(table.generationId)
    .where(sql`${table.operation} = 'CONTENT_REGEN' AND ${table.state} IN ('QUEUED', 'RUNNING', 'CANCEL_PENDING')`),
  check('design_jobs_operation_check', sql`${table.operation} IN ('ANALYSIS', 'CAMPAIGN', 'ASSET_REGEN', 'CONTENT_REGEN')`),
  check('design_jobs_state_check', sql`${table.state} IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCEL_PENDING', 'CANCELLED')`),
  check('design_jobs_stage_check', sql`${table.stage} IS NULL OR ${table.stage} IN ('ANALYZING', 'PLANNING', 'COMPILING', 'GENERATING', 'VERIFYING', 'WRITING')`),
  check('design_jobs_stage_state_check', sql`${table.state} NOT IN ('QUEUED', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED') OR ${table.stage} IS NULL`),
  check('design_jobs_generation_scope_check', sql`(${table.operation} = 'ANALYSIS') = (${table.generationId} IS NULL)`),
  check('design_jobs_slot_scope_check', sql`(${table.operation} = 'ASSET_REGEN') = (${table.slotId} IS NOT NULL)`),
  check('design_jobs_attempt_check', sql`${table.attempt} >= 0 AND ${table.maxAttempts} > 0 AND ${table.attempt} <= ${table.maxAttempts}`),
  check('design_jobs_revision_check', sql`${table.revision} >= 1`),
]);

export const designAssetAttempts = pgTable('design_asset_attempts', {
  id: uuid('id').primaryKey(),
  slotId: uuid('slot_id').notNull().references(() => designAssetSlots.id, { onDelete: 'restrict' }),
  jobId: uuid('job_id').notNull().references(() => designJobs.id, { onDelete: 'restrict' }),
  attemptNo: integer('attempt_no').notNull(),
  state: varchar('state', { length: 32 }).notNull(),
  specDigest: char('spec_digest', { length: 64 }),
  requestDigest: char('request_digest', { length: 64 }),
  compiledSpecJson: jsonObject<Record<string, unknown>>('compiled_spec_json'),
  workerEpoch: varchar('worker_epoch', { length: 128 }),
  workerRemoteId: varchar('worker_remote_id', { length: 128 }),
  stagedRefsJson: jsonArray<Record<string, unknown>>('staged_refs_json'),
  receiptExpiresAt: timestampUtc('receipt_expires_at'),
  downloadExpiresAt: timestampUtc('download_expires_at'),
  leaseToken: uuid('lease_token'),
  leaseExpiresAt: timestampUtc('lease_expires_at'),
  provenanceJson: jsonObject<Record<string, unknown>>('provenance_json'),
  errorCode: varchar('error_code', { length: 64 }),
  errorRetryable: boolean('error_retryable'),
  createdAt: timestampUtc('created_at').notNull(),
  updatedAt: timestampUtc('updated_at').notNull(),
}, (table) => [
  unique('design_asset_attempts_slot_attempt_unique').on(table.slotId, table.attemptNo),
  index('design_asset_attempts_job_created_idx').on(table.jobId, table.createdAt),
  index('design_asset_attempts_state_lease_idx').on(table.state, table.leaseExpiresAt),
  check('design_asset_attempts_attempt_no_check', sql`${table.attemptNo} >= 1`),
  check('design_asset_attempts_state_check', sql`${table.state} IN ('QUEUED', 'STAGING', 'SUBMITTING', 'RUNNING', 'VERIFYING', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED', 'OUTCOME_UNKNOWN')`),
  check('design_asset_attempts_spec_digest_check', sql`${table.specDigest} IS NULL OR ${table.specDigest} ~ '^[a-f0-9]{64}$'`),
  check('design_asset_attempts_request_digest_check', sql`${table.requestDigest} IS NULL OR ${table.requestDigest} ~ '^[a-f0-9]{64}$'`),
  check('design_asset_attempts_compiled_spec_json_check', sql`${table.compiledSpecJson} IS NULL OR jsonb_typeof(${table.compiledSpecJson}) = 'object'`),
  check('design_asset_attempts_staged_refs_json_check', sql`${table.stagedRefsJson} IS NULL OR jsonb_typeof(${table.stagedRefsJson}) = 'array'`),
  check('design_asset_attempts_provenance_json_check', sql`${table.provenanceJson} IS NULL OR jsonb_typeof(${table.provenanceJson}) = 'object'`),
]);

export const designAssetVersions = pgTable('design_asset_versions', {
  id: uuid('id').primaryKey(),
  slotId: uuid('slot_id').notNull().references(() => designAssetSlots.id, { onDelete: 'restrict' }),
  attemptId: uuid('attempt_id').notNull().references(() => designAssetAttempts.id, { onDelete: 'restrict' }),
  version: integer('version').notNull(),
  outputKind: varchar('output_kind', { length: 16 }).default('IMAGE').notNull(),
  artifactAssetId: uuid('artifact_asset_id').notNull().references(() => assets.id, { onDelete: 'restrict' }),
  thumbnailAssetId: uuid('thumbnail_asset_id').references(() => assets.id, { onDelete: 'restrict' }),
  reviewState: varchar('review_state', { length: 16 }).default('PENDING').notNull(),
  exportEligible: boolean('export_eligible').default(false).notNull(),
  provenanceJson: jsonObject<Record<string, unknown>>('provenance_json').notNull(),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  unique('design_asset_versions_slot_version_unique').on(table.slotId, table.version),
  unique('design_asset_versions_attempt_kind_unique').on(table.attemptId, table.outputKind),
  index('design_asset_versions_artifact_asset_idx').on(table.artifactAssetId),
  index('design_asset_versions_thumbnail_asset_idx').on(table.thumbnailAssetId),
  check('design_asset_versions_version_check', sql`${table.version} >= 1`),
  check('design_asset_versions_output_kind_check', sql`${table.outputKind} IN ('IMAGE', 'THUMBNAIL')`),
  check('design_asset_versions_review_state_check', sql`${table.reviewState} IN ('PENDING', 'APPROVED', 'REJECTED')`),
  check('design_asset_versions_export_eligible_check', sql`NOT ${table.exportEligible} OR ${table.reviewState} = 'APPROVED'`),
  check('design_asset_versions_provenance_json_check', sql`jsonb_typeof(${table.provenanceJson}) = 'object'`),
]);

export const designReviewEvents = pgTable('design_review_events', {
  id: uuid('id').primaryKey(),
  slotId: uuid('slot_id').notNull().references(() => designAssetSlots.id, { onDelete: 'restrict' }),
  assetVersionId: uuid('asset_version_id').notNull().references(() => designAssetVersions.id, { onDelete: 'restrict' }),
  actorUserId: uuid('actor_user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  decision: varchar('decision', { length: 16 }).notNull(),
  slotRevisionBefore: integer('slot_revision_before').notNull(),
  slotRevisionAfter: integer('slot_revision_after').notNull(),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  index('design_review_events_version_created_idx').on(table.assetVersionId, table.createdAt),
  index('design_review_events_slot_created_idx').on(table.slotId, table.createdAt),
  check('design_review_events_decision_check', sql`${table.decision} IN ('APPROVE', 'REJECT')`),
  check('design_review_events_revision_check', sql`${table.slotRevisionBefore} >= 1 AND ${table.slotRevisionAfter} > ${table.slotRevisionBefore}`),
]);

export const designContentVersions = pgTable('design_content_versions', {
  id: uuid('id').primaryKey(),
  generationId: uuid('generation_id').notNull().references(() => designGenerations.id, { onDelete: 'restrict' }),
  version: integer('version').notNull(),
  source: varchar('source', { length: 16 }).notNull(),
  locale: varchar('locale', { length: 16 }).notNull(),
  platform: varchar('platform', { length: 32 }).notNull(),
  objective: varchar('objective', { length: 32 }).notNull(),
  headline: varchar('headline', { length: 120 }).notNull(),
  caption: varchar('caption', { length: 2200 }).notNull(),
  cta: varchar('cta', { length: 160 }).notNull(),
  hashtagsJson: jsonArray<string>('hashtags_json').notNull(),
  factIdsJson: jsonArray<string>('fact_ids_json').notNull(),
  promptDigest: char('prompt_digest', { length: 64 }),
  invocationEvidenceJson: jsonObject<Record<string, unknown>>('invocation_evidence_json'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  unique('design_content_versions_generation_version_unique').on(table.generationId, table.version),
  check('design_content_versions_version_check', sql`${table.version} >= 1`),
  check('design_content_versions_source_check', sql`${table.source} IN ('MODEL', 'USER')`),
  check('design_content_versions_locale_check', sql`${table.locale} = 'vi-VN'`),
  check('design_content_versions_platform_check', sql`${table.platform} = 'instagram'`),
  check('design_content_versions_objective_check', sql`${table.objective} IN ('awareness', 'consideration')`),
  check('design_content_versions_headline_check', sql`char_length(${table.headline}) BETWEEN 1 AND 120`),
  check('design_content_versions_caption_check', sql`char_length(${table.caption}) BETWEEN 1 AND 2200`),
  check('design_content_versions_cta_check', sql`char_length(${table.cta}) BETWEEN 1 AND 160`),
  check('design_content_versions_hashtags_json_check', sql`jsonb_typeof(${table.hashtagsJson}) = 'array' AND jsonb_array_length(${table.hashtagsJson}) <= 15`),
  check('design_content_versions_fact_ids_json_check', sql`jsonb_typeof(${table.factIdsJson}) = 'array' AND jsonb_array_length(${table.factIdsJson}) <= 24`),
  check('design_content_versions_prompt_digest_check', sql`${table.promptDigest} IS NULL OR ${table.promptDigest} ~ '^[a-f0-9]{64}$'`),
  check('design_content_versions_evidence_json_check', sql`${table.invocationEvidenceJson} IS NULL OR jsonb_typeof(${table.invocationEvidenceJson}) = 'object'`),
  check('design_content_versions_source_fields_check', sql`(${table.source} = 'MODEL' AND ${table.invocationEvidenceJson} IS NOT NULL) OR (${table.source} = 'USER' AND ${table.createdBy} IS NOT NULL)`),
]);

export const designIdempotencyKeys = pgTable('design_idempotency_keys', {
  id: uuid('id').primaryKey(),
  ownerUserId: uuid('owner_user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  operation: varchar('operation', { length: 64 }).notNull(),
  targetId: uuid('target_id').notNull(),
  idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
  requestDigest: char('request_digest', { length: 64 }).notNull(),
  responseStatus: integer('response_status').notNull(),
  responseBody: jsonb('response_body').$type<unknown>().notNull(),
  locationHeader: varchar('location_header', { length: 256 }),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  unique('design_idempotency_keys_scope_unique').on(table.ownerUserId, table.operation, table.targetId, table.idempotencyKey),
  check('design_idempotency_keys_operation_check', sql`char_length(${table.operation}) BETWEEN 1 AND 64`),
  check('design_idempotency_keys_key_check', sql`${table.idempotencyKey} ~ '^[A-Za-z0-9_-]{1,128}$'`),
  check('design_idempotency_keys_digest_check', sql`${table.requestDigest} ~ '^[a-f0-9]{64}$'`),
  check('design_idempotency_keys_status_check', sql`${table.responseStatus} >= 200 AND ${table.responseStatus} < 600`),
]);

export type DesignCampaignRow = InferSelectModel<typeof designCampaigns>;
export type NewDesignCampaignRow = InferInsertModel<typeof designCampaigns>;
export type DesignAnalysisRow = InferSelectModel<typeof designAnalyses>;
export type NewDesignAnalysisRow = InferInsertModel<typeof designAnalyses>;
export type DesignVisualProfileRow = InferSelectModel<typeof designVisualProfiles>;
export type NewDesignVisualProfileRow = InferInsertModel<typeof designVisualProfiles>;
export type DesignPinnedReferenceRow = InferSelectModel<typeof designPinnedReferences>;
export type NewDesignPinnedReferenceRow = InferInsertModel<typeof designPinnedReferences>;
export type DesignGenerationRow = InferSelectModel<typeof designGenerations>;
export type NewDesignGenerationRow = InferInsertModel<typeof designGenerations>;
export type DesignAssetSlotRow = InferSelectModel<typeof designAssetSlots>;
export type NewDesignAssetSlotRow = InferInsertModel<typeof designAssetSlots>;
export type DesignJobRow = InferSelectModel<typeof designJobs>;
export type NewDesignJobRow = InferInsertModel<typeof designJobs>;
export type DesignAssetAttemptRow = InferSelectModel<typeof designAssetAttempts>;
export type NewDesignAssetAttemptRow = InferInsertModel<typeof designAssetAttempts>;
export type DesignAssetVersionRow = InferSelectModel<typeof designAssetVersions>;
export type NewDesignAssetVersionRow = InferInsertModel<typeof designAssetVersions>;
export type DesignReviewEventRow = InferSelectModel<typeof designReviewEvents>;
export type NewDesignReviewEventRow = InferInsertModel<typeof designReviewEvents>;
export type DesignContentVersionRow = InferSelectModel<typeof designContentVersions>;
export type NewDesignContentVersionRow = InferInsertModel<typeof designContentVersions>;
export type DesignIdempotencyKeyRow = InferSelectModel<typeof designIdempotencyKeys>;
export type NewDesignIdempotencyKeyRow = InferInsertModel<typeof designIdempotencyKeys>;
