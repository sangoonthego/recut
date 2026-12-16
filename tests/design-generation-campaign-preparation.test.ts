import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { BaselineAiPreparationAdapter } from '../server/src/modules/design-generation/adapters/outbound/ai/baseline-preparation-adapter';
import { SharpReferenceProcessor } from '../server/src/modules/design-generation/adapters/outbound/image/reference-normalizer';
import { InMemoryCampaignJobRepository } from '../server/src/modules/design-generation/adapters/outbound/persistence/in-memory-campaign-store';
import { openLocalDesignArtifactStore } from '../server/src/modules/design-generation/adapters/outbound/storage/local-artifact-store';
import { createCampaignGeneration } from '../server/src/modules/design-generation/application/campaign/create-generation';
import { prepareCampaignGeneration } from '../server/src/modules/design-generation/application/campaign/prepare-generation';
import type { CampaignThemeId } from '../server/src/modules/design-generation/domain/campaign/asset-state';
import { DesignCampaignError } from '../server/src/modules/design-generation/domain/campaign/campaign-errors';
import {
  FakeProductMediaReader,
  InMemoryDesignArtifactRepository,
  SYNTH_PROFILE,
  makeReferenceMetadata,
  makeSyntheticJpeg,
  makeSyntheticProductContext,
} from './design-generation-campaign-fixtures.test';

const ALL_SIX_THEMES: readonly CampaignThemeId[] = [
  'sculptural-luxury',
  'optical-art',
  'botanical-editorial',
  'abstract-liquid',
  'clinical-science',
  'modern-bold',
];

async function withPrepHarness(
  fn: (ctx: {
    readonly dir: string;
    readonly reader: FakeProductMediaReader;
    readonly repo: InMemoryCampaignJobRepository;
    readonly artifacts: InMemoryDesignArtifactRepository;
    readonly deps: Parameters<typeof createCampaignGeneration>[0];
  }) => Promise<void>,
): Promise<void> {
  const base = await realpath(tmpdir());
  const dir = await mkdtemp(join(base, 'recut-dg-s74b-prep-'));
  try {
    const store = await openLocalDesignArtifactStore({ root: dir });
    const reader = new FakeProductMediaReader();
    const repo = new InMemoryCampaignJobRepository();
    const artifacts = new InMemoryDesignArtifactRepository();
    await fn({
      dir,
      reader,
      repo,
      artifacts,
      deps: {
        repository: repo,
        mediaReader: reader,
        referenceProcessor: new SharpReferenceProcessor(),
        artifactStore: store,
        artifactRepository: artifacts,
        aiPreparation: new BaselineAiPreparationAdapter(),
      },
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('DG-CAMP-PREP-01 prepares dynamic non-Good-Molecules product across all six canonical themes', async () => {
  await withPrepHarness(async ({ reader, deps }) => {
    const jpg = await makeSyntheticJpeg(165, 200, 225);
    const media = reader.register({
      ownerUserId: 'user-1',
      projectId: 'proj-1',
      mediaId: 'med_jar_01',
      bytes: jpg,
    });

    const digests = new Set<string>();
    for (const themeId of ALL_SIX_THEMES) {
      const prepared = await prepareCampaignGeneration(deps, {
        ownerUserId: 'user-1',
        projectId: 'proj-1',
        campaignId: `camp_${themeId.replace(/-/g, '_')}`,
        themeId,
        requestedRoles: ['hero'],
        primaryMediaId: 'med_jar_01',
        context: makeSyntheticProductContext({ themeId, requestedRoles: ['hero'] }),
        mediaReferences: [
          {
            mediaId: 'med_jar_01',
            metadata: makeReferenceMetadata({ mediaId: 'med_jar_01', sha256: media.sha256, roles: ['FRONT'] }),
          },
        ],
        profile: SYNTH_PROFILE,
      });

      assert.equal(prepared.snapshot.themeId, themeId);
      assert.equal(prepared.slots.length, 1);
      assert.equal(prepared.slots[0]!.effectiveRole, 'hero');
      const promptText = String((prepared.slots[0]!.spec.specPayload as { prompt: { text: string } }).prompt.text);
      assert.ok(!/good molecules/i.test(promptText), 'Dynamic campaign must never embed Good Molecules fixture copy');
      assert.ok(/Solara Calm Barrier Moisturizer/i.test(promptText));
      digests.add(prepared.snapshot.preparationDigest);
    }
    assert.equal(digests.size, 6, 'Each canonical theme must produce a distinct preparationDigest');
  });
});

test('DG-CAMP-PREP-02 enforces packaging fallback ack, missing texture ineligibility, and 1/3/5 role collections', async () => {
  await withPrepHarness(async ({ reader, deps }) => {
    const primaryJpg = await makeSyntheticJpeg(200, 210, 220);
    const textureJpg = await makeSyntheticJpeg(245, 240, 235);
    const medPrimary = reader.register({ ownerUserId: 'user-1', projectId: 'proj-1', mediaId: 'med_p1', bytes: primaryJpg });
    const medTexture = reader.register({ ownerUserId: 'user-1', projectId: 'proj-1', mediaId: 'med_tex1', bytes: textureJpg });

    // Packaging fallback without explicit ack must fail closed.
    await assert.rejects(
      () =>
        prepareCampaignGeneration(deps, {
          ownerUserId: 'user-1',
          projectId: 'proj-1',
          campaignId: 'camp_fb_no_ack',
          themeId: 'clinical-science',
          requestedRoles: ['hero', 'packaging', 'lifestyle'],
          primaryMediaId: 'med_p1',
          context: makeSyntheticProductContext({ themeId: 'clinical-science', requestedRoles: ['hero', 'packaging', 'lifestyle'] }),
          mediaReferences: [
            { mediaId: 'med_p1', metadata: makeReferenceMetadata({ mediaId: 'med_p1', sha256: medPrimary.sha256, roles: ['FRONT'] }) },
          ],
          profile: SYNTH_PROFILE,
        }),
      (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_FALLBACK_REQUIRED',
    );

    // Packaging fallback WITH explicit ack succeeds with effectiveRole alternate-hero.
    const threeRoles = await prepareCampaignGeneration(deps, {
      ownerUserId: 'user-1',
      projectId: 'proj-1',
      campaignId: 'camp_fb_ack',
      themeId: 'clinical-science',
      requestedRoles: ['hero', 'packaging', 'lifestyle'],
      primaryMediaId: 'med_p1',
      context: makeSyntheticProductContext({ themeId: 'clinical-science', requestedRoles: ['hero', 'packaging', 'lifestyle'] }),
      mediaReferences: [
        { mediaId: 'med_p1', metadata: makeReferenceMetadata({ mediaId: 'med_p1', sha256: medPrimary.sha256, roles: ['FRONT'] }) },
      ],
      acknowledgedFallbackRoles: ['packaging'],
      profile: SYNTH_PROFILE,
    });
    assert.deepEqual(
      threeRoles.slots.map(s => `${s.requestedRole}->${s.effectiveRole}`),
      ['hero->hero', 'packaging->alternate-hero', 'lifestyle->lifestyle'],
    );

    // Missing TEXTURE evidence must fail with DESIGN_CAMPAIGN_ROLE_INELIGIBLE (no invented fallback).
    await assert.rejects(
      () =>
        prepareCampaignGeneration(deps, {
          ownerUserId: 'user-1',
          projectId: 'proj-1',
          campaignId: 'camp_no_tex',
          themeId: 'sculptural-luxury',
          requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
          primaryMediaId: 'med_p1',
          context: makeSyntheticProductContext({
            themeId: 'sculptural-luxury',
            requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
          }),
          mediaReferences: [
            { mediaId: 'med_p1', metadata: makeReferenceMetadata({ mediaId: 'med_p1', sha256: medPrimary.sha256, roles: ['FRONT'] }) },
          ],
          acknowledgedFallbackRoles: ['packaging'],
          profile: SYNTH_PROFILE,
        }),
      (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_ROLE_INELIGIBLE',
    );

    // 5-asset collection succeeds when verified TEXTURE reference is provided.
    const fiveRoles = await prepareCampaignGeneration(deps, {
      ownerUserId: 'user-1',
      projectId: 'proj-1',
      campaignId: 'camp_five_ok',
      themeId: 'sculptural-luxury',
      requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
      primaryMediaId: 'med_p1',
      context: makeSyntheticProductContext({
        themeId: 'sculptural-luxury',
        requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
      }),
      mediaReferences: [
        { mediaId: 'med_p1', metadata: makeReferenceMetadata({ mediaId: 'med_p1', sha256: medPrimary.sha256, roles: ['FRONT'] }) },
        { mediaId: 'med_tex1', metadata: makeReferenceMetadata({ mediaId: 'med_tex1', sha256: medTexture.sha256, roles: ['TEXTURE'] }) },
      ],
      acknowledgedFallbackRoles: ['packaging'],
      profile: SYNTH_PROFILE,
    });
    assert.equal(fiveRoles.slots.length, 5);
  });
});

test('DG-CAMP-PREP-03 rejects unauthorized media, mismatched SHA-256, eligibility mismatch, and freezes immutable snapshot', async () => {
  await withPrepHarness(async ({ reader, deps }) => {
    const jpg = await makeSyntheticJpeg();
    const media = reader.register({ ownerUserId: 'user-1', projectId: 'proj-1', mediaId: 'med_1', bytes: jpg });

    // Unauthorized owner
    await assert.rejects(
      () =>
        prepareCampaignGeneration(deps, {
          ownerUserId: 'user-2',
          projectId: 'proj-1',
          campaignId: 'camp_unauth',
          themeId: 'modern-bold',
          requestedRoles: ['hero'],
          primaryMediaId: 'med_1',
          context: makeSyntheticProductContext({ themeId: 'modern-bold', requestedRoles: ['hero'] }),
          mediaReferences: [
            { mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: media.sha256, roles: ['FRONT'] }) },
          ],
          profile: SYNTH_PROFILE,
        }),
      (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_MEDIA_UNAUTHORIZED',
    );

    // Metadata SHA mismatch
    await assert.rejects(
      () =>
        prepareCampaignGeneration(deps, {
          ownerUserId: 'user-1',
          projectId: 'proj-1',
          campaignId: 'camp_bad_sha',
          themeId: 'modern-bold',
          requestedRoles: ['hero'],
          primaryMediaId: 'med_1',
          context: makeSyntheticProductContext({ themeId: 'modern-bold', requestedRoles: ['hero'] }),
          mediaReferences: [
            { mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: '0'.repeat(64), roles: ['FRONT'] }) },
          ],
          profile: SYNTH_PROFILE,
        }),
      (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_MEDIA_MISMATCH',
    );

    // Eligibility digest mismatch
    await assert.rejects(
      () =>
        prepareCampaignGeneration(deps, {
          ownerUserId: 'user-1',
          projectId: 'proj-1',
          campaignId: 'camp_bad_elig',
          themeId: 'modern-bold',
          requestedRoles: ['hero'],
          primaryMediaId: 'med_1',
          context: makeSyntheticProductContext({ themeId: 'modern-bold', requestedRoles: ['hero'] }),
          mediaReferences: [
            { mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: media.sha256, roles: ['FRONT'] }) },
          ],
          expectedEligibilityDigest: 'f'.repeat(64),
          profile: SYNTH_PROFILE,
        }),
      (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_ELIGIBILITY_MISMATCH',
    );

    // Immutable snapshot: mutating caller arrays after admission cannot alter persisted snapshot.
    const mutableRoles: ('hero' | 'artistic')[] = ['hero'];
    const created = await createCampaignGeneration(deps, {
      ownerUserId: 'user-1',
      projectId: 'proj-1',
      campaignId: 'camp_immut',
      idempotencyKey: 'idem-immut-1',
      themeId: 'modern-bold',
      requestedRoles: mutableRoles,
      primaryMediaId: 'med_1',
      context: makeSyntheticProductContext({ themeId: 'modern-bold', requestedRoles: mutableRoles }),
      mediaReferences: [
        { mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: media.sha256, roles: ['FRONT'] }) },
      ],
      profile: SYNTH_PROFILE,
    });
    mutableRoles.push('artistic');
    assert.deepEqual(created.state.snapshot.requestedRoles, ['hero']);
    assert.ok(Object.isFrozen(created.state.snapshot));
    assert.ok(Object.isFrozen(created.state.slots));
  });
});
