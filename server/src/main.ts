import { buildFastifyApp } from './fastify-app';
import { productIntelligenceProvider } from './integrations/ai/provider-factory';
import { createDatabaseContext } from './shared/database/client';
import { PostgresFoundationRepository } from './shared/persistence/postgresFoundationRepository';
import { PostgresProductProfileRepository } from './shared/persistence/postgresProductProfileRepository';
import { PostgresCreativeSetupRepository } from './shared/persistence/postgresCreativeSetupRepository';
import { ProductProfileApplicationService } from './workflows/generate-product-profile/service';
import { CreativeSetupApplicationService } from './workflows/creative-setup/service';

const token = process.env.RECUT_DEV_TOKEN;
if (!token || token.length < 24) throw new Error('Set RECUT_DEV_TOKEN (at least 24 characters). Never use a VITE_ secret.');
const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT.');
const localOwnerId = '00000000-0000-4000-8000-000000000001';
let reportPoolError = (error: Error) => {
  process.stderr.write(`${JSON.stringify({
    level: 'error', event: 'postgres_pool_error', errorClass: error.name, message: error.message,
  })}\n`);
};
const database = createDatabaseContext(undefined, (error) => reportPoolError(error));
await database.check();
const foundation = new PostgresFoundationRepository(database.db);
if (!await foundation.findUser(localOwnerId)) {
  await foundation.createUser({ id: localOwnerId, email: 'local-developer@recut.invalid', fullName: 'Local ReCut Developer' });
}
const repository = new PostgresProductProfileRepository(database.db);
const service = new ProductProfileApplicationService(foundation, repository, productIntelligenceProvider());
const creativeSetupRepository = new PostgresCreativeSetupRepository(database.db);
const creativeSetupService = new CreativeSetupApplicationService(foundation, creativeSetupRepository);
const app = buildFastifyApp({ productProfile: service, creativeSetup: creativeSetupService }, new Map([[token, localOwnerId]]));
reportPoolError = (error) => app.log.error({ err: error, event: 'postgres_pool_error' }, 'unexpected PostgreSQL pool failure');
await service.recoverInterruptedJobs();
let active: Promise<unknown> = Promise.resolve();
let workerBusy = false;
const timer = setInterval(() => {
  if (workerBusy) return;
  workerBusy = true;
  active = service.processNext()
    .catch((error: unknown) => {
      app.log.error({ err: error, jobType: 'PRODUCT_PROFILE', event: 'worker_iteration_failed' },
        'Product Profile worker iteration failed');
    })
    .finally(() => { workerBusy = false; });
}, 250);
await app.listen({ port, host: '127.0.0.1' });
let shuttingDown = false;
const close = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(timer);
  await app.close();
  await active;
  await database.close();
};
process.on('SIGINT', () => { void close(); });
process.on('SIGTERM', () => { void close(); });
