import type { RecutDatabase } from '../../infrastructure/database/client';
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

/** Construct dependencies only. No queries, seed, recovery, worker or listener. */
export function composeBackend(
  database: RecutDatabase,
  foundation: FoundationRepository,
  env: NodeJS.ProcessEnv = process.env,
): BackendComposition {
  const productProfile = new ProductProfileApplicationService(foundation,
    new PostgresProductProfileRepository(database), productIntelligenceProvider(env));
  const creativeSetup = new CreativeSetupApplicationService(foundation, new PostgresCreativeSetupRepository(database));
  // Preserve the current Angle fake-only activation boundary.
  const creativeAngle = new CreativeAngleApplicationService(new PostgresCreativeAngleRepository(database), new FakeCreativeAngleProvider());
  return {
    services: { productProfile, creativeSetup, creativeAngle },
    workers: [
      { jobType: 'PRODUCT_PROFILE', recoverInterruptedJobs: () => productProfile.recoverInterruptedJobs(), processNext: () => productProfile.processNext() },
      { jobType: 'CREATIVE_ANGLE', recoverInterruptedJobs: () => creativeAngle.recoverInterruptedJobs(), processNext: () => creativeAngle.processNext() },
    ],
  };
}
