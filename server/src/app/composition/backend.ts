import type { RecutDatabase } from '../../infrastructure/database/client';
import { AdminIdentityService, AdminAuditService, PostgresAdminAuditRepository, AdminUsersService, PostgresAdminUserReader,
  ChangeUserStatus, ChangeUserRole, PostgresAdminUserWriter, AdminStatsService, PostgresAdminStatsReader, GetOverview,
  PostgresAdminOpsReader, AdminJobsService, AdminAiRunsService } from '../../modules/admin';
import type { FoundationRepository } from '../../modules/foundation';
import { PostgresFoundationRepository } from '../../modules/foundation/adapters/outbound/persistence/postgres-repository';
import { PostgresProductProfileRepository } from '../../shared/persistence/postgresProductProfileRepository';
import { PostgresCreativeSetupRepository } from '../../shared/persistence/postgresCreativeSetupRepository';
import { PostgresCreativeAngleRepository } from '../../shared/persistence/postgresCreativeAngleRepository';
import { ProductProfileApplicationService } from '../../workflows/generate-product-profile/service';
import { CreativeSetupApplicationService } from '../../workflows/creative-setup/service';
import { CreativeAngleApplicationService } from '../../workflows/creative-angle/service';
import { productIntelligenceProvider } from '../../integrations/ai/provider-factory';
import { FakeCreativeAngleProvider } from '../../integrations/ai/creative-angle';
import type { FastifyAppServices } from '../../fastify-app';
import type { ControlScriptProvider } from '../../../../ai/capabilities/control-script-generation';
import { GeminiControlScriptProvider } from '../../../../ai/providers/control-script-gemini';
import { ControlScriptService, PostgresControlScriptRepository, createScriptResultBoundary,
  createFakeScriptProvider, wrapControlScriptProvider, hasActiveScriptWork, type ScriptProvider } from '../../modules/control-script';

export interface BackgroundWorker {
  jobType: string;
  recoverInterruptedJobs(): Promise<number>;
  processNext(): Promise<boolean>;
}

export interface BackendComposition {
  services: FastifyAppServices;
  workers: readonly BackgroundWorker[];
}

export function createFoundationRepository(database: RecutDatabase): PostgresFoundationRepository {
  return new PostgresFoundationRepository(database);
}

function environmentScriptProvider(env: NodeJS.ProcessEnv): ScriptProvider {
  const selected = env.RECUT_SCRIPT_PROVIDER?.trim().toLowerCase() || 'fake';
  if (selected === 'fake') return createFakeScriptProvider();
  if (selected !== 'gemini') throw new Error('RECUT_SCRIPT_PROVIDER must be fake or gemini.');
  const apiKey = env.GEMINI_API_KEY?.trim();
  const model = env.RECUT_GEMINI_MODEL?.trim();
  const outputMode = env.RECUT_GEMINI_OUTPUT_MODE?.trim().toLowerCase() || 'prompt';
  if (!apiKey) throw new Error('GEMINI_API_KEY is required when RECUT_SCRIPT_PROVIDER=gemini.');
  if (!model) throw new Error('RECUT_GEMINI_MODEL is required when RECUT_SCRIPT_PROVIDER=gemini.');
  if (outputMode !== 'schema' && outputMode !== 'prompt')
    throw new Error('RECUT_GEMINI_OUTPUT_MODE must be schema or prompt.');
  return wrapControlScriptProvider(new GeminiControlScriptProvider({ apiKey, model, outputMode }));
}

/** Construct dependencies only. No queries, seed, recovery, worker or listener. */
export function composeBackend(
  database: RecutDatabase,
  foundation: FoundationRepository,
  env: NodeJS.ProcessEnv = process.env,
  options: { controlScript?: { provider?: ControlScriptProvider; timeoutMs?: number } } = {},
): BackendComposition {
  const productProfile = new ProductProfileApplicationService(foundation,
    new PostgresProductProfileRepository(database, hasActiveScriptWork), productIntelligenceProvider(env));
  const creativeSetup = new CreativeSetupApplicationService(foundation, new PostgresCreativeSetupRepository(database, hasActiveScriptWork));
  // Preserve the current Angle fake-only activation boundary.
  const creativeAngle = new CreativeAngleApplicationService(new PostgresCreativeAngleRepository(database, hasActiveScriptWork), new FakeCreativeAngleProvider());
  const scriptProvider = options.controlScript?.provider
    ? wrapControlScriptProvider(options.controlScript.provider) : environmentScriptProvider(env);
  const controlScript = new ControlScriptService(new PostgresControlScriptRepository(database),
    scriptProvider, createScriptResultBoundary(), { timeoutMs: options.controlScript?.timeoutMs ?? 120000 });
  const userWriter = new PostgresAdminUserWriter(database), auditRepository = new PostgresAdminAuditRepository(database);
  const userReader = new PostgresAdminUserReader(database);
  const statsReader = new PostgresAdminStatsReader(database);
  const opsReader = new PostgresAdminOpsReader(database);
  return {
    services: { productProfile, creativeSetup, creativeAngle, controlScript, admin: {
      identity: new AdminIdentityService(), audit: new AdminAuditService(auditRepository),
      users: new AdminUsersService(userReader),
      userWrites: { status: new ChangeUserStatus(userWriter, auditRepository, userReader), role: new ChangeUserRole(userWriter, auditRepository, userReader) },
      stats: new AdminStatsService(statsReader), overview: new GetOverview(statsReader),
      jobs: new AdminJobsService(opsReader), aiRuns: new AdminAiRunsService(opsReader),
    } },
    workers: [
      { jobType: 'PRODUCT_PROFILE', recoverInterruptedJobs: () => productProfile.recoverInterruptedJobs(), processNext: () => productProfile.processNext() },
      { jobType: 'CREATIVE_ANGLE', recoverInterruptedJobs: () => creativeAngle.recoverInterruptedJobs(), processNext: () => creativeAngle.processNext() },
      { jobType: 'CONTROL_SCRIPT', recoverInterruptedJobs: () => controlScript.recoverInterruptedJobs(), processNext: () => controlScript.processNext() },
    ],
  };
}
