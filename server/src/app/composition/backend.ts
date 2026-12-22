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
import type { ProductIntelligenceProvider } from '../../integrations/ai/product-intelligence';
import type { CreativeAngleProvider } from '../../integrations/ai/creative-angle';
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
import {
  AesGcmCredentialCipher,
  AiProviderAdminService,
  CredentialService,
  HttpKeyProbe,
  PostgresCredentialStore,
  PostgresProviderHealthReader,
  PostgresProviderHealthRecorder,
  ProviderKeyResolver,
  SlidingWindowRateLimiter,
  loadCredentialMasterKey,
  resolveProviderUsage,
} from '../../modules/ai-credentials';
import {
  createAngleProviderSource,
  createProductProviderSource,
  createScriptProviderSource,
} from '../../integrations/ai/provider-sources';
import type { GenerationContextService, ProductImageSource } from '../../modules/generation-context';
import { createGenerationContextService, type GenerationImageReader } from './generation-context';
import type { MediaBlobStore } from '../../modules/product-media';
import {
  CampaignWorkspaceService,
  DesignAiBaselineAdapter,
  PostgresCampaignWorkspaceRepository,
  DesignAiDigestCache,
  loadDesignRuntimeConfig,
} from '../../modules/design-generation';
import { withManagedDesign } from './managed-design-ai';
import { composeDesignGenerationCandidate } from './design-generation-candidate';
import { AiConnectionsService, EncryptedConnectionCipher, PostgresConnectionStore, PostgresConnectionUnit,
  SafeEndpointTransport, normalizeEndpoint, ManagedModelRunner, guardDisabledManagedExecution, type Capability, type ConnectionTransport } from '../../modules/ai-connections';
import { fixedProviderSource, isProviderSource, type ProviderSource } from '../../shared/kernel/provider-source';

export interface BackgroundWorker {
  jobType: string;
  recoverInterruptedJobs(): Promise<number>;
  processNext(): Promise<boolean>;
}

export interface BackendComposition {
  services: FastifyAppServices;
  workers: readonly BackgroundWorker[];
  readonly aiCredentials?: {
    readonly service: CredentialService;
    readonly resolver: ProviderKeyResolver;
  };
}

/** In-process, read-only GenerationContextV1 assembly; no public route is registered for it. */
export interface GenerationContextComposition {
  generationContext: GenerationContextService;
}

export interface ComposeBackendOptions {
  readonly managedAi?: { transport?: ConnectionTransport };
  readonly controlScript?: { provider?: ControlScriptProvider; timeoutMs?: number };
  readonly images?: ProductImageSource;
  readonly productMedia?: GenerationImageReader;
  readonly designGeneration?: {
    readonly blobStore?: MediaBlobStore;
    readonly blobProvider?: string;
    readonly storageEnvironment?: string;
  };
  readonly aiProviders?: {
    readonly fetch?: typeof globalThis.fetch;
    readonly ttlMs?: number;
    readonly testRateLimit?: { readonly max: number; readonly windowMs: number };
    readonly clock?: () => Date;
  };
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
  const masterKey = loadCredentialMasterKey(env.RECUT_CREDENTIAL_KEY);
  const managedEnabled = env.RECUT_MANAGED_AI_ENABLED === 'true';
  if (managedEnabled && !masterKey) throw new Error('RECUT_MANAGED_AI_ENABLED requires RECUT_CREDENTIAL_KEY.');
  const managedTransport = options.managedAi?.transport ?? new SafeEndpointTransport();
  const managedRunner = new ManagedModelRunner(managedTransport);
  const designExecutionEnabled = env.RECUT_MANAGED_DESIGN_AI_ENABLED === 'true';
  if (designExecutionEnabled && !managedEnabled) throw new Error('Managed Design requires managed AI connections.');
  const connections = new AiConnectionsService(new PostgresConnectionStore(database),
    managedEnabled && masterKey ? new EncryptedConnectionCipher(masterKey) : null, managedTransport, managedRunner,
    normalizeEndpoint, options.aiProviders?.clock, designExecutionEnabled);
  const managed = managedEnabled ? connections : undefined;
  type Tx = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];
  const pin = (capability: Capability) => managed
    ? (tx: Tx, jobId: string, projectId: string) => managed.pin(new PostgresConnectionUnit(tx), jobId, projectId, capability)
    : (tx: Tx, _jobId: string, projectId: string) => guardDisabledManagedExecution(tx,{projectId,capability});
  const source = <T extends { descriptor: { simulated: boolean } }>(legacy: T | ProviderSource<T>,
    factory: (resolved: NonNullable<Awaited<ReturnType<AiConnectionsService['execution']>>>) => T, backups?: T[]): T | ProviderSource<T> => {
    const base = isProviderSource(legacy) ? legacy : fixedProviderSource(legacy,backups);
    return { simulated: base.simulated,
      simulationFor: async jobId => {
        if(!managed){await guardDisabledManagedExecution(database,{jobId});return base.simulated;}
        return await managed.execution(jobId) ? false : base.simulated;
      },
      async acquire(jobId) {
        if(!managed){if(jobId)await guardDisabledManagedExecution(database,{jobId});return base.acquire(jobId);}
        const resolved = jobId ? await managed.execution(jobId) : null;
        return resolved ? { primary: factory(resolved), backups: [], routed: false } : base.acquire(jobId);
      },
    };
  };
  const managedProduct = (r: NonNullable<Awaited<ReturnType<AiConnectionsService['execution']>>>) => managedRunner.product(r.version,r.key,r.execution.modelId);
  const managedAngle = (r: NonNullable<Awaited<ReturnType<AiConnectionsService['execution']>>>) => managedRunner.angle(r.version,r.key,r.execution.modelId);
  const managedScript = (r: NonNullable<Awaited<ReturnType<AiConnectionsService['execution']>>>) => managedRunner.script(r.version,r.key,r.execution.modelId);
  const close = (runId: string, latencyMs: number) => closeUnavailableRun(database, runId, latencyMs);
  const envKeys = {
    xkiro: env.XKIRO_API_KEY,
    groq: env.GROQ_API_KEY,
    openai: env.OPENAI_API_KEY,
    gemini: env.GEMINI_API_KEY,
  };
  const usage = resolveProviderUsage(env);
  const probe = new HttpKeyProbe(options.aiProviders?.fetch);
  const clockFn = options.aiProviders?.clock;
  const rateLimiter = new SlidingWindowRateLimiter({
    max: options.aiProviders?.testRateLimit?.max,
    windowMs: options.aiProviders?.testRateLimit?.windowMs,
    clock: clockFn ? () => clockFn().getTime() : undefined,
  });

  let aiCredentials: BackendComposition['aiCredentials'];
  let aiProviders: AiProviderAdminService;
  let productProfile: ProductProfileApplicationService;
  let creativeAngle: CreativeAngleApplicationService;
  let controlScript: ControlScriptService;
  let designKeyResolver: ProviderKeyResolver;
  let designHealthRecorder: PostgresProviderHealthRecorder | undefined;

  if (!masterKey) {
    // E1/F6: preserve the exact legacy static startup path and touch zero AIK tables when the key store is disabled.
    const products = env.RECUT_AI_PROVIDER?.trim().toLowerCase() === 'auto'
      ? modelRouteConfigs('product', env).map(config => new QwenProductIntelligenceProvider(config)) : [];
    const angles = env.RECUT_ANGLE_PROVIDER?.trim().toLowerCase() === 'auto'
      ? modelRouteConfigs('angle', env).map(config => new QwenCreativeAngleProvider(config)) : [];
    const scripts = !options.controlScript?.provider && env.RECUT_SCRIPT_PROVIDER?.trim().toLowerCase() === 'auto'
      ? modelRouteConfigs('script', env).map(config => wrapControlScriptProvider(new QwenControlScriptProvider(config))) : [];
    productProfile = new ProductProfileApplicationService(foundation,
      new PostgresProductProfileRepository(database, hasActiveScriptWork, pin('product_profile')), source<ProductIntelligenceProvider>(products[0] ?? productIntelligenceProvider(env), managedProduct, products.length?products.slice(1):undefined),
      products.length ? { backups: products.slice(1), close } : undefined);
    creativeAngle = new CreativeAngleApplicationService(new PostgresCreativeAngleRepository(database, hasActiveScriptWork, pin('creative_angle')),
      source<CreativeAngleProvider>(angles[0] ?? creativeAngleProviderFactory(env), managedAngle, angles.length?angles.slice(1):undefined), angles.length ? { backups: angles.slice(1), close } : undefined);
    const scriptProvider = options.controlScript?.provider
      ? wrapControlScriptProvider(options.controlScript.provider) : scripts[0] ?? environmentScriptProvider(env);
    controlScript = new ControlScriptService(new PostgresControlScriptRepository(database, pin('control_script')),
      source(scriptProvider, managedScript, scripts.length?scripts.slice(1):undefined), createScriptResultBoundary(), { timeoutMs: options.controlScript?.timeoutMs ?? 120000 },
      scripts.length ? { backups: scripts.slice(1), close } : undefined);
    const envOnlyResolver = new ProviderKeyResolver({
      readStored: null,
      envKeys,
      ttlMs: options.aiProviders?.ttlMs,
    });
    designKeyResolver = envOnlyResolver;
    aiProviders = new AiProviderAdminService({
      credentials: null,
      store: null,
      resolver: envOnlyResolver,
      healthReader: null,
      healthRecorder: null,
      probe,
      envKeys,
      usage,
      rateLimiter,
      clock: clockFn,
    });
  } else {
    const store = new PostgresCredentialStore(database);
    const credentialService = new CredentialService(
      new AesGcmCredentialCipher(masterKey),
      store,
      clockFn,
    );
    const resolver = new ProviderKeyResolver({
      readStored: provider => credentialService.readKey(provider),
      envKeys,
      ttlMs: options.aiProviders?.ttlMs,
      clock: clockFn ? () => clockFn().getTime() : undefined,
    });
    const healthRecorder = new PostgresProviderHealthRecorder(database);
    const healthReader = new PostgresProviderHealthReader(database);
    designKeyResolver = resolver;
    designHealthRecorder = healthRecorder;
    const sourceDeps = { resolver, healthRecorder, fetch: options.aiProviders?.fetch, clock: clockFn };
    const productSource = createProductProviderSource(env, sourceDeps);
    const angleSource = createAngleProviderSource(env, sourceDeps);
    const scriptSource = options.controlScript?.provider
      ? wrapControlScriptProvider(options.controlScript.provider)
      : createScriptProviderSource(env, sourceDeps);
    productProfile = new ProductProfileApplicationService(
      foundation,
      new PostgresProductProfileRepository(database, hasActiveScriptWork, pin('product_profile')),
      source(productSource, managedProduct),
      undefined,
      { close },
    );
    creativeAngle = new CreativeAngleApplicationService(
      new PostgresCreativeAngleRepository(database, hasActiveScriptWork, pin('creative_angle')),
      source(angleSource, managedAngle),
      undefined,
      { close },
    );
    controlScript = new ControlScriptService(
      new PostgresControlScriptRepository(database, pin('control_script')),
      source(scriptSource, managedScript),
      createScriptResultBoundary(),
      { timeoutMs: options.controlScript?.timeoutMs ?? 120000 },
      undefined,
      { close },
    );
    aiCredentials = { service: credentialService, resolver };
    aiProviders = new AiProviderAdminService({
      credentials: credentialService,
      store,
      resolver,
      healthReader,
      healthRecorder,
      probe,
      envKeys,
      usage,
      rateLimiter,
      clock: clockFn,
    });
  }

  const creativeSetup = new CreativeSetupApplicationService(foundation, new PostgresCreativeSetupRepository(database, hasActiveScriptWork));
  const designAllowlist = (env.RECUT_DEV_DESIGN_CAMPAIGN_ALLOWLIST ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
  const devMockFailOnceOrdinals = (env.RECUT_DEV_MOCK_WORKER_FAIL_ONCE_ORDINALS ?? '')
    .split(',')
    .map((n) => Number.parseInt(n.trim(), 10))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 5);
  const designGeneration = composeDesignGenerationCandidate(database, {
    runtimeConfig: loadDesignRuntimeConfig(env.RECUT_DEV_DESIGN_ANALYSIS_ONLY === 'true'
      ? { ...env, RECUT_DESIGN_WORKER_MODE: 'mock' } : env),
    analysisOnly: env.RECUT_DEV_DESIGN_ANALYSIS_ONLY === 'true',
    ...(designAllowlist.length > 0 ? { claimCampaignAllowlist: designAllowlist } : {}),
    ...(devMockFailOnceOrdinals.length > 0 ? { mockWorkerFailOnceOrdinals: devMockFailOnceOrdinals } : {}),
    ai: new DesignAiBaselineAdapter({ clock: clockFn }),
    wrapAi: base => withManagedDesign(base, connections, managedTransport),
    aiCache: new DesignAiDigestCache(),
    providerKeyResolver: designKeyResolver,
    providerHealthRecorder: designHealthRecorder,
    blobStore: options.designGeneration?.blobStore,
    blobProvider: options.designGeneration?.blobProvider,
    storageEnvironment: options.designGeneration?.storageEnvironment,
    orchestratorOptions: {
      logger: {
        warn(event, details) {
          process.stderr.write(`${JSON.stringify({ level: 'warn', event, ...details })}\n`);
        },
        info(event, details) {
          process.stdout.write(`${JSON.stringify({ level: 'info', event, ...details })}\n`);
        },
      },
    },
    clock: clockFn,
  });
  const userWriter = new PostgresAdminUserWriter(database), auditRepository = new PostgresAdminAuditRepository(database);
  const userReader = new PostgresAdminUserReader(database);
  const statsReader = new PostgresAdminStatsReader(database);
  const opsReader = new PostgresAdminOpsReader(database);
  return {
    services: { productProfile,
      ...(env.RECUT_DESIGN_WORKSPACE_ENABLED === 'true'
        ? { designWorkspace: new CampaignWorkspaceService(new PostgresCampaignWorkspaceRepository(database)) }
        : {}),
      projectList: new ListProjectsUseCase(foundation), creativeSetup, creativeAngle, controlScript, designGeneration: designGeneration.service, aiProviders, ...(managed ? {aiConnections:managed} : {}), admin: {
      identity: new AdminIdentityService(), audit: new AdminAuditService(auditRepository),
      users: new AdminUsersService(userReader),
      userWrites: { status: new ChangeUserStatus(userWriter, auditRepository, userReader), role: new ChangeUserRole(userWriter, auditRepository, userReader) },
      stats: new AdminStatsService(statsReader), overview: new GetOverview(statsReader),
      jobs: new AdminJobsService(opsReader), aiRuns: new AdminAiRunsService(opsReader),
    } },
    ...(aiCredentials ? { aiCredentials } : {}),
    generationContext: createGenerationContextService(
      { creativeAngle, controlScript },
      { images: options.images, productMedia: options.productMedia },
    ),
    workers: [
      { jobType: 'PRODUCT_PROFILE', recoverInterruptedJobs: () => productProfile.recoverInterruptedJobs(), processNext: () => productProfile.processNext() },
      { jobType: 'CREATIVE_ANGLE', recoverInterruptedJobs: () => creativeAngle.recoverInterruptedJobs(), processNext: () => creativeAngle.processNext() },
      { jobType: 'CONTROL_SCRIPT', recoverInterruptedJobs: () => controlScript.recoverInterruptedJobs(), processNext: () => controlScript.processNext() },
      { jobType: 'DESIGN_GENERATION', recoverInterruptedJobs: () => designGeneration.orchestrator.recoverInterruptedJobs(), processNext: () => designGeneration.orchestrator.processNext() },
    ],
  };
}
