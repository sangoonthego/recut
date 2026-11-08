import type { FastifyInstance } from 'fastify';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import publicContract from '../../../../../../../contracts/openapi/public.json';
import foundationContract from '../../../../../../../contracts/schemas/foundation.json';
import { AppError } from '../../../../../shared/errors';
import { ProjectListQueryError, type ListProjectsUseCase } from '../../../application/use-cases/list-projects';

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
const itemSchema = {
  ...publicContract.components.schemas.ProjectListItem,
  properties: { ...publicContract.components.schemas.ProjectListItem.properties, id: foundationContract.$defs.Id },
};
const pageSchema = {
  ...publicContract.components.schemas.ProjectListPage,
  properties: {
    ...publicContract.components.schemas.ProjectListPage.properties,
    items: { ...publicContract.components.schemas.ProjectListPage.properties.items, items: itemSchema },
  },
};
const validatePage = ajv.compile(pageSchema);

export function registerProjectListRoutes(app: FastifyInstance, service: ListProjectsUseCase): void {
  app.get<{ Querystring: { q?: unknown; cursor?: unknown } }>('/api/v1/projects', async (request, reply) => {
    let page;
    try { page = await service.list(request.ownerUserId, request.query); }
    catch (error) {
      if (error instanceof ProjectListQueryError) throw new AppError(422, 'VALIDATION_ERROR', error.message);
      throw error;
    }
    if (!validatePage(page)) throw new AppError(500, 'INTERNAL_ERROR', 'An internal error occurred.');
    return reply.code(200).send(page);
  });
}
