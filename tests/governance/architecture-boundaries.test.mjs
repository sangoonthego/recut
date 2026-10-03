import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join, dirname, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import ts from 'typescript';
import { analyzeSources } from '../../scripts/check-boundaries.mjs';

const domain = 'server/src/modules/angle/domain/rules.ts';
const application = 'server/src/modules/angle/application/use-cases/confirm.ts';
const model = 'src/features/angle/model/rules.ts';
const ui = 'src/features/angle/ui/Card.tsx';
const rejects = [
  ['domain Fastify', domain, "import type { FastifyInstance } from 'fastify';", /BE domain/],
  ['application Drizzle', application, "import { eq } from 'drizzle-orm';", /BE application/],
  ['domain pg', domain, "import { Pool } from 'pg';", /BE domain/],
  ['domain OpenAI', domain, "import OpenAI from 'openai';", /BE domain/],
  ['application S3 SDK', application, "import { S3Client } from '@aws-sdk/client-s3';", /BE application/],
  ['domain generated type', domain, "import type { components } from '../../../../../contracts/generated/public';", /BE domain/],
  ['domain inbound', domain, "import { handler } from '../adapters/inbound/http/routes';", /BE domain/],
  ['application outbound', application, "import { repo } from '../../adapters/outbound/persistence/repo';", /BE application/],
  ['application infrastructure', application, "import { pool } from '../../../../infrastructure/database/pool';", /BE application/],
  ['domain filesystem', domain, "import { readFile } from 'node:fs/promises';", /BE domain/],
  ['frontend server', ui, "import { service } from '../../../../server/src/workflows/creative-angle/service';", /forbidden FE/],
  ['frontend database', ui, "import data from '../../../../database/schema/snapshot';", /forbidden FE/],
  ['frontend provider', ui, "import OpenAI from 'openai';", /forbidden FE/],
  ['frontend GenAI SDK', ui, "import { GoogleGenAI } from '@google/genai';", /forbidden FE/],
  ['model React', model, "import { useState } from 'react';", /pure FE/],
  ['model Query', model, "import { useQuery } from '@tanstack/react-query';", /pure FE/],
  ['model alias outer', model, "import { client } from '@/infrastructure/http/client';", /pure FE/],
  ['deep feature alias', ui, "export { rule } from '@/features/product/model/rules';", /cross-feature deep/],
  ['deep module', 'server/src/modules/angle/adapters/inbound/http/routes.ts', "import { rule } from '../../../../product/domain/rules';", /cross-module deep/],
  ['shared feature', 'src/shared/ui/Button.tsx', "import { Card } from '@/features/angle';", /neutral FE/],
  ['shared legacy', 'src/shared/lib/rule.ts', "import { state } from '@/store/usePipelineStore';", /neutral FE/],
  ['infrastructure business', 'server/src/infrastructure/database/client.ts', "import { Rule } from '../../modules/angle/domain/rules';", /neutral BE/],
  ['inbound concrete adapter', 'server/src/modules/angle/adapters/inbound/http/routes.ts', "import { repo } from '../../outbound/persistence/repo';", /inbound adapter/],
  ['kernel framework', 'server/src/shared/kernel/result.ts', "import type { FastifyRequest } from 'fastify';", /pure kernel/],
  ['literal dynamic', ui, "const server = import('../../../../server/src/main');", /forbidden FE/],
  ['require', domain, "const framework = require('fastify');", /BE domain/],
  ['import equals', domain, "import framework = require('fastify');", /BE domain/],
  ['import type expression', domain, "type Http = import('fastify').FastifyInstance;", /BE domain/],
  ['computed import', model, 'const module = import(name);', /computed dependency/],
  ['computed require', application, 'const module = require(name);', /computed dependency/],
  ['global fetch', ui, "globalThis.fetch('/api');", /fetch outside/],
  ['secret guard', 'src/pages/Legacy.tsx', 'const key = import.meta.env.VITE_API_KEY;', /secret-bearing/],
  ['legacy fetch guard', 'src/pages/Legacy.tsx', "fetch('/api');", /fetch outside/],
  ['legacy provider placement', 'server/src/workflows/legacy.ts', "import OpenAI from 'openai';", /provider outside/],
  ['legacy AI storage guard', 'ai/capabilities/rule.ts', "import { Pool } from 'pg';", /AI business\/storage/],
  ['API presentation dependency', 'src/features/angle/api/client.ts', "import { Card } from '../ui/Card';", /API adapter/],
  ['Query presentation dependency', 'src/features/angle/queries/useState.ts', "import { Card } from '../ui/Card';", /query layer/],
];

for (const [name, file, source, expected] of rejects) test(`rejects ${name}`, () => {
  assert.match(analyzeSources({ [file]: source }).join('\n'), expected);
});

test('resolves non-standard configured alias, not just @ and literal server strings', () => {
  const sources = { [ui]: "import { app } from 'backend/main';", 'server/src/main.ts': 'export const app = 1;' };
  const frontendOptions = { moduleResolution: ts.ModuleResolutionKind.Bundler, baseUrl: process.cwd(), paths: { 'backend/*': ['server/src/*'] } };
  assert.match(analyzeSources(sources, { frontendOptions }).join('\n'), /forbidden FE/);
});

test('rejects feature cycles through valid public indexes', () => {
  assert.match(analyzeSources({
    'src/features/a/index.ts': "export { b } from '@/features/b';",
    'src/features/b/index.ts': "export { a } from '@/features/a';",
  }).join('\n'), /circular feature\/module/);
});

test('rejects canonical backend module cycles through public indexes', () => {
  assert.match(analyzeSources({
    'server/src/modules/a/index.ts': "export { b } from '../b';",
    'server/src/modules/b/index.ts': "export { a } from '../a';",
  }).join('\n'), /circular feature\/module/);
});

test('allows pure core, application ports, adapter mapping, public indexes and neutral shared', () => {
  const sources = {
    [domain]: "import type { Result } from '../../../shared/kernel/result'; export const valid = true;",
    'server/src/shared/kernel/result.ts': 'export type Result = boolean;',
    [application]: "import { valid } from '../../domain/rules'; import type { Repo } from '../ports/repo';",
    'server/src/modules/angle/application/ports/repo.ts': 'export interface Repo {}',
    'server/src/modules/angle/adapters/inbound/http/routes.ts': "import type { FastifyInstance } from 'fastify'; import type { components } from '../../../../../../../contracts/generated/public';",
    'server/src/modules/angle/adapters/outbound/persistence/repo.ts': "import { Pool } from 'pg'; import type { Repo } from '../../../application/ports/repo';",
    'server/src/modules/angle/adapters/outbound/ai/provider.ts': "import OpenAI from 'openai';",
    'server/src/infrastructure/openai/client.ts': "import OpenAI from 'openai';",
    [model]: "import { format } from '@/shared/lib/format';",
    'src/shared/lib/format.ts': 'export const format = String;',
    [ui]: "import { Button } from '@/shared/ui/Button'; import { product } from '@/features/product';",
    'src/shared/ui/Button.tsx': "import React from 'react'; export const Button = 1;",
    'src/features/product/index.ts': 'export const product = 1;',
    'src/features/angle/api/client.ts': "import type { paths } from '../../../../contracts/generated/public'; fetch('/api');",
    'src/features/angle/queries/useState.ts': "import { useQuery } from '@tanstack/react-query'; import { client } from '../api/client';",
    'src/infrastructure/http/client.ts': "globalThis.fetch('/api');",
  };
  assert.deepEqual(analyzeSources(sources), []);
});

test('retains legacy repository/DTO placement without pretending target purity', () => {
  assert.deepEqual(analyzeSources({
    'server/src/modules/creative-angle/repository.ts': "import type { components } from '../../../../contracts/generated/public'; import type { Provider } from '../../integrations/ai/provider';",
    'server/src/workflows/creative-angle/service.ts': "import { execute } from '../../integrations/ai/creative-angle';",
    'server/src/integrations/ai/provider.ts': "import OpenAI from 'openai';",
    'src/api/client.ts': "import type { paths } from '../../contracts/generated/public'; fetch('/api');",
    'src/pages/Legacy.tsx': "import React from 'react'; import { useQuery } from '@tanstack/react-query';",
  }), []);
});

test('ignores import-like words in comments and strings', () => {
  assert.deepEqual(analyzeSources({ [domain]: '// import Fastify from "fastify";\nconst note = "import openai";' }), []);
});

test('CLI exits nonzero for illegal dependency and zero after fixture correction', () => {
  const directory = mkdtempSync(join(tmpdir(), 'recut-architecture-'));
  try {
    for (const folder of ['src', 'server/src/modules/angle/domain', 'ai']) mkdirSync(join(directory, folder), { recursive: true });
    for (const config of ['tsconfig.app.json', 'tsconfig.foundation.json']) writeFileSync(join(directory, config), JSON.stringify({ compilerOptions: { moduleResolution: 'Bundler', module: 'ESNext' }, include: ['server/**/*.ts'] }));
    const file = join(directory, domain);
    writeFileSync(file, "import type { FastifyInstance } from 'fastify';");
    const script = resolve('scripts/check-boundaries.mjs');
    const failed = spawnSync(process.execPath, [script], { cwd: directory, encoding: 'utf8' });
    assert.equal(failed.status, 1); assert.match(failed.stderr, /BE domain/);
    writeFileSync(file, 'export const pure = true;');
    const passed = spawnSync(process.execPath, [script], { cwd: directory, encoding: 'utf8' });
    assert.equal(passed.status, 0, passed.stderr);
  } finally {
    assert.ok(directory.startsWith(resolve(tmpdir()) + sep) && dirname(directory) === resolve(tmpdir()));
    rmSync(directory, { recursive: true, force: true });
  }
});
