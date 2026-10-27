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
const goldenTools = [
  'ai/evaluation/build-golden-serum-fixture.ts',
  'ai/evaluation/generation-context-package.ts',
  'ai/evaluation/generation-context-fixtures.test.ts',
];
const localFoundationFs = [
  'ai/src/local-foundation/package-asset-resolver.ts',
  'ai/evaluation/build-enriched-serum-fixture.ts',
  'ai/evaluation/enriched-serum-fixture.test.ts',
  'ai/evaluation/local-foundation-assets.test.ts',
  'ai/evaluation/local-foundation-runner.ts',
  'ai/evaluation/local-foundation-e2e.test.ts',
];
test('GOV-P0D-FS01: exact six offline boundaries accept only node:fs', () => {
  for (const file of localFoundationFs) {
    assert.deepEqual(analyzeSources({ [file]: "import { readFileSync } from 'node:fs';" }), []);
    for (const name of ['fs', 'fs/promises', 'node:fs/promises', 'pg', 'drizzle-orm']) {
      assert.match(analyzeSources({ [file]: `import * as value from '${name}';` }).join('\n'), /AI business\/storage/);
    }
  }
});
test('GOV-P0D-FS02: pure processing modules and boundary lookalikes retain filesystem rejection', () => {
  for (const file of ['ai/src/local-foundation/asset-intake.ts', 'ai/src/local-foundation/image-preprocessing.ts',
    'ai/src/local-foundation/product-grounding.ts', 'ai/src/local-foundation/pipeline.ts',
    'ai/src/local-foundation/other-resolver.ts', 'ai/src/local-foundation/package-asset-resolver.tsx',
    'ai/evaluation/local-foundation-grounding.test.ts', 'ai/evaluation/other.test.ts']) {
    assert.match(analyzeSources({ [file]: "const fs = require('node:fs');" }).join('\n'), /AI business\/storage/);
  }
});
test('GOV-P0D-FS03: core cannot import resolver or evaluation tools through Node URL spellings', () => {
  for (const target of localFoundationFs) {
    const suffix = target.startsWith('ai/src/') ? './package-asset-resolver.ts' : '../../evaluation/' + target.slice('ai/evaluation/'.length);
    for (const name of [suffix, suffix + '?test', suffix.replace('-', '%2D'), new URL('../../' + target, import.meta.url).href]) {
      assert.match(analyzeSources({ 'ai/src/local-foundation/pipeline.ts': `const tool = import('${name}');` }).join('\n'), /local processing filesystem boundary|evaluation tool outside approved/);
    }
  }
});
test('GOV-P0D-FS04: research runner/test may compose resolver while old P0-C tools stay isolated', () => {
  for (const file of ['ai/evaluation/local-foundation-runner.ts', 'ai/evaluation/local-foundation-assets.test.ts', 'ai/evaluation/local-foundation-e2e.test.ts']) {
    assert.deepEqual(analyzeSources({ [file]: "import { createPackageAssetResolver } from '../src/local-foundation/package-asset-resolver';" }), []);
  }
  assert.match(analyzeSources({ 'ai/evaluation/build-enriched-serum-fixture.ts': "import { buildGoldenContext } from './build-golden-serum-fixture';" }).join('\n'), /fixture tool outside approved/);
});

test('GOV-P0C-FS01: only the three approved fixture tools accept node:fs', () => {
  for (const file of goldenTools) assert.deepEqual(analyzeSources({
    [file]: "import { readFileSync } from 'node:fs';",
  }), [], file);
});

test('GOV-P0C-FS02: production, other evaluations and lookalike paths retain the filesystem ban', () => {
  for (const file of ['ai/src/intake.ts', 'ai/capabilities/rule.ts', 'ai/providers/rule.ts',
    'ai/evaluation/other.test.ts', 'ai/evaluation/nested/generation-context-package.ts',
    'ai/evaluation/generation-context-package.tsx', 'ai/evaluation/generation-context-package-copy.ts']) {
    for (const source of ["import { readFileSync } from 'node:fs';", "export * from 'node:fs';",
      "const fs = import('node:fs');", "const fs = require('node:fs');",
      "import fs = require('node:fs');", "type FS = import('node:fs').Stats;"]) {
      assert.match(analyzeSources({ [file]: source }).join('\n'), /AI business\/storage/, file);
    }
  }
});

test('GOV-P0C-FS03: no alternate filesystem entry point is approved, even in fixture tools', () => {
  for (const file of [...goldenTools, 'ai/src/intake.ts']) {
    for (const name of ['fs', 'fs/promises', 'node:fs/promises']) assert.match(analyzeSources({
      [file]: `import * as filesystem from '${name}';`,
    }).join('\n'), /AI business\/storage/, `${file}: ${name}`);
  }
});

test('GOV-P0C-FS04: the three tools retain all business database and application import bans', () => {
  for (const file of goldenTools) for (const name of ['pg', 'drizzle-orm', '@supabase/supabase-js',
    '../../server/src/main', '../../database/schema/data', '../../src/store/usePipelineStore']) {
    assert.match(analyzeSources({ [file]: `import value from '${name}';` }).join('\n'), /AI business\/storage/);
  }
});

test('GOV-P0C-FS05: other AI files cannot import the fixture tools through any static dependency form', () => {
  for (const tool of goldenTools) {
    const name = '../evaluation/' + tool.slice('ai/evaluation/'.length).replace(/\.ts$/, '');
    for (const source of [`import value from '${name}';`, `export * from '${name}';`,
      `const tool = import('${name}');`, `const tool = require('${name}');`,
      `import tool = require('${name}');`, `type Tool = import('${name}').Tool;`]) {
      assert.match(analyzeSources({ 'ai/src/intake.ts': source, [tool]: 'export const value = 1;' }).join('\n'), /fixture tool outside approved authoring files/);
    }
  }
  assert.match(analyzeSources({
    'ai/evaluation/other.test.ts': "export * from './generation-context-package';",
    'ai/evaluation/generation-context-package.ts': 'export const value = 1;',
  }).join('\n'), /fixture tool outside approved authoring files/);
});

test('GOV-P0C-FS06: resolved aliases cannot hide tool imports; approved tools may compose each other', () => {
  const sources = {
    'ai/src/intake.ts': "import value from 'fixture-tools/generation-context-package';",
    'ai/evaluation/generation-context-package.ts': 'export const value = 1;',
  };
  const backendOptions = { moduleResolution: ts.ModuleResolutionKind.Bundler, baseUrl: process.cwd(),
    paths: { 'fixture-tools/*': ['ai/evaluation/*'] } };
  assert.match(analyzeSources(sources, { backendOptions }).join('\n'), /fixture tool outside approved authoring files/);
  assert.deepEqual(analyzeSources({
    [goldenTools[2]]: "import { verifyGoldenPackage } from './generation-context-package';",
    [goldenTools[1]]: "import { readFileSync } from 'node:fs'; export const verifyGoldenPackage = 1;",
  }), []);
});
test('GOV-P0C-FS07: Node URL query and fragment suffixes cannot hide a fixture tool', () => {
  for (const tool of goldenTools) for (const suffix of ['?review', '#review']) {
    const name = '../evaluation/' + tool.slice('ai/evaluation/'.length) + suffix;
    for (const source of [`import value from '${name}';`, `export * from '${name}';`, `const tool = import('${name}');`]) {
      assert.match(analyzeSources({ 'ai/src/intake.ts': source }).join('\n'), /fixture tool outside approved authoring files/);
    }
  }
});
test('GOV-P0C-FS08: file URLs, percent escapes and Windows path casing retain tool ownership', () => {
  for (const tool of goldenTools) {
    const filename = tool.slice('ai/evaluation/'.length);
    for (const name of [new URL('../../' + tool, import.meta.url).href,
      '../evaluation/' + filename.replace('g', '%67'),
      '../evaluation/' + filename.replace('-', '%2D'),
      '../evaluation/' + filename.toUpperCase().replace(/\.TS$/, '.ts')]) {
      for (const source of [`import value from '${name}';`, `export * from '${name}';`, `const tool = import('${name}');`]) {
        assert.match(analyzeSources({ 'ai/src/intake.ts': source }).join('\n'), /fixture tool outside approved authoring files/, name);
      }
    }
  }
});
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

const authAdapter = 'src/infrastructure/auth/supabase-auth.ts';
const authSdk = '@supabase/supabase-js';
const authImport = `import { AuthClient as BrowserAuth } from '${authSdk}';`;

test('AUTH-GUARD allows only named browser Auth exports at the exact adapter', () => {
  assert.deepEqual(analyzeSources({ [authAdapter]: `${authImport}
    import type { AuthUser, AuthSession, AuthChangeEvent, Subscription, Provider, AuthError } from '${authSdk}';
    import { type AuthSession as Session } from '${authSdk}';
    // Public adapter functions wrap the SDK; they do not re-export its bindings.
    function sessionSubject(session: Session) { return session.user.id; }
    export const providerName = 'supabase';
  ` }), []);
});

test('AUTH-GUARD permits callers of the neutral adapter facade, retaining pure-layer restrictions', () => {
  const sources = { [authAdapter]: `${authImport} export const providerName = 'supabase';` };
  const consumer = "import { providerName } from '@/infrastructure/auth/supabase-auth';";
  assert.deepEqual(analyzeSources({ ...sources, 'src/features/auth/queries/use-user.ts': consumer }), []);
  const errors = analyzeSources({ ...sources, 'src/features/auth/model/user.ts': consumer }).join('\n');
  assert.match(errors, /pure FE layer/);
});

for (const file of [
  'src/features/auth/api/provider.ts', 'src/features/auth/pages/Login.tsx',
  'src/features/auth/queries/use-session.ts', 'src/features/auth/model/session.ts',
  'src/features/auth/application/login.ts', 'src/pages/AuthPage.tsx',
  'src/components/AuthButton.tsx', 'src/hooks/use-auth.ts', 'src/shared/lib/auth.ts',
  'src/infrastructure/auth/other.ts', 'src/infrastructure/http/auth.ts',
  'src/infrastructure/auth/supabase-auth.tsx',
]) test(`AUTH-GUARD rejects SDK value and type imports in ${file}`, () => {
  for (const source of [authImport, `import type { AuthUser } from '${authSdk}';`]) {
    assert.match(analyzeSources({ [file]: source }).join('\n'), /forbidden FE dependency/);
  }
});

for (const source of [
  `import * as sdk from '${authSdk}';`, `import sdk from '${authSdk}';`,
  `import '${authSdk}';`, `export * from '${authSdk}';`,
  `export { AuthClient } from '${authSdk}';`, `export type { AuthUser } from '${authSdk}';`,
  `const sdk = import('${authSdk}');`, `const sdk = require('${authSdk}');`,
  `import sdk = require('${authSdk}');`, `type User = import('${authSdk}').AuthUser;`,
  `import { AuthUser } from '${authSdk}';`,
]) test(`AUTH-GUARD rejects unauthorized adapter import syntax: ${source}`, () => {
  assert.match(analyzeSources({ [authAdapter]: source }).join('\n'), /forbidden FE dependency/);
});

for (const symbol of ['createClient', 'SupabaseClient', 'PostgrestError', 'StorageClient',
  'FunctionsClient', 'RealtimeClient', 'GoTrueAdminApi', 'AuthAdminApi']) {
  test(`AUTH-GUARD rejects non-browser-Auth export ${symbol}`, () => {
    assert.match(analyzeSources({ [authAdapter]: `import { ${symbol} } from '${authSdk}';` }).join('\n'), /forbidden FE dependency/);
  });
}

for (const name of ['@supabase/auth-js', '@supabase/supabase-js/dist/module/index',
  '@supabase/supabase-js/src/index', '@supabase/postgrest-js', '@supabase/storage-js',
  '@supabase/functions-js', '@supabase/realtime-js', '@supabase/ssr', '@supabase/node-fetch',
  'server-only', 'node:fs', 'node:child_process']) {
  test(`AUTH-GUARD rejects other provider/server entry point ${name}`, () => {
    assert.match(analyzeSources({ [authAdapter]: `import { AuthClient } from '${name}';` }).join('\n'), /forbidden FE dependency/);
  });
}

for (const source of [
  `${authImport} export { BrowserAuth };`, `${authImport} export { BrowserAuth as Client };`,
  `${authImport} export default BrowserAuth;`,
  `${authImport} export default (BrowserAuth as unknown);`,
  `${authImport} export const RawClient = BrowserAuth;`,
  `import type { AuthUser as User } from '${authSdk}'; export type { User };`,
  `import type { AuthUser as User } from '${authSdk}'; export type RawUser = User;`,
]) test(`AUTH-GUARD rejects SDK binding re-export: ${source}`, () => {
  assert.match(analyzeSources({ [authAdapter]: source }).join('\n'), /Auth SDK binding re-export/);
});

for (const access of ['client.admin', "client['admin']", 'const { admin: privileged } = client', "const { 'admin': privileged } = client"]) {
  test(`AUTH-GUARD rejects Auth admin API access: ${access}`, () => {
    assert.match(analyzeSources({ [authAdapter]: `${authImport} ${access};` }).join('\n'), /privileged Auth admin access/);
  });
}

for (const source of [
  'const key = import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY;',
  'const credential = "sb_secret_fixture_not_a_real_key";',
  'const role = "service_role";',
]) test('AUTH-GUARD rejects known privileged credential markers without printing their value', () => {
  const errors = analyzeSources({ [authAdapter]: source }).join('\n');
  assert.match(errors, /privileged Supabase credential/);
  assert.doesNotMatch(errors, /sb_secret_fixture|VITE_SUPABASE_SERVICE_ROLE_KEY/);
});

test('AUTH-GUARD resolves package aliases and retains other adapter restrictions', () => {
  const frontendOptions = { moduleResolution: ts.ModuleResolutionKind.Bundler, baseUrl: process.cwd(),
    paths: { 'identity-sdk': ['node_modules/@supabase/supabase-js/dist/module/index.d.ts'] } };
  for (const file of [authAdapter, ui]) assert.match(analyzeSources({
    [file]: "import { AuthClient } from 'identity-sdk';",
  }, { frontendOptions }).join('\n'), /forbidden FE dependency/);
  for (const source of ["import { Pool } from 'pg';", "import { eq } from 'drizzle-orm';",
    "import { service } from '@/features/product';", 'const secret = process.env.PRIVATE_KEY;']) {
    assert.notDeepEqual(analyzeSources({ [authAdapter]: `${authImport} ${source}` }), []);
  }
});

test('AUTH-GUARD permits public configuration and local session storage interfaces, ignoring comment markers', () => {
  assert.deepEqual(analyzeSources({ [authAdapter]: `${authImport}
    // Never use service_role or sb_secret_ credentials here.
    const publicKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    const persistence = { storage: window.sessionStorage };
  ` }), []);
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

test('AUTH-GUARD CLI accepts exact Auth import and rejects full client and alternate owner', () => {
  const directory = mkdtempSync(join(tmpdir(), 'recut-auth-boundary-'));
  try {
    for (const folder of ['src/infrastructure/auth', 'src/pages', 'server', 'ai']) mkdirSync(join(directory, folder), { recursive: true });
    for (const config of ['tsconfig.app.json', 'tsconfig.foundation.json']) writeFileSync(join(directory, config), JSON.stringify({ compilerOptions: { moduleResolution: 'Bundler', module: 'ESNext' }, include: ['src/**/*.ts'] }));
    const file = join(directory, authAdapter);
    const check = () => spawnSync(process.execPath, [resolve('scripts/check-boundaries.mjs')], { cwd: directory, encoding: 'utf8' });
    writeFileSync(file, authImport);
    const allowed = check(); assert.equal(allowed.status, 0, allowed.stderr);
    writeFileSync(file, `import { createClient } from '${authSdk}';`);
    const full = check(); assert.equal(full.status, 1); assert.match(full.stderr, /forbidden FE dependency/);
    writeFileSync(file, 'export const neutral = true;');
    writeFileSync(join(directory, 'src/pages/Login.ts'), authImport);
    const page = check(); assert.equal(page.status, 1); assert.match(page.stderr, /src\/pages\/Login.ts.*forbidden FE dependency/);
  } finally {
    assert.ok(directory.startsWith(resolve(tmpdir()) + sep) && dirname(directory) === resolve(tmpdir()));
    rmSync(directory, { recursive: true, force: true });
  }
});
