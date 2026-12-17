import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  openDesignLocalProductMediaBlobStore,
  parseDesignGenerationFeatureConfig,
} from '../server/src/app/composition/design-generation';
import { composeProductMedia } from '../server/src/app/composition/product-media';
import { buildFastifyApp } from '../server/src/fastify-app';
import {
  openLocalFileDesignDraftRepository,
} from '../server/src/modules/design-generation';
import { createInitialDraft } from '../server/src/modules/design-generation/domain/draft/draft-state';
import { makeSyntheticJpeg } from './design-generation-campaign-fixtures.test';

const SYNTH_TOKEN = 'synth-comp-test-token-0123456789abcdef';

test('DG-COMP-01 feature gate is disabled by default, rejects unsafe production/config, and separates live vs simulated modes', async () => {
  const base = await realpath(tmpdir());
  const externalRoot = await mkdtemp(join(base, 'recut-dg-s74c-cfg-'));
  try {
    // Disabled by default -> returns undefined.
    assert.equal(parseDesignGenerationFeatureConfig({}), undefined);
    assert.equal(parseDesignGenerationFeatureConfig({ RECUT_DESIGN_GENERATION_ENABLED: 'false' }), undefined);

    // Ordinary Fastify app with no designGeneration service has zero Design routes, /health still works.
    const app = buildFastifyApp({} as never, new Map([['tok-1', 'owner-1']]), false, undefined, { documentation: false });
    try {
      const healthRes = await app.inject({ method: 'GET', url: '/api/v1/health' });
      assert.equal(healthRes.statusCode, 200);
      const disabledRes = await app.inject({
        method: 'GET',
        url: '/api/v1/projects/proj_1/design-campaign',
        headers: { authorization: 'Bearer tok-1' },
      });
      assert.equal(disabledRes.statusCode, 404);
    } finally {
      await app.close();
    }

    // Rejects activation in production.
    assert.throws(
      () =>
        parseDesignGenerationFeatureConfig({
          NODE_ENV: 'production',
          RECUT_DESIGN_GENERATION_ENABLED: 'true',
          RECUT_DESIGN_STORAGE: 'local',
          RECUT_DESIGN_STORAGE_ROOT: externalRoot,
          RECUT_DESIGN_WORKER_URL: 'https://worker.example.com',
          RECUT_DESIGN_WORKER_HOST: 'worker.example.com',
          RECUT_DESIGN_WORKER_TOKEN: SYNTH_TOKEN,
        }),
      /production/i,
    );

    // Rejects relative storage root.
    assert.throws(
      () =>
        parseDesignGenerationFeatureConfig({
          NODE_ENV: 'development',
          RECUT_DESIGN_GENERATION_ENABLED: 'true',
          RECUT_DESIGN_STORAGE: 'local',
          RECUT_DESIGN_STORAGE_ROOT: 'relative/path',
          RECUT_DESIGN_WORKER_URL: 'https://worker.example.com',
          RECUT_DESIGN_WORKER_HOST: 'worker.example.com',
          RECUT_DESIGN_WORKER_TOKEN: SYNTH_TOKEN,
        }),
      /absolute/i,
    );

    // Rejects loopback HTTP unless RECUT_DESIGN_WORKER_MODE=simulated (no silent fallback).
    assert.throws(
      () =>
        parseDesignGenerationFeatureConfig({
          NODE_ENV: 'development',
          RECUT_DESIGN_GENERATION_ENABLED: 'true',
          RECUT_DESIGN_STORAGE: 'local',
          RECUT_DESIGN_STORAGE_ROOT: externalRoot,
          RECUT_DESIGN_WORKER_URL: 'http://127.0.0.1:8189',
          RECUT_DESIGN_WORKER_TOKEN: SYNTH_TOKEN,
        }),
      /Loopback|https/i,
    );

    // Explicit live remote HTTPS config succeeds with simulated=false and pinned FLUX profile.
    const liveCfg = parseDesignGenerationFeatureConfig({
      NODE_ENV: 'development',
      RECUT_DESIGN_GENERATION_ENABLED: 'true',
      RECUT_DESIGN_STORAGE: 'local',
      RECUT_DESIGN_STORAGE_ROOT: externalRoot,
      RECUT_DESIGN_WORKER_URL: 'https://worker.example.com',
      RECUT_DESIGN_WORKER_HOST: 'worker.example.com',
      RECUT_DESIGN_WORKER_TOKEN: SYNTH_TOKEN,
    });
    assert.ok(liveCfg);
    assert.equal(liveCfg.simulated, false);
    assert.equal(liveCfg.profile.id, 'flux3-klein-int8-convrot-s2-4');

    // Explicit simulated mode succeeds with simulated=true and mock profile.
    const simCfg = parseDesignGenerationFeatureConfig({
      NODE_ENV: 'development',
      RECUT_DESIGN_GENERATION_ENABLED: 'true',
      RECUT_DESIGN_STORAGE: 'local',
      RECUT_DESIGN_STORAGE_ROOT: externalRoot,
      RECUT_DESIGN_WORKER_MODE: 'simulated',
      RECUT_DESIGN_WORKER_URL: 'http://127.0.0.1:8189',
      RECUT_DESIGN_WORKER_TOKEN: SYNTH_TOKEN,
    });
    assert.ok(simCfg);
    assert.equal(simCfg.simulated, true);
    assert.equal(simCfg.profile.id, 'mock-flux-image-v1');
  } finally {
    await rm(externalRoot, { recursive: true, force: true });
  }
});

test('DG-COMP-02 local ProductMedia blob store wiring and LocalFileDesignDraftRepository survive restart', async () => {
  const base = await realpath(tmpdir());
  const externalRoot = await mkdtemp(join(base, 'recut-dg-s74c-local-'));
  try {
    const simCfg = parseDesignGenerationFeatureConfig({
      NODE_ENV: 'development',
      RECUT_DESIGN_GENERATION_ENABLED: 'true',
      RECUT_DESIGN_STORAGE: 'local',
      RECUT_DESIGN_STORAGE_ROOT: externalRoot,
      RECUT_DESIGN_WORKER_MODE: 'simulated',
      RECUT_DESIGN_WORKER_URL: 'http://127.0.0.1:8189',
      RECUT_DESIGN_WORKER_TOKEN: SYNTH_TOKEN,
    })!;

    // Inject local MediaBlobStore into composeProductMedia without modifying default mode when absent.
    const localBlobStore = await openDesignLocalProductMediaBlobStore(simCfg);
    const pmComp = composeProductMedia({} as never, { NODE_ENV: 'development' }, {
      blobStore: localBlobStore,
      blobProvider: 'local',
    });
    assert.ok(pmComp.productMedia);

    // Without injected local blobStore, unset RECUT_MEDIA_STORAGE still fails fast in development.
    assert.throws(
      () => composeProductMedia({} as never, { NODE_ENV: 'development' }),
      /RECUT_MEDIA_STORAGE is unset/,
    );

    // Verify blob put/get/delete directly on external local store.
    const jpg = await makeSyntheticJpeg();
    const key = 'recut/dev/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222';
    await localBlobStore.put(key, jpg, 'image/jpeg');
    assert.ok((await localBlobStore.get(key, 'image/jpeg')).equals(jpg));
    await localBlobStore.delete(key);

    // Verify LocalFileDesignDraftRepository persists across re-open (restart).
    const repo1 = await openLocalFileDesignDraftRepository({ root: externalRoot });
    const nowIso = new Date().toISOString();
    const initial = createInitialDraft({
      id: 'camp_restart_01',
      projectId: 'proj_restart_01',
      productId: 'prod_restart_01',
      ownerUserId: 'owner_1',
      title: 'Dew Cleanser',
      nowIso,
    });
    const ensured = await repo1.ensureDraft(initial);
    assert.equal(ensured.created, true);

    const repo2 = await openLocalFileDesignDraftRepository({ root: externalRoot });
    const reloaded = await repo2.findByProject('proj_restart_01', 'owner_1');
    assert.ok(reloaded);
    assert.equal(reloaded.id, 'camp_restart_01');
    assert.equal(reloaded.title, 'Dew Cleanser');
    assert.equal(await repo2.findByProject('proj_restart_01', 'owner_2'), undefined);
  } finally {
    await rm(externalRoot, { recursive: true, force: true });
  }
});

