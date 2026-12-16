import { sql, type InferInsertModel, type InferSelectModel } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  check,
  customType,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

const jsonObject = <T extends Record<string, unknown>>(name: string) => jsonb(name).$type<T>();
const timestampUtc = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });
const vectorUnspecified = customType<{ data: number[]; driverData: string }>({
  dataType: () => 'vector',
  toDriver: (value) => `[${value.join(',')}]`,
  fromDriver: (value) => value.slice(1, -1).split(',').filter(Boolean).map(Number),
});

export const users = pgTable('users', {
  id: uuid('id').primaryKey(),
  email: varchar('email', { length: 255 }).notNull().unique('users_email_unique'),
  fullName: varchar('full_name', { length: 255 }),
  role: varchar('role', { length: 32 }),
  avatarUrl: text('avatar_url'),
  status: varchar('status', { length: 24 }),
  createdAt: timestampUtc('created_at').notNull(),
  updatedAt: timestampUtc('updated_at').notNull(),
}, (table) => [
  check('users_role_check', sql`${table.role} IS NULL OR ${table.role} IN ('marketer', 'reviewer', 'admin')`),
  check('users_status_check', sql`${table.status} IS NULL OR ${table.status} IN ('active', 'disabled')`),
]);

export const adminAuditLog = pgTable('admin_audit_log', {
  id: uuid('id').primaryKey(),
  actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'restrict' }),
  actorKind: varchar('actor_kind', { length: 16 }).notNull(),
  action: varchar('action', { length: 64 }).notNull(),
  targetUserId: uuid('target_user_id').references(() => users.id, { onDelete: 'restrict' }),
  before: jsonb('before').notNull(),
  after: jsonb('after').notNull(),
  reason: text('reason').notNull(),
  requestId: varchar('request_id', { length: 128 }),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  check('admin_audit_log_actor_kind_check', sql`${table.actorKind} IN ('user', 'system')`),
  check('admin_audit_log_action_check', sql`${table.action} IN ('user.status_changed', 'user.role_changed')`),
  check('admin_audit_log_reason_check', sql`char_length(${table.reason}) BETWEEN 10 AND 500`),
  check('admin_audit_log_actor_identity_check', sql`(${table.actorKind} = 'user') = (${table.actorUserId} IS NOT NULL)`),
  index('admin_audit_log_created_at_idx').on(table.createdAt),
  index('admin_audit_log_target_created_idx').on(table.targetUserId, table.createdAt),
]);

export const aiProviderCredentials = pgTable('ai_provider_credentials', {
  provider: varchar('provider', { length: 32 }).primaryKey(),
  ciphertext: bytea('ciphertext').notNull(),
  iv: bytea('iv').notNull(),
  authTag: bytea('auth_tag').notNull(),
  keyVersion: integer('key_version').notNull(),
  last4: varchar('last4', { length: 4 }).notNull(),
  revision: integer('revision').notNull(),
  updatedBy: uuid('updated_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestampUtc('created_at').notNull(),
  updatedAt: timestampUtc('updated_at').notNull(),
}, (table) => [
  check('ai_provider_credentials_provider_check', sql`${table.provider} IN ('xkiro', 'groq', 'openai', 'gemini')`),
  check('ai_provider_credentials_ciphertext_check', sql`octet_length(${table.ciphertext}) > 0`),
  check('ai_provider_credentials_iv_check', sql`octet_length(${table.iv}) = 12`),
  check('ai_provider_credentials_auth_tag_check', sql`octet_length(${table.authTag}) = 16`),
  check('ai_provider_credentials_key_version_check', sql`${table.keyVersion} >= 1`),
  check('ai_provider_credentials_last4_check', sql`char_length(${table.last4}) = 4`),
  check('ai_provider_credentials_revision_check', sql`${table.revision} >= 1`),
]);

export const aiProviderCredentialEvents = pgTable('ai_provider_credential_events', {
  id: uuid('id').primaryKey(),
  provider: varchar('provider', { length: 32 }).notNull(),
  action: varchar('action', { length: 24 }).notNull(),
  actorUserId: uuid('actor_user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  last4Before: varchar('last4_before', { length: 4 }),
  last4After: varchar('last4_after', { length: 4 }),
  verified: boolean('verified').notNull(),
  reason: text('reason'),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  index('ai_provider_credential_events_provider_created_idx').on(table.provider, table.createdAt),
  check('ai_provider_credential_events_provider_check', sql`${table.provider} IN ('xkiro', 'groq', 'openai', 'gemini')`),
  check('ai_provider_credential_events_action_check', sql`${table.action} IN ('key.set', 'key.removed')`),
  check('ai_provider_credential_events_last4_before_check', sql`${table.last4Before} IS NULL OR char_length(${table.last4Before}) = 4`),
  check('ai_provider_credential_events_last4_after_check', sql`${table.last4After} IS NULL OR char_length(${table.last4After}) = 4`),
  check('ai_provider_credential_events_reason_check', sql`${table.reason} IS NULL OR char_length(${table.reason}) BETWEEN 1 AND 500`),
  check('ai_provider_credential_events_set_last4_check', sql`(${table.action} = 'key.set') = (${table.last4After} IS NOT NULL)`),
  check('ai_provider_credential_events_removed_last4_check', sql`${table.action} <> 'key.removed' OR ${table.last4Before} IS NOT NULL`),
]);

export const aiProviderHealth = pgTable('ai_provider_health', {
  provider: varchar('provider', { length: 32 }).primaryKey(),
  state: varchar('state', { length: 24 }).notNull(),
  lastOkAt: timestampUtc('last_ok_at'),
  lastErrorAt: timestampUtc('last_error_at'),
  lastErrorCategory: varchar('last_error_category', { length: 32 }),
  updatedAt: timestampUtc('updated_at').notNull(),
}, (table) => [
  check('ai_provider_health_provider_check', sql`${table.provider} IN ('xkiro', 'groq', 'openai', 'gemini')`),
  check('ai_provider_health_state_check', sql`${table.state} IN ('ok', 'auth_rejected', 'quota_limited', 'upstream_unavailable', 'not_configured')`),
  check('ai_provider_health_error_category_check', sql`${table.lastErrorCategory} IS NULL OR ${table.lastErrorCategory} IN ('auth_rejected', 'quota_limited', 'upstream_unavailable', 'not_configured')`),
  check('ai_provider_health_error_pair_check', sql`(${table.lastErrorAt} IS NULL) = (${table.lastErrorCategory} IS NULL)`),
]);

export const projects = pgTable('projects', {
  id: uuid('id').primaryKey(),
  ownerUserId: uuid('owner_user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
  title: varchar('title', { length: 255 }).notNull(),
  description: text('description'),
  status: varchar('status', { length: 32 }),
  currentStage: varchar('current_stage', { length: 32 }),
  createdAt: timestampUtc('created_at').notNull(),
  updatedAt: timestampUtc('updated_at').notNull(),
}, (table) => [
  unique('projects_owner_idempotency_unique').on(table.ownerUserId, table.idempotencyKey),
  index('projects_owner_user_id_idx').on(table.ownerUserId),
  check('projects_status_check', sql`${table.status} IS NULL OR ${table.status} IN ('DRAFT', 'PRODUCT_READY', 'PROFILE_CONFIRMED', 'SETUP_READY', 'ANGLE_SELECTED', 'SCRIPT_CONFIRMED', 'VARIANTS_READY', 'RENDERED', 'EXPORTED', 'FAILED', 'ARCHIVED')`),
  check('projects_current_stage_check', sql`${table.currentStage} IS NULL OR ${table.currentStage} IN ('1', '2', '3', '4', '5', '6', '7')`),
]);

export const assets = pgTable('assets', {
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'restrict' }),
  uploadedBy: uuid('uploaded_by').references(() => users.id, { onDelete: 'restrict' }),
  assetType: varchar('asset_type', { length: 24 }),
  storageProvider: varchar('storage_provider', { length: 32 }),
  storageKey: text('storage_key').notNull(),
  originalFilename: text('original_filename'),
  mimeType: varchar('mime_type', { length: 128 }).notNull(),
  sizeBytes: bigint('size_bytes', { mode: 'bigint' }).notNull(),
  width: integer('width'),
  height: integer('height'),
  durationMs: integer('duration_ms'),
  checksum: varchar('checksum', { length: 128 }),
  status: varchar('status', { length: 24 }),
  metadata: jsonObject<Record<string, unknown>>('metadata'),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  index('assets_project_id_idx').on(table.projectId),
  check('assets_asset_type_check', sql`${table.assetType} IS NULL OR ${table.assetType} IN ('image', 'video', 'audio', 'thumbnail', 'json', 'export')`),
  check('assets_storage_provider_check', sql`${table.storageProvider} IS NULL OR ${table.storageProvider} IN ('s3', 'gdrive', 'local', 'other')`),
  check('assets_status_check', sql`${table.status} IS NULL OR ${table.status} IN ('pending', 'ready', 'failed', 'deleted')`),
  check('assets_size_bytes_check', sql`${table.sizeBytes} >= 0`),
]);

export const jobs = pgTable('jobs', {
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'restrict' }),
  jobType: varchar('job_type', { length: 64 }).notNull(),
  targetType: varchar('target_type', { length: 64 }),
  targetId: uuid('target_id'),
  status: varchar('status', { length: 32 }).notNull(),
  stage: varchar('stage', { length: 32 }),
  idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
  payload: jsonObject<Record<string, unknown>>('payload'),
  result: jsonObject<Record<string, unknown>>('result'),
  attempt: integer('attempt').default(0).notNull(),
  maxAttempts: integer('max_attempts').default(3).notNull(),
  errorCode: varchar('error_code', { length: 64 }),
  errorMessage: text('error_message'),
  createdAt: timestampUtc('created_at').notNull(),
  updatedAt: timestampUtc('updated_at').notNull(),
  startedAt: timestampUtc('started_at'),
  completedAt: timestampUtc('completed_at'),
}, (table) => [
  unique('jobs_project_type_idempotency_unique').on(table.projectId, table.jobType, table.idempotencyKey),
  index('jobs_project_status_idx').on(table.projectId, table.status),
  index('jobs_status_created_at_idx').on(table.status, table.createdAt),
  check('jobs_status_check', sql`${table.status} IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED')`),
  check('jobs_stage_check', sql`${table.stage} IS NULL OR ${table.stage} IN ('ANALYZING', 'PLANNING', 'GENERATING', 'VALIDATING', 'RENDERING')`),
  check('jobs_attempt_check', sql`${table.attempt} >= 0 AND ${table.maxAttempts} > 0 AND ${table.attempt} <= ${table.maxAttempts}`),
]);

export const aiRuns = pgTable('ai_runs', {
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'restrict' }),
  jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'restrict' }),
  capability: varchar('capability', { length: 64 }),
  provider: varchar('provider', { length: 64 }),
  model: varchar('model', { length: 128 }),
  modelVersion: varchar('model_version', { length: 128 }),
  promptVersion: varchar('prompt_version', { length: 64 }),
  inputSnapshot: jsonObject<Record<string, unknown>>('input_snapshot'),
  outputSnapshot: jsonObject<Record<string, unknown>>('output_snapshot'),
  config: jsonObject<Record<string, unknown>>('config'),
  status: varchar('status', { length: 24 }),
  latencyMs: integer('latency_ms'),
  costMetadata: jsonObject<Record<string, unknown>>('cost_metadata'),
  errorCode: varchar('error_code', { length: 64 }),
  createdAt: timestampUtc('created_at').notNull(),
  completedAt: timestampUtc('completed_at'),
}, (table) => [
  index('ai_runs_project_id_idx').on(table.projectId),
  index('ai_runs_capability_created_at_idx').on(table.capability, table.createdAt),
  check('ai_runs_status_check', sql`${table.status} IS NULL OR ${table.status} IN ('running', 'succeeded', 'failed')`),
  check('ai_runs_latency_ms_check', sql`${table.latencyMs} IS NULL OR ${table.latencyMs} >= 0`),
]);

export const products = pgTable('products', {
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull().unique('products_project_id_unique')
    .references(() => projects.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 255 }),
  brand: varchar('brand', { length: 255 }),
  category: varchar('category', { length: 64 }),
  priceAmount: bigint('price_amount', { mode: 'number' }),
  priceCurrency: char('price_currency', { length: 3 }),
  createdAt: timestampUtc('created_at').notNull(),
  updatedAt: timestampUtc('updated_at').notNull(),
}, (table) => [
  check('products_price_pair_check', sql`(${table.priceAmount} IS NULL) = (${table.priceCurrency} IS NULL)`),
  check('products_price_amount_check', sql`${table.priceAmount} IS NULL OR (${table.priceAmount} >= 0 AND ${table.priceAmount} <= 1000000000000)`),
  check('products_price_currency_check', sql`${table.priceCurrency} IS NULL OR ${table.priceCurrency} ~ '^[A-Z]{3}$'`),
]);

export const productSources = pgTable('product_sources', {
  id: uuid('id').primaryKey(),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'restrict' }),
  sourceType: varchar('source_type', { length: 24 }),
  sourceUrl: text('source_url'),
  rawPayload: jsonObject<Record<string, unknown>>('raw_payload'),
  scrapeStatus: varchar('scrape_status', { length: 24 }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  index('product_sources_product_id_idx').on(table.productId),
  check('product_sources_source_type_check', sql`${table.sourceType} IS NULL OR ${table.sourceType} IN ('url', 'manual', 'upload')`),
]);

export const productMedia = pgTable('product_media', {
  id: uuid('id').primaryKey(),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'restrict' }),
  assetId: uuid('asset_id').notNull().references(() => assets.id, { onDelete: 'restrict' }),
  role: varchar('role', { length: 32 }),
  sortOrder: integer('sort_order').default(0),
  idempotencyKey: varchar('idempotency_key', { length: 128 }),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  unique('product_media_product_asset_unique').on(table.productId, table.assetId),
  unique('product_media_product_idempotency_unique').on(table.productId, table.idempotencyKey),
  // At most one hero per product: the partial unique index is the database backstop for the hero transaction.
  uniqueIndex('product_media_one_hero_per_product_idx').on(table.productId).where(sql`${table.role} = 'hero'`),
  check('product_media_role_check', sql`${table.role} IS NULL OR ${table.role} IN ('hero', 'gallery', 'demo', 'extra_upload')`),
  check('product_media_sort_order_check', sql`${table.sortOrder} IS NULL OR ${table.sortOrder} >= 0`),
  check('product_media_idempotency_key_check', sql`${table.idempotencyKey} IS NULL OR ${table.idempotencyKey} ~ '^[a-zA-Z0-9_-]{1,128}$'`),
]);

export const productProfileVersions = pgTable('product_profile_versions', {
  id: uuid('id').primaryKey(),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'restrict' }),
  versionNo: integer('version_no').notNull(),
  status: varchar('status', { length: 24 }),
  name: varchar('name', { length: 255 }),
  brand: varchar('brand', { length: 255 }),
  category: varchar('category', { length: 64 }),
  description: text('description'),
  benefits: jsonb('benefits').$type<unknown>(),
  usps: jsonb('usps').$type<unknown>(),
  ingredients: jsonb('ingredients').$type<unknown>(),
  claims: jsonb('claims').$type<unknown>(),
  targetAudience: text('target_audience'),
  missingFields: jsonb('missing_fields').$type<unknown>(),
  sourceTrace: jsonObject<Record<string, unknown>>('source_trace'),
  aiRunId: uuid('ai_run_id').references(() => aiRuns.id, { onDelete: 'restrict' }),
  confirmedBy: uuid('confirmed_by').references(() => users.id, { onDelete: 'restrict' }),
  confirmedAt: timestampUtc('confirmed_at'),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  unique('product_profile_versions_product_version_unique').on(table.productId, table.versionNo),
  check('product_profile_versions_version_check', sql`${table.versionNo} > 0`),
  check('product_profile_versions_status_check', sql`${table.status} IS NULL OR ${table.status} IN ('draft', 'approved', 'superseded')`),
]);

export const creativeSetupVersions = pgTable('creative_setup_versions', {
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'restrict' }),
  versionNo: integer('version_no').notNull(),
  platform: varchar('platform', { length: 32 }),
  objective: varchar('objective', { length: 64 }),
  language: varchar('language', { length: 16 }),
  tone: varchar('tone', { length: 64 }),
  durationSec: integer('duration_sec'),
  aspectRatio: varchar('aspect_ratio', { length: 16 }),
  voiceConfig: jsonObject<Record<string, unknown>>('voice_config'),
  brandConstraints: jsonObject<Record<string, unknown>>('brand_constraints'),
  extraConstraints: jsonObject<Record<string, unknown>>('extra_constraints'),
  status: varchar('status', { length: 24 }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  unique('creative_setup_versions_project_version_unique').on(table.projectId, table.versionNo),
  check('creative_setup_versions_version_check', sql`${table.versionNo} > 0`),
  check('creative_setup_versions_duration_check', sql`${table.durationSec} IS NULL OR ${table.durationSec} > 0`),
  check('creative_setup_versions_status_check', sql`${table.status} IS NULL OR ${table.status} IN ('draft', 'approved', 'superseded')`),
]);

export const creativeAngles = pgTable('creative_angles', {
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'restrict' }),
  setupVersionId: uuid('setup_version_id').references(() => creativeSetupVersions.id, { onDelete: 'restrict' }),
  batchNo: integer('batch_no'),
  rankNo: integer('rank_no'),
  name: varchar('name', { length: 255 }),
  description: text('description'),
  rationale: text('rationale'),
  status: varchar('status', { length: 24 }),
  aiRunId: uuid('ai_run_id').references(() => aiRuns.id, { onDelete: 'restrict' }),
  selectedBy: uuid('selected_by').references(() => users.id, { onDelete: 'restrict' }),
  selectedAt: timestampUtc('selected_at'),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  index('creative_angles_project_id_idx').on(table.projectId),
  check('creative_angles_status_check', sql`${table.status} IS NULL OR ${table.status} IN ('candidate', 'selected', 'rejected')`),
  check('creative_angles_rank_check', sql`(${table.batchNo} IS NULL OR ${table.batchNo} >= 0) AND (${table.rankNo} IS NULL OR ${table.rankNo} >= 0)`),
]);

export const scripts = pgTable('scripts', {
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'restrict' }),
  angleId: uuid('angle_id').references(() => creativeAngles.id, { onDelete: 'restrict' }),
  parentScriptId: uuid('parent_script_id'),
  versionNo: integer('version_no').notNull(),
  role: varchar('role', { length: 24 }),
  status: varchar('status', { length: 24 }),
  language: varchar('language', { length: 16 }).notNull(),
  features: jsonb('features').$type<unknown>(),
  claimsUsed: jsonb('claims_used').$type<unknown>(),
  aiRunId: uuid('ai_run_id').references(() => aiRuns.id, { onDelete: 'restrict' }),
  confirmedBy: uuid('confirmed_by').references(() => users.id, { onDelete: 'restrict' }),
  confirmedAt: timestampUtc('confirmed_at'),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  foreignKey({ name: 'scripts_parent_script_id_fk', columns: [table.parentScriptId], foreignColumns: [table.id] }).onDelete('restrict'),
  index('scripts_project_id_idx').on(table.projectId),
  check('scripts_version_check', sql`${table.versionNo} > 0`),
  check('scripts_role_check', sql`${table.role} IS NULL OR ${table.role} IN ('control', 'variant')`),
  check('scripts_status_check', sql`${table.status} IS NULL OR ${table.status} IN ('draft', 'confirmed', 'superseded')`),
]);

export const scriptScenes = pgTable('script_scenes', {
  id: uuid('id').primaryKey(),
  scriptId: uuid('script_id').notNull().references(() => scripts.id, { onDelete: 'restrict' }),
  sortOrder: integer('sort_order').notNull(),
  startMs: integer('start_ms').notNull(),
  endMs: integer('end_ms').notNull(),
  functionalRole: varchar('functional_role', { length: 32 }),
  voiceOver: text('voice_over'),
  textOverlay: text('text_overlay'),
  visualDirection: text('visual_direction'),
  productState: jsonObject<Record<string, unknown>>('product_state'),
  metadata: jsonObject<Record<string, unknown>>('metadata'),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  unique('script_scenes_script_sort_unique').on(table.scriptId, table.sortOrder),
  check('script_scenes_sort_check', sql`${table.sortOrder} >= 0`),
  check('script_scenes_timing_check', sql`${table.startMs} >= 0 AND ${table.endMs} > ${table.startMs}`),
]);

export const patterns = pgTable('patterns', {
  id: uuid('id').primaryKey(),
  category: varchar('category', { length: 64 }),
  objective: varchar('objective', { length: 64 }),
  platform: varchar('platform', { length: 32 }),
  structure: jsonObject<Record<string, unknown>>('structure'),
  summary: text('summary'),
  sourceType: varchar('source_type', { length: 32 }),
  sourceRef: text('source_ref'),
  provenance: jsonObject<Record<string, unknown>>('provenance'),
  performancePrior: jsonObject<Record<string, unknown>>('performance_prior'),
  isActive: boolean('is_active').default(true),
  createdAt: timestampUtc('created_at').notNull(),
});

export const patternEmbeddings = pgTable('pattern_embeddings', {
  id: uuid('id').primaryKey(),
  patternId: uuid('pattern_id').notNull().references(() => patterns.id, { onDelete: 'restrict' }),
  embedding: vectorUnspecified('embedding'),
  embeddingModel: varchar('embedding_model', { length: 128 }).notNull(),
  modelVersion: varchar('model_version', { length: 128 }),
  embeddingDim: integer('embedding_dim').notNull(),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  index('pattern_embeddings_pattern_id_idx').on(table.patternId),
  check('pattern_embeddings_dimension_check', sql`${table.embeddingDim} > 0 AND (${table.embedding} IS NULL OR vector_dims(${table.embedding}) = ${table.embeddingDim})`),
]);

export const patternRetrievals = pgTable('pattern_retrievals', {
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'restrict' }),
  patternId: uuid('pattern_id').notNull().references(() => patterns.id, { onDelete: 'restrict' }),
  aiRunId: uuid('ai_run_id').references(() => aiRuns.id, { onDelete: 'restrict' }),
  queryContext: jsonObject<Record<string, unknown>>('query_context'),
  similarityScore: numeric('similarity_score', { precision: 8, scale: 6 }),
  rerankScore: numeric('rerank_score', { precision: 8, scale: 6 }),
  rankNo: integer('rank_no').notNull(),
  reason: text('reason'),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  index('pattern_retrievals_project_id_idx').on(table.projectId),
  check('pattern_retrievals_rank_check', sql`${table.rankNo} > 0`),
  check('pattern_retrievals_similarity_check', sql`${table.similarityScore} IS NULL OR (${table.similarityScore} >= 0 AND ${table.similarityScore} <= 1)`),
  check('pattern_retrievals_rerank_check', sql`${table.rerankScore} IS NULL OR (${table.rerankScore} >= 0 AND ${table.rerankScore} <= 1)`),
]);

export const interventionCandidates = pgTable('intervention_candidates', {
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'restrict' }),
  controlScriptId: uuid('control_script_id').notNull().references(() => scripts.id, { onDelete: 'restrict' }),
  batchNo: integer('batch_no'),
  rankNo: integer('rank_no'),
  interventionType: varchar('intervention_type', { length: 64 }),
  target: varchar('target', { length: 64 }),
  currentValue: jsonb('current_value').$type<unknown>(),
  proposedValue: jsonb('proposed_value').$type<unknown>(),
  observation: text('observation'),
  hypothesis: text('hypothesis'),
  confidence: numeric('confidence', { precision: 5, scale: 4 }),
  status: varchar('status', { length: 24 }),
  aiRunId: uuid('ai_run_id').references(() => aiRuns.id, { onDelete: 'restrict' }),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  index('intervention_candidates_project_id_idx').on(table.projectId),
  check('intervention_candidates_rank_check', sql`(${table.batchNo} IS NULL OR ${table.batchNo} >= 0) AND (${table.rankNo} IS NULL OR ${table.rankNo} >= 0)`),
  check('intervention_candidates_confidence_check', sql`${table.confidence} IS NULL OR (${table.confidence} >= 0 AND ${table.confidence} <= 1)`),
  check('intervention_candidates_status_check', sql`${table.status} IS NULL OR ${table.status} IN ('candidate', 'selected', 'rejected')`),
]);

export const evidenceItems = pgTable('evidence_items', {
  id: uuid('id').primaryKey(),
  interventionCandidateId: uuid('intervention_candidate_id').notNull()
    .references(() => interventionCandidates.id, { onDelete: 'restrict' }),
  evidenceType: varchar('evidence_type', { length: 32 }),
  content: text('content').notNull(),
  sourceType: varchar('source_type', { length: 32 }),
  sourceRef: text('source_ref'),
  weight: numeric('weight', { precision: 5, scale: 4 }),
  metadata: jsonObject<Record<string, unknown>>('metadata'),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  index('evidence_items_intervention_candidate_id_idx').on(table.interventionCandidateId),
  check('evidence_items_type_check', sql`${table.evidenceType} IS NULL OR ${table.evidenceType} IN ('observation', 'reference', 'performance_prior', 'rule')`),
  check('evidence_items_weight_check', sql`${table.weight} IS NULL OR (${table.weight} >= 0 AND ${table.weight} <= 1)`),
]);

export const experiments = pgTable('experiments', {
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'restrict' }),
  controlScriptId: uuid('control_script_id').notNull().references(() => scripts.id, { onDelete: 'restrict' }),
  interventionCandidateId: uuid('intervention_candidate_id').notNull()
    .references(() => interventionCandidates.id, { onDelete: 'restrict' }),
  hypothesis: text('hypothesis').notNull(),
  changedVariable: varchar('changed_variable', { length: 64 }).notNull(),
  changedFrom: jsonb('changed_from').$type<unknown>().notNull(),
  changedTo: jsonb('changed_to').$type<unknown>().notNull(),
  lockedVariables: jsonb('locked_variables').$type<unknown>().notNull(),
  status: varchar('status', { length: 24 }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestampUtc('created_at').notNull(),
  updatedAt: timestampUtc('updated_at').notNull(),
}, (table) => [
  index('experiments_project_id_idx').on(table.projectId),
  check('experiments_status_check', sql`${table.status} IS NULL OR ${table.status} IN ('draft', 'generating', 'ready', 'invalid', 'archived')`),
]);

export const variants = pgTable('variants', {
  id: uuid('id').primaryKey(),
  experimentId: uuid('experiment_id').notNull().references(() => experiments.id, { onDelete: 'restrict' }),
  parentVariantId: uuid('parent_variant_id'),
  label: varchar('label', { length: 16 }),
  kind: varchar('kind', { length: 24 }),
  versionNo: integer('version_no').notNull(),
  status: varchar('status', { length: 24 }),
  scriptId: uuid('script_id').references(() => scripts.id, { onDelete: 'restrict' }),
  changeSpec: jsonObject<Record<string, unknown>>('change_spec'),
  lockedSnapshot: jsonObject<Record<string, unknown>>('locked_snapshot'),
  aiRunId: uuid('ai_run_id').references(() => aiRuns.id, { onDelete: 'restrict' }),
  regenerateNote: text('regenerate_note'),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  foreignKey({ name: 'variants_parent_variant_id_fk', columns: [table.parentVariantId], foreignColumns: [table.id] }).onDelete('restrict'),
  unique('variants_experiment_label_version_unique').on(table.experimentId, table.label, table.versionNo),
  index('variants_experiment_id_idx').on(table.experimentId),
  check('variants_version_check', sql`${table.versionNo} > 0`),
  check('variants_kind_check', sql`${table.kind} IS NULL OR ${table.kind} IN ('control', 'treatment')`),
  check('variants_status_check', sql`${table.status} IS NULL OR ${table.status} IN ('active', 'superseded', 'invalid', 'generating')`),
]);

export const variantValidations = pgTable('variant_validations', {
  id: uuid('id').primaryKey(),
  variantId: uuid('variant_id').notNull().references(() => variants.id, { onDelete: 'restrict' }),
  status: varchar('status', { length: 16 }),
  changedVariableValid: boolean('changed_variable_valid').notNull(),
  lockedVariablesValid: boolean('locked_variables_valid').notNull(),
  brandConstraintsValid: boolean('brand_constraints_valid').notNull(),
  technicalValid: boolean('technical_valid').notNull(),
  details: jsonObject<Record<string, unknown>>('details'),
  aiRunId: uuid('ai_run_id').references(() => aiRuns.id, { onDelete: 'restrict' }),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  index('variant_validations_variant_id_idx').on(table.variantId),
  check('variant_validations_status_check', sql`${table.status} IS NULL OR ${table.status} IN ('pass', 'warning', 'fail')`),
]);

export const renders = pgTable('renders', {
  id: uuid('id').primaryKey(),
  variantId: uuid('variant_id').notNull().references(() => variants.id, { onDelete: 'restrict' }),
  jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'restrict' }),
  status: varchar('status', { length: 24 }),
  assetId: uuid('asset_id').references(() => assets.id, { onDelete: 'restrict' }),
  thumbnailAssetId: uuid('thumbnail_asset_id').references(() => assets.id, { onDelete: 'restrict' }),
  durationMs: integer('duration_ms'),
  aspectRatio: varchar('aspect_ratio', { length: 16 }),
  renderConfig: jsonObject<Record<string, unknown>>('render_config'),
  errorCode: varchar('error_code', { length: 64 }),
  errorMessage: text('error_message'),
  createdAt: timestampUtc('created_at').notNull(),
  updatedAt: timestampUtc('updated_at').notNull(),
}, (table) => [
  index('renders_variant_id_idx').on(table.variantId),
  check('renders_status_check', sql`${table.status} IS NULL OR ${table.status} IN ('queued', 'running', 'ready', 'failed')`),
  check('renders_duration_check', sql`${table.durationMs} IS NULL OR ${table.durationMs} >= 0`),
]);

export const exportsTable = pgTable('exports', {
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'restrict' }),
  experimentId: uuid('experiment_id').references(() => experiments.id, { onDelete: 'restrict' }),
  kind: varchar('kind', { length: 32 }),
  assetId: uuid('asset_id').references(() => assets.id, { onDelete: 'restrict' }),
  metadata: jsonObject<Record<string, unknown>>('metadata'),
  targetPlatform: varchar('target_platform', { length: 32 }),
  status: varchar('status', { length: 24 }),
  expiresAt: timestampUtc('expires_at'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestampUtc('created_at').notNull(),
}, (table) => [
  index('exports_project_id_idx').on(table.projectId),
  check('exports_kind_check', sql`${table.kind} IS NULL OR ${table.kind} IN ('creative_pack', 'experiment_pack')`),
  check('exports_status_check', sql`${table.status} IS NULL OR ${table.status} IN ('preparing', 'ready', 'failed', 'expired')`),
]);

// Persistence-only types. Public API and domain DTOs must be mapped explicitly.
export type ProductRow = InferSelectModel<typeof products>;
export type NewProductRow = InferInsertModel<typeof products>;
export type ProductSourceRow = InferSelectModel<typeof productSources>;
export type NewProductSourceRow = InferInsertModel<typeof productSources>;
export type ProductProfileVersionRow = InferSelectModel<typeof productProfileVersions>;
export type NewProductProfileVersionRow = InferInsertModel<typeof productProfileVersions>;
export type JobRow = InferSelectModel<typeof jobs>;
export type NewJobRow = InferInsertModel<typeof jobs>;
export type AiRunRow = InferSelectModel<typeof aiRuns>;
export type NewAiRunRow = InferInsertModel<typeof aiRuns>;

// AIC-CONTRACT-02 approved additive physical mappings; old definitions unchanged.
export const aiConnections = pgTable("ai_connections", {
  id: uuid("id").notNull().primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestampUtc("created_at").notNull(),
}, table => [
  check("ai_connections_check_1", sql.raw("length(btrim(\"name\")) BETWEEN 1 AND 100")),
  foreignKey({ name: "ai_connections_fk_1", columns: [table.createdBy], foreignColumns: [users.id] }).onDelete('restrict'),
  index("ai_connections_idx_1").on(table.createdAt, table.id),
]);

export const aiConnectionVersions = pgTable("ai_connection_versions", {
  id: uuid("id").notNull().primaryKey(),
  connectionId: uuid("connection_id").notNull(),
  revision: integer("revision").notNull(),
  baseUrl: varchar("base_url", { length: 2048 }).notNull(),
  protocol: varchar("protocol", { length: 32 }).notNull(),
  ciphertext: bytea("ciphertext").notNull(),
  iv: bytea("iv").notNull(),
  authTag: bytea("auth_tag").notNull(),
  keyVersion: integer("key_version").notNull(),
  last4: varchar("last4", { length: 4 }).notNull(),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestampUtc("created_at").notNull(),
}, table => [
  check("ai_connection_versions_check_1", sql.raw("\"revision\" > 0")),
  check("ai_connection_versions_check_2", sql.raw("\"protocol\" IN ('openai_chat_completions', 'openai_responses')")),
  check("ai_connection_versions_check_3", sql.raw("\"key_version\" > 0")),
  check("ai_connection_versions_check_4", sql.raw("octet_length(\"iv\") = 12")),
  check("ai_connection_versions_check_5", sql.raw("octet_length(\"auth_tag\") = 16")),
  check("ai_connection_versions_check_6", sql.raw("octet_length(\"ciphertext\") BETWEEN 8 AND 512")),
  check("ai_connection_versions_check_7", sql.raw("length(\"last4\") = 4")),
  check("ai_connection_versions_check_8", sql.raw("\"base_url\" LIKE 'https://%'")),
  unique("ai_connection_versions_unique_1").on(table.connectionId, table.revision),
  foreignKey({ name: "ai_connection_versions_fk_1", columns: [table.connectionId], foreignColumns: [aiConnections.id] }).onDelete('restrict'),
  foreignKey({ name: "ai_connection_versions_fk_2", columns: [table.createdBy], foreignColumns: [users.id] }).onDelete('restrict'),
  index("ai_connection_versions_idx_1").on(table.connectionId, table.createdAt, table.id),
]);

export const aiModelCatalogs = pgTable("ai_model_catalogs", {
  id: uuid("id").notNull().primaryKey(),
  connectionVersionId: uuid("connection_version_id").notNull(),
  result: varchar("result", { length: 32 }).notNull(),
  models: jsonb("models").notNull(),
  fetchedAt: timestampUtc("fetched_at").notNull(),
}, table => [
  check("ai_model_catalogs_check_1", sql.raw("\"result\" IN ('ok','auth_rejected','quota_limited','upstream_unavailable','upstream_invalid','timeout','endpoint_blocked')")),
  check("ai_model_catalogs_check_2", sql.raw("jsonb_typeof(\"models\") = 'array'")),
  check("ai_model_catalogs_check_3", sql.raw("jsonb_array_length(\"models\") <= 500")),
  check("ai_model_catalogs_check_4", sql.raw("\"result\" = 'ok' OR \"models\" = '[]'::jsonb")),
  unique("ai_model_catalogs_unique_1").on(table.id, table.connectionVersionId),
  foreignKey({ name: "ai_model_catalogs_fk_1", columns: [table.connectionVersionId], foreignColumns: [aiConnectionVersions.id] }).onDelete('restrict'),
  index("ai_model_catalogs_idx_1").on(table.connectionVersionId, table.fetchedAt, table.id),
]);

export const aiModelSelections = pgTable("ai_model_selections", {
  id: uuid("id").notNull().primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  connectionVersionId: uuid("connection_version_id").notNull(),
  catalogId: uuid("catalog_id").notNull(),
  modelId: varchar("model_id", { length: 200 }).notNull(),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestampUtc("created_at").notNull(),
}, table => [
  check("ai_model_selections_check_1", sql.raw("length(btrim(\"name\")) BETWEEN 1 AND 100")),
  check("ai_model_selections_check_2", sql.raw("length(\"model_id\") BETWEEN 1 AND 200")),
  unique("ai_model_selections_unique_1").on(table.id, table.connectionVersionId, table.modelId),
  foreignKey({ name: "ai_model_selections_fk_1", columns: [table.connectionVersionId], foreignColumns: [aiConnectionVersions.id] }).onDelete('restrict'),
  foreignKey({ name: "ai_model_selections_fk_2", columns: [table.catalogId,table.connectionVersionId], foreignColumns: [aiModelCatalogs.id,aiModelCatalogs.connectionVersionId] }).onDelete('restrict'),
  foreignKey({ name: "ai_model_selections_fk_3", columns: [table.createdBy], foreignColumns: [users.id] }).onDelete('restrict'),
  index("ai_model_selections_idx_1").on(table.createdAt, table.id),
]);

export const aiModelTests = pgTable("ai_model_tests", {
  id: uuid("id").notNull().primaryKey(),
  selectionId: uuid("selection_id").notNull(),
  mode: varchar("mode", { length: 16 }).notNull(),
  capability: varchar("capability", { length: 32 }),
  result: varchar("result", { length: 32 }).notNull(),
  adapterVersion: varchar("adapter_version", { length: 100 }).notNull(),
  maxOutputTokens: integer("max_output_tokens").notNull(),
  testedAt: timestampUtc("tested_at").notNull(),
}, table => [
  check("ai_model_tests_check_1", sql.raw("(\"mode\" = 'smoke' AND \"capability\" IS NULL) OR (\"mode\" = 'capability' AND \"capability\" IS NOT NULL AND \"capability\" IN ('product_profile', 'creative_angle', 'control_script'))")),
  check("ai_model_tests_check_2", sql.raw("\"result\" IN ('ok','auth_rejected','quota_limited','upstream_unavailable','timeout','endpoint_blocked','protocol_unsupported','output_invalid')")),
  check("ai_model_tests_check_3", sql.raw("\"max_output_tokens\" BETWEEN 128 AND 4096")),
  foreignKey({ name: "ai_model_tests_fk_1", columns: [table.selectionId], foreignColumns: [aiModelSelections.id] }).onDelete('restrict'),
  index("ai_model_tests_idx_1").on(table.selectionId, table.testedAt, table.id),
]);

export const aiProjectConfigs = pgTable("ai_project_configs", {
  id: uuid("id").notNull().primaryKey(),
  projectId: uuid("project_id").notNull(),
  revision: integer("revision").notNull(),
  productProfileSelectionId: uuid("product_profile_selection_id"),
  creativeAngleSelectionId: uuid("creative_angle_selection_id"),
  controlScriptSelectionId: uuid("control_script_selection_id"),
  updatedBy: uuid("updated_by").notNull(),
  createdAt: timestampUtc("created_at").notNull(),
}, table => [
  check("ai_project_configs_check_1", sql.raw("\"revision\" > 0")),
  unique("ai_project_configs_unique_1").on(table.projectId, table.revision),
  unique("ai_project_configs_unique_2").on(table.id, table.projectId),
  foreignKey({ name: "ai_project_configs_fk_1", columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
  foreignKey({ name: "ai_project_configs_fk_2", columns: [table.productProfileSelectionId], foreignColumns: [aiModelSelections.id] }).onDelete('restrict'),
  foreignKey({ name: "ai_project_configs_fk_3", columns: [table.creativeAngleSelectionId], foreignColumns: [aiModelSelections.id] }).onDelete('restrict'),
  foreignKey({ name: "ai_project_configs_fk_4", columns: [table.controlScriptSelectionId], foreignColumns: [aiModelSelections.id] }).onDelete('restrict'),
  foreignKey({ name: "ai_project_configs_fk_5", columns: [table.updatedBy], foreignColumns: [users.id] }).onDelete('restrict'),
]);

export const aiJobExecutionConfigs = pgTable("ai_job_execution_configs", {
  jobId: uuid("job_id").notNull().primaryKey(),
  projectId: uuid("project_id").notNull(),
  configId: uuid("config_id").notNull(),
  capability: varchar("capability", { length: 32 }).notNull(),
  selectionId: uuid("selection_id").notNull(),
  connectionVersionId: uuid("connection_version_id").notNull(),
  modelId: varchar("model_id", { length: 200 }).notNull(),
  protocol: varchar("protocol", { length: 32 }).notNull(),
  baseUrl: varchar("base_url", { length: 2048 }).notNull(),
  adapterVersion: varchar("adapter_version", { length: 100 }).notNull(),
  createdAt: timestampUtc("created_at").notNull(),
}, table => [
  check("ai_job_execution_configs_check_1", sql.raw("\"capability\" IN ('product_profile', 'creative_angle', 'control_script')")),
  check("ai_job_execution_configs_check_2", sql.raw("\"protocol\" IN ('openai_chat_completions', 'openai_responses')")),
  foreignKey({ name: "ai_job_execution_configs_fk_1", columns: [table.jobId], foreignColumns: [jobs.id] }).onDelete('restrict'),
  foreignKey({ name: "ai_job_execution_configs_fk_2", columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
  foreignKey({ name: "ai_job_execution_configs_fk_3", columns: [table.configId,table.projectId], foreignColumns: [aiProjectConfigs.id,aiProjectConfigs.projectId] }).onDelete('restrict'),
  foreignKey({ name: "ai_job_execution_configs_fk_4", columns: [table.selectionId,table.connectionVersionId,table.modelId], foreignColumns: [aiModelSelections.id,aiModelSelections.connectionVersionId,aiModelSelections.modelId] }).onDelete('restrict'),
]);

export const aiConnectionCommands = pgTable("ai_connection_commands", {
  id: uuid("id").notNull().primaryKey(),
  actorId: uuid("actor_id").notNull(),
  operation: varchar("operation", { length: 64 }).notNull(),
  resource: varchar("resource", { length: 128 }).notNull(),
  requestKey: varchar("request_key", { length: 128 }).notNull(),
  requestDigest: varchar("request_digest", { length: 64 }).notNull(),
  state: varchar("state", { length: 16 }).notNull(),
  connectionVersionId: uuid("connection_version_id"),
  response: jsonb("response"),
  responseStatus: integer("response_status"),
  reservedAt: timestampUtc("reserved_at").notNull(),
  outboundStartedAt: timestampUtc("outbound_started_at"),
  finishedAt: timestampUtc("finished_at"),
  expiresAt: timestampUtc("expires_at").notNull(),
}, table => [
  check("ai_connection_commands_check_1", sql.raw("\"state\" IN ('pending','completed','in_doubt')")),
  check("ai_connection_commands_check_2", sql.raw("\"request_digest\" ~ '^[a-f0-9]{64}$'")),
  check("ai_connection_commands_check_3", sql.raw("length(\"request_key\") BETWEEN 8 AND 128")),
  check("ai_connection_commands_check_4", sql.raw("\"expires_at\" > \"reserved_at\"")),
  check("ai_connection_commands_check_5", sql.raw("(\"state\" = 'completed' AND \"response\" IS NOT NULL AND \"response_status\" IS NOT NULL AND \"response_status\" BETWEEN 200 AND 599 AND \"finished_at\" IS NOT NULL) OR (\"state\" IN ('pending','in_doubt') AND \"response\" IS NULL AND \"response_status\" IS NULL)")),
  unique("ai_connection_commands_unique_1").on(table.actorId, table.operation, table.resource, table.requestKey),
  foreignKey({ name: "ai_connection_commands_fk_1", columns: [table.actorId], foreignColumns: [users.id] }).onDelete('restrict'),
  foreignKey({ name: "ai_connection_commands_fk_2", columns: [table.connectionVersionId], foreignColumns: [aiConnectionVersions.id] }).onDelete('restrict'),
  index("ai_connection_commands_idx_1").on(table.actorId, table.reservedAt),
  index("ai_connection_commands_idx_2").on(table.connectionVersionId, table.reservedAt),
]);

export const aiConnectionAudit = pgTable("ai_connection_audit", {
  id: uuid("id").notNull().primaryKey(),
  actorId: uuid("actor_id").notNull(),
  action: varchar("action", { length: 64 }).notNull(),
  resourceId: uuid("resource_id").notNull(),
  reason: varchar("reason", { length: 500 }).notNull(),
  metadata: jsonb("metadata").notNull(),
  createdAt: timestampUtc("created_at").notNull(),
}, table => [
  check("ai_connection_audit_check_1", sql.raw("\"action\" IN ('connection.created','connection.version_created','model.selected','project.config_applied')")),
  check("ai_connection_audit_check_2", sql.raw("length(btrim(\"reason\")) BETWEEN 10 AND 500")),
  check("ai_connection_audit_check_3", sql.raw("jsonb_typeof(\"metadata\") = 'object'")),
  foreignKey({ name: "ai_connection_audit_fk_1", columns: [table.actorId], foreignColumns: [users.id] }).onDelete('restrict'),
  index("ai_connection_audit_idx_1").on(table.createdAt, table.id),
]);
