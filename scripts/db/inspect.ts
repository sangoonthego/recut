import { createDatabaseContext, databaseConfig, describeDatabase } from '../../server/src/shared/database';

const expectedTables = [
  'admin_audit_log', 'ai_connection_audit', 'ai_connection_commands', 'ai_connection_versions',
  'ai_connections', 'ai_job_execution_configs', 'ai_model_catalogs', 'ai_model_selections',
  'ai_model_tests', 'ai_project_configs', 'ai_provider_credential_events', 'ai_provider_credentials',
  'ai_provider_health', 'ai_runs', 'assets', 'control_video_revocations', 'creative_angles',
  'creative_setup_versions', 'design_analyses', 'design_asset_attempts', 'design_asset_slots',
  'design_asset_versions', 'design_campaigns', 'design_content_versions', 'design_generations',
  'design_idempotency_keys', 'design_jobs', 'design_pinned_references', 'design_review_events',
  'design_visual_profiles', 'evidence_items', 'experiments', 'exports', 'intervention_candidates',
  'jobs', 'pattern_embeddings', 'pattern_retrievals', 'patterns', 'product_media',
  'product_profile_versions', 'product_sources', 'products', 'projects', 'renders',
  'script_scenes', 'scripts', 'users', 'variant_validations', 'variants',
].sort();

const config = databaseConfig();
const context = createDatabaseContext(config);
try {
  const version = await context.pool.query<{ version: string }>('select version()');
  const extension = await context.pool.query<{ extversion: string }>("select extversion from pg_extension where extname = 'vector'");
  const tables = await context.pool.query<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name",
  );
  const actualTables = tables.rows.map((row) => row.table_name);
  const extensionTables = ['design_ai_configs', 'design_ai_job_pins', 'design_ai_model_tests'];
  if (actualTables.includes('ai_system_defaults')) extensionTables.push('ai_system_defaults');
  const designAi = extensionTables.some(table => actualTables.includes(table));
  const inventory = designAi ? [...expectedTables, ...extensionTables].sort() : expectedTables;
  if (JSON.stringify(actualTables) !== JSON.stringify(inventory)) {
    throw new Error(`Public table inventory mismatch. Expected ${inventory.join(', ')}, found ${actualTables.join(', ')}.`);
  }
  if (extension.rowCount !== 1) throw new Error('pgvector extension is not installed.');
  console.log(JSON.stringify({
    database: describeDatabase(config.connectionString),
    server: version.rows[0]?.version,
    vector: extension.rows[0]?.extversion,
    businessTableCount: actualTables.length,
    tables: actualTables,
  }, null, 2));
} finally {
  await context.close();
}
