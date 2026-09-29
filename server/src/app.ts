import { createServer, type IncomingMessage } from 'node:http';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { ContractViolation, validateContract } from '../../contracts/runtime';
import { GenerationService } from './workflows/generation/product-profile';
import { AppError, errorDto } from './shared/errors';

async function body(request: IncomingMessage): Promise<unknown> {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new AppError(415, 'JSON_REQUIRED', 'Use application/json.');
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 64 * 1024) throw new AppError(413, 'BODY_TOO_LARGE', 'Maximum request size is 64 KiB.');
    chunks.push(Buffer.from(chunk));
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new AppError(400, 'INVALID_JSON', 'Invalid JSON body.'); }
}

/** Injectable local identity map for tests; production must replace with verified identity. */
export function createApp(service: GenerationService, identities: ReadonlyMap<string, string>) {
  return createServer(async (request, response) => {
    const requestId = randomUUID();
    response.setHeader('Content-Type', 'application/json');
    response.setHeader('X-Request-Id', requestId);
    response.setHeader('Cache-Control', 'no-store');
    const send = (status: number, schema: Parameters<typeof validateContract>[0], value: unknown) => {
      try { validateContract(schema, value); }
      catch (error) {
        throw new AppError(500, 'INTERNAL_ERROR', 'An internal error occurred.', {
          schema,
          issues: error instanceof ContractViolation ? error.issues : undefined,
          cause: error,
        }, false);
      }
      response.writeHead(status);
      response.end(JSON.stringify(value));
    };
    try {
      const path = new URL(request.url ?? '/', 'http://localhost').pathname;
      if (path === '/api/v1/health' && request.method === 'GET') return send(200, 'Health', { status: 'ok', mode: 'local-simulation' });
      const token = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1] ?? '';
      const supplied = Buffer.from(token);
      const matched = [...identities].find(([key]) => Buffer.byteLength(key) === supplied.length && timingSafeEqual(Buffer.from(key), supplied));
      if (!matched) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
      const ownerId = matched[1];
      const key = typeof request.headers['idempotency-key'] === 'string' ? request.headers['idempotency-key'] : '';
      if (path === '/api/v1/projects' && request.method === 'POST') {
        const input = await body(request);
        validateContract('CreateProjectRequest', input);
        return send(201, 'Project', service.createProject(ownerId, key, input as Parameters<typeof service.createProject>[2]));
      }
      const project = /^\/api\/v1\/projects\/([\w-]+)$/.exec(path);
      if (project && request.method === 'GET') return send(200, 'Project', service.getProject(ownerId, project[1]));
      const analyze = /^\/api\/v1\/projects\/([\w-]+)\/product-profile-jobs$/.exec(path);
      if (analyze && request.method === 'POST') {
        const input = await body(request);
        validateContract('ProductProfileRequest', input);
        const accepted = service.submitProfile(ownerId, analyze[1], key, input as Parameters<typeof service.submitProfile>[3], requestId);
        response.setHeader('Location', accepted.statusUrl);
        return send(202, 'JobAccepted', accepted);
      }
      const profile = /^\/api\/v1\/product-profiles\/([\w-]+)$/.exec(path);
      if (profile && request.method === 'GET') return send(200, 'ProductProfile', service.getProfile(ownerId, profile[1]));
      const job = /^\/api\/v1\/jobs\/([\w-]+)(?:\/(retry|cancel))?$/.exec(path);
      if (job && request.method === 'GET' && !job[2]) return send(200, 'Job', service.getJob(ownerId, job[1]));
      if (job && request.method === 'POST' && job[2] === 'retry') return send(200, 'Job', service.retry(ownerId, job[1]));
      if (job && request.method === 'POST' && job[2] === 'cancel') return send(200, 'Job', service.cancel(ownerId, job[1]));
      throw new AppError(404, 'NOT_FOUND', 'Endpoint not found.');
    } catch (error) {
      const appError = error instanceof AppError ? error : error instanceof ContractViolation
        ? new AppError(422, 'VALIDATION_ERROR', 'Invalid request.', { schema: error.schemaName, issues: error.issues })
        : new AppError(500, 'INTERNAL_ERROR', 'An internal error occurred.');
      if (!response.headersSent) send(appError.status, 'Error', errorDto(appError, requestId));
      else response.destroy();
    }
  });
}
