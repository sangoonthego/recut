import type { FastifyInstance } from 'fastify';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import publicDocument from '../../../../../../../contracts/openapi/public.json';
import foundation from '../../../../../../../contracts/schemas/foundation.json';
import { AppError } from '../../../../../shared/errors';
import type { VideoAdmission } from '../../../application/ports';
import { VideoCommandError, type VideoRequest } from '../../../domain/model';

const publicId = 'https://recut.invalid/contracts/openapi/public.json';
const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema(foundation, 'https://recut.invalid/contracts/schemas/foundation.json');
ajv.addSchema(publicDocument, publicId);
const schema = (name: string) => ajv.getSchema(publicId + '#/components/schemas/' + name)!;
const validInput = schema('GenerateControlVideoRequest');
const validAccepted = schema('ControlVideoJobAccepted');
const validStatus = schema('ControlVideoJob');
const keyPattern = /^[a-zA-Z0-9_-]{1,128}$/;

async function command<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof VideoCommandError)) throw error;
    if (error.code === 'NOT_FOUND') throw new AppError(404, error.code, 'Resource not found.');
    if (error.code === 'VIDEO_GENERATION_DISABLED') throw new AppError(503, error.code, 'Video generation is disabled.');
    throw new AppError(409, error.code, 'Current state does not allow this video request.');
  }
}

/** Only the isolated candidate test composition registers these routes. */
export function registerControlVideoRoutes(app: FastifyInstance, service: VideoAdmission, enabled = false): void {
  app.post<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/control-videos/generate', async (req, reply) => {
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !keyPattern.test(key)) throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Supply a valid Idempotency-Key.');
    if (req.body !== undefined && req.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
      throw new AppError(415, 'JSON_REQUIRED', 'Use application/json.');
    }
    if (!validInput(req.body)) throw new AppError(422, 'VALIDATION_ERROR', 'Invalid video request.');
    const jobId = await command(() => service.accept(req.ownerUserId, req.params.projectId, key, req.body as VideoRequest, enabled));
    const statusUrl = '/api/v1/control-video-jobs/' + jobId;
    const result = { jobId, statusUrl };
    if (!validAccepted(result)) throw new Error('Invalid Video acceptance output.');
    return reply.code(202).header('Location', statusUrl).send(result);
  });
  app.get<{ Params: { jobId: string } }>('/api/v1/control-video-jobs/:jobId', async (req, reply) => {
    const result = await command(() => service.status(req.ownerUserId, req.params.jobId));
    if (!validStatus(result)) throw new Error('Invalid Video status output.');
    return reply.code(200).send(result);
  });
}
