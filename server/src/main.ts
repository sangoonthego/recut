import { resolve } from 'node:path';
import { createApp } from './app';
import { FileRepository } from './modules/job/repository';
import { GenerationService } from './workflows/generation/product-profile';

if (process.env.NODE_ENV === 'production') throw new Error('Local simulation adapter is not a production server.');
const token = process.env.RECUT_DEV_TOKEN;
if (!token || token.length < 24) throw new Error('Set RECUT_DEV_TOKEN (at least 24 characters). Never use a VITE_ secret.');
const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT.');
const repository = new FileRepository(resolve(process.env.RECUT_DATA_FILE ?? '.recut-data/foundation.json'));
const service = new GenerationService(repository);
const app = createApp(service, new Map([[token, 'local-developer']]));
let active: Promise<unknown> = Promise.resolve();
let workerBusy = false;
const timer = setInterval(() => {
  if (workerBusy) return;
  workerBusy = true;
  active = service.processNext()
    .catch(() => { console.error('Worker storage failure; investigate local repository.'); })
    .finally(() => { workerBusy = false; });
}, 250);
app.listen(port, '127.0.0.1', () => console.log(`ReCut local simulation API listening on 127.0.0.1:${port}`));
let shuttingDown = false;
const close = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(timer);
  await new Promise<void>(resolveClose => app.close(() => resolveClose()));
  await active;
  repository.close();
};
process.on('SIGINT', () => { void close(); });
process.on('SIGTERM', () => { void close(); });
app.on('error', () => {
  console.error('API listener failed; check the configured local port.');
  process.exitCode = 1;
  void close();
});
