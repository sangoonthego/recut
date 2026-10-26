import { fileURLToPath } from 'node:url';
import type { FastifyPluginAsync, HTTPMethods } from 'fastify';
import type { StaticDocumentSpec } from '@fastify/swagger';

/** Local HTTP tooling only. Frozen specifications are bundled in memory, never rewritten. */
export const registerApiDocumentation: FastifyPluginAsync = async app => {
  const [{ default: swagger }, { default: swaggerUi }, { default: SwaggerParser }] = await Promise.all([
    import('@fastify/swagger'), import('@fastify/swagger-ui'), import('@apidevtools/swagger-parser'),
  ]);
  const document = await SwaggerParser.bundle(fileURLToPath(new URL('../../../../contracts/openapi/public.json', import.meta.url)));
  if (!('openapi' in document)) throw new Error('API documentation requires the canonical OpenAPI document.');
  document.servers = [{ url: '/' }];
  for (const [path, item] of Object.entries(document.paths ?? {})) {
    for (const [method, value] of Object.entries(item ?? {})) {
      if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
      const operation = value as { summary?: string; description?: string; 'x-recut-delivery'?: { status?: string } };
      if (operation['x-recut-delivery']?.status !== 'contract-only'
        || app.hasRoute({ method: method.toUpperCase() as HTTPMethods, url: path.replace(/\{(\w+)\}/g, ':$1') })) continue;
      operation.summary = `[NOT IMPLEMENTED] ${operation.summary ?? ''}`;
      operation.description = `Contract only: this operation has no backend implementation yet.\n\n${operation.description ?? ''}`;
    }
  }
  // Mark only routes registered inside this isolated documentation plugin.
  app.addHook('onRoute', route => { route.config = { ...route.config, recutPublicDocs: true }; });
  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('Cache-Control', 'no-store');
    return payload;
  });
  // Static mode serves 3.1 unchanged, but its upstream input type still only declares 2.0/3.0.
  await app.register(swagger, { mode: 'static', specification: { document: document as StaticDocumentSpec['document'] } });
  await app.register(swaggerUi, {
    routePrefix: '/docs',
    staticCSP: true,
    uiConfig: { docExpansion: 'list', deepLinking: true, persistAuthorization: false, validatorUrl: null },
  });
};
