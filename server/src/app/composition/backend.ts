import type { RecutDatabase } from '../../infrastructure/database/client';
import { AdminIdentityService, AdminAuditService, PostgresAdminAuditRepository, AdminUsersService, PostgresAdminUserReader,
  ChangeUserStatus, ChangeUserRole, PostgresAdminUserWriter, AdminStatsService, PostgresAdminStatsReader, GetOverview,
  PostgresAdminOpsReader, AdminJobsService, AdminAiRunsService } from '../../modules/admin';
import type { FoundationRepository } from '../../modules/foundation';
import { ListProjectsUseCase } from '../../modules/foundation/application/use-cases/list-projects';
import { PostgresFoundationRepository } from '../../modules/foundation/adapters/outbound/persistence/postgres-repository';
import { PostgresProductProfileRepository } from '../../shared/persistence/postgresProductProfileRepository';
import { PostgresCreativeSetupRepository } from '../../shared/persistence/postgresCreativeSetupRepository';
import { PostgresCreativeAngleRepository } from '../../shared/persistence/postgresCreativeAngleRepository';
import { ProductProfileApplicationService } from '../../workflows/generate-product-profile/service';
import { CreativeSetupApplicationService } from '../../workflows/creative-setup/service';
import { CreativeAngleApplicationService } from '../../workflows/creative-angle/service';
import { productIntelligenceProvider } from '../../integrations/ai/provider-factory';
import { modelRouteConfigs } from '../../integrations/ai/model-route';
import { QwenProductIntelligenceProvider } from '../../integrations/ai/qwen-product-intelligence';
import { QwenCreativeAngleProvider } from '../../../../ai/providers/creative-angle-qwen';
import { closeUnavailableRun } from '../../shared/persistence/close-unavailable-run';
import { creativeAngleProviderFactory } from '../../integrations/ai/creative-angle';
import type { FastifyAppServices } from '../../fastify-app';
import type { ControlScriptProvider } from '../../../../ai/capabilities/control-script-generation';
import { GeminiControlScriptProvider } from '../../../../ai/providers/control-script-gemini';
import { QwenControlScriptProvider } from '../../../../ai/providers/control-script-qwen';
import { ControlScriptService, PostgresControlScriptRepository, createScriptResultBoundary,
  createFakeScriptProvider, wrapControlScriptProvider, hasActiveScriptWork, type ScriptProvider } from '../../modules/control-script';
import type { GenerationContextService, ProductImageSource } from '../../modules/generation-context';
import { createGenerationContextService, type GenerationImageReader } from './generation-context';

export interface BackgroundWorker {
  jobType: string;
  recoverInterruptedJobs(): Promise<number>;
  processNext(): Promise<boolean>;
}

export interface BackendComposition {
  services: FastifyAppServices;
  workers: readonly BackgroundWorker[];
}

/** In-process, read-only GenerationContextV1 assembly; no public route is registered for it. */
export interface GenerationContextComposition {
  generationContext: GenerationContextService;
}

export interface ComposeBackendOptions {
  readonly controlScript?: { provider?: ControlScriptProvider; timeoutMs?: number };
  readonly images?: ProductImageSource;
  readonly productMedia?: GenerationImageReader;
}

export function createFoundationRepository(database: RecutDatabase): PostgresFoundationRepository {
  return new PostgresFoundationRepository(database);
}

function environmentScriptProvider(env: NodeJS.ProcessEnv): ScriptProvider {
  const selected = env.RECUT_SCRIPT_PROVIDER?.trim().toLowerCase() || 'fake';
  if (selected === 'fake') return createFakeScriptProvider();
  if (selected === 'groq') {
    const apiKey = env.GROQ_API_KEY?.trim();
    if (!apiKey) throw new Error('GROQ_API_KEY is required when RECUT_SCRIPT_PROVIDER=groq.');
    return wrapControlScriptProvider(new QwenControlScriptProvider({ apiKey, transport: 'groq' }));
  }
  if (selected === 'qwen') {
    const apiKey = env.XKIRO_API_KEY?.trim();
    if (!apiKey) throw new Error('XKIRO_API_KEY is required when RECUT_SCRIPT_PROVIDER=qwen.');
    return wrapControlScriptProvider(new QwenControlScriptProvider({ apiKey }));
  }
  if (selected !== 'gemini') throw new Error('RECUT_SCRIPT_PROVIDER must be fake, qwen, groq or gemini.');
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
  options: ComposeBackendOptions = {},
): BackendComposition & GenerationContextComposition {
  const close = (runId: string, latencyMs: number) => closeUnavailableRun(database, runId, latencyMs);
  const products = env.RECUT_AI_PROVIDER?.trim().toLowerCase() === 'auto'
    ? modelRouteConfigs('product', env).map(config => new QwenProductIntelligenceProvider(config)) : [];
  const angles = env.RECUT_ANGLE_PROVIDER?.trim().toLowerCase() === 'auto'
    ? modelRouteConfigs('angle', env).map(config => new QwenCreativeAngleProvider(config)) : [];
  const scripts = !options.controlScript?.provider && env.RECUT_SCRIPT_PROVIDER?.trim().toLowerCase() === 'auto'
    ? modelRouteConfigs('script', env).map(config => wrapControlScriptProvider(new QwenControlScriptProvider(config))) : [];
  const productProfile = new ProductProfileApplicationService(foundation,
    new PostgresProductProfileRepository(database, hasActiveScriptWork), products[0] ?? productIntelligenceProvider(env),
    products.length ? { backups: products.slice(1), close } : undefined);
  const creativeSetup = new CreativeSetupApplicationService(foundation, new PostgresCreativeSetupRepository(database, hasActiveScriptWork));
  const creativeAngle = new CreativeAngleApplicationService(new PostgresCreativeAngleRepository(database, hasActiveScriptWork),
    angles[0] ?? creativeAngleProviderFactory(env), angles.length ? { backups: angles.slice(1), close } : undefined);
  const scriptProvider = options.controlScript?.provider
    ? wrapControlScriptProvider(options.controlScript.provider) : scripts[0] ?? environmentScriptProvider(env);
  const controlScript = new ControlScriptService(new PostgresControlScriptRepository(database),
    scriptProvider, createScriptResultBoundary(), { timeoutMs: options.controlScript?.timeoutMs ?? 120000 },
    scripts.length ? { backups: scripts.slice(1), close } : undefined);
  const userWriter = new PostgresAdminUserWriter(database), auditRepository = new PostgresAdminAuditRepository(database);
  const userReader = new PostgresAdminUserReader(database);
  const statsReader = new PostgresAdminStatsReader(database);
  const opsReader = new PostgresAdminOpsReader(database);
  return {
    services: { productProfile, projectList: new ListProjectsUseCase(foundation), creativeSetup, creativeAngle, controlScript, admin: {
      identity: new AdminIdentityService(), audit: new AdminAuditService(auditRepository),
      users: new AdminUsersService(userReader),
      userWrites: { status: new ChangeUserStatus(userWriter, auditRepository, userReader), role: new ChangeUserRole(userWriter, auditRepository, userReader) },
      stats: new AdminStatsService(statsReader), overview: new GetOverview(statsReader),
      jobs: new AdminJobsService(opsReader), aiRuns: new AdminAiRunsService(opsReader),
    } },
    generationContext: createGenerationContextService(
      { creativeAngle, controlScript },
      { images: options.images, productMedia: options.productMedia },
    ),
    workers: [
      { jobType: 'PRODUCT_PROFILE', recoverInterruptedJobs: () => productProfile.recoverInterruptedJobs(), processNext: () => productProfile.processNext() },
      { jobType: 'CREATIVE_ANGLE', recoverInterruptedJobs: () => creativeAngle.recoverInterruptedJobs(), processNext: () => creativeAngle.processNext() },
      { jobType: 'CONTROL_SCRIPT', recoverInterruptedJobs: () => controlScript.recoverInterruptedJobs(), processNext: () => controlScript.processNext() },
    ],
  };
}
