import type { CompilerInput, WorkerProfile } from './contract';
import { compileImagePrompt, compilerInputDigest } from './compiler';
import { selectReferences, type AvailableReference } from './references';
import fixtureData from './good-molecules-fixture.json';
import mockProfile from '../../design-worker/mock-profile.json';

type FixtureReference = AvailableReference & { path: string; mime: string };

export function prepareBaseline(profile: WorkerProfile = mockProfile.capabilities as WorkerProfile,
  sampling: Pick<CompilerInput['inference'], 'steps' | 'guidance' | 'sampler' | 'scheduler'> = mockProfile.settings,
  baselineHeroSeed?: number) {
  const context = fixtureData.context as CompilerInput['context'];
  const plan = fixtureData.plan as CompilerInput['plan'];
  const references = fixtureData.references as FixtureReference[];
  const byId = new Map(references.map(reference => [reference.metadata.mediaId, reference]));
  return {
    evidence: fixtureData.evidence,
    slots: plan.assets.map((asset, index) => {
      const bindings = selectReferences({ asset, references, primaryMediaId: fixtureData.primaryMediaId,
        profile, acknowledgedFallbackRoles: [] });
      const payload = {
        context, plan, bindings, slotId: asset.slotId,
        modelProfileId: profile.id, workflowDigest: profile.workflowDigest, modelDigest: profile.modelDigest,
        limits: { maxPromptBytes: profile.maxPromptBytes, maxPromptTokens: 2800, constraintsVersion: 'design-image-baseline.v1' },
        inference: { ...sampling, ...profile.sizes[0], seed: (baselineHeroSeed ?? 41) + index },
      };
      return {
        spec: compileImagePrompt({ ...payload, inputDigest: compilerInputDigest(payload) }),
        references: bindings.map(binding => {
          const reference = byId.get(binding.mediaId)!;
          return { path: reference.path, mime: reference.mime };
        }),
      };
    }),
  };
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('/design-generation/prepare-baseline.ts')
  || process.argv[1] === 'ai/src/design-generation/prepare-baseline.ts') {
  try {
    if (process.argv.includes('--profile-stdin')) {
      let size = 0;
      const chunks: Buffer[] = [];
      for await (const chunk of process.stdin) {
        size += chunk.length;
        if (size > 65536) throw new Error('DESIGN_PROFILE_INPUT_LIMIT');
        chunks.push(chunk);
      }
      const { capabilities, settings, baselineHeroSeed } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      process.stdout.write(JSON.stringify(prepareBaseline(capabilities, settings, baselineHeroSeed)) + '\n');
    } else {
      process.stdout.write(JSON.stringify(prepareBaseline()) + '\n');
    }
  } catch {
    process.stderr.write('DESIGN_BASELINE_PREPARATION_FAILED\n');
    process.exitCode = 1;
  }
}
