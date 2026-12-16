import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixtures from '../../contracts/fixtures/design-generation-v1.json';
import fixture from '../src/design-generation/good-molecules-fixture.json';
import historical from '../design-worker/flux3-int8-convrot-profile.json';
import mock from '../design-worker/mock-profile.json';
import { compileImagePrompt, compilerInputDigest } from '../src/design-generation/compiler';
import { designDigest, validateDesign, type CompilerInput, type WorkerProfile } from '../src/design-generation/contract';
import { prepareBaseline } from '../src/design-generation/prepare-baseline';
import { selectReferences, type AvailableReference } from '../src/design-generation/references';

const profile = mock.capabilities as WorkerProfile;
const references = fixture.references as AvailableReference[];
const plan = fixture.plan as CompilerInput['plan'];
const baseline = { references, profile, primaryMediaId: fixture.primaryMediaId, acknowledgedFallbackRoles: [] };
const [hero, packaging, , , texture] = plan.assets;

function compilerInput(slotId = hero.slotId): Omit<CompilerInput, 'inputDigest'> {
  const ready = prepareBaseline().slots.find(item => item.spec.slotId === slotId)!.spec;
  return {
    context: structuredClone(fixture.context) as CompilerInput['context'], plan: structuredClone(plan),
    slotId, bindings: structuredClone(ready.bindings), inference: { ...ready.inference },
    limits: { constraintsVersion: 'local', maxPromptBytes: 2800, maxPromptTokens: 2800 },
    modelProfileId: ready.modelProfileId, modelDigest: ready.modelDigest, workflowDigest: ready.workflowDigest,
  };
}

function compile(input: Omit<CompilerInput, 'inputDigest'>) {
  return compileImagePrompt({ ...input, inputDigest: compilerInputDigest(input) });
}

test('DG-AI-01 builds five synthetic fixture assets with deterministic roles, digests and prompt instructions', () => {
  const result = prepareBaseline();
  assert.deepEqual(result, prepareBaseline());
  assert.deepEqual(result.slots.map(slot => slot.spec.effectiveRole), ['hero', 'packaging', 'lifestyle', 'artistic', 'texture']);
  for (const { spec } of result.slots) {
    const { specDigest, ...rest } = spec;
    assert.equal(designDigest(rest), specDigest);
    assert.match(spec.prompt.text, /Good Molecules Discoloration Correcting Serum/);
    assert.match(spec.prompt.text, /Botanical|botanical/);
    assert.match(spec.prompt.text, /no slogans, claims, captions, watermarks/);
  }
  assert.equal(new Set(result.slots.map(item => item.spec.prompt.textDigest)).size, 5);
  assert.match(result.evidence, /^SYNTHETIC/);
});

test('DG-AI-02 reference choice honors primary, role requirements and deterministic ordering', () => {
  const first = selectReferences({ ...baseline, asset: packaging });
  const second = selectReferences({ ...baseline, references: [...references].reverse(), asset: packaging });
  assert.deepEqual(first, second);
  assert.deepEqual(first.map(({ slot, role }) => [slot, role]), [[1, 'FRONT'], [2, 'PACKAGING']]);
  assert.equal(selectReferences({ ...baseline, asset: texture }).at(1)?.role, 'TEXTURE');
  const onlyUnknown = references.find(item => item.metadata.roles.includes('UNCLASSIFIED'))!;
  const noFront = { ...hero, requiredReferences: [], preferredReferences: [] };
  assert.equal(selectReferences({ ...baseline, references: [onlyUnknown], asset: noFront })[0].role, 'UNCLASSIFIED');
  assert.throws(() => selectReferences({ ...baseline, asset: packaging, profile: { ...profile, maxReferences: 1 } }),
    /DESIGN_REFERENCE_REQUIRED/);
  assert.throws(() => selectReferences({ ...baseline, asset: texture, profile: { ...profile, maxTotalReferenceBytes: 1 } }),
    /DESIGN_REFERENCE_LIMIT/);
});

test('DG-AI-03 prevents silent fallback and inconsistent derivative hashes', () => {
  const withoutCarton = references.filter(item => !item.metadata.roles.includes('PACKAGING'));
  const alternate = { ...hero, requestedRole: 'packaging', effectiveRole: 'alternate-hero' } as const;
  assert.throws(() => selectReferences({ ...baseline, asset: packaging, references: withoutCarton }), /DESIGN_REFERENCE_REQUIRED/);
  assert.throws(() => selectReferences({ ...baseline, asset: alternate, references: withoutCarton }), /DESIGN_FALLBACK_NOT_ACKNOWLEDGED/);
  assert.throws(() => selectReferences({ ...baseline, asset: alternate, acknowledgedFallbackRoles: ['packaging'] }),
    /DESIGN_FALLBACK_NOT_ELIGIBLE/);
  const selected = selectReferences({ ...baseline, asset: alternate, references: withoutCarton, acknowledgedFallbackRoles: ['packaging'] });
  assert.ok(selected.every(item => item.role !== 'PACKAGING'));
  const corrupted = [{ ...references[0], derivativeSha256: 'c'.repeat(64) }, ...references.slice(1)];
  assert.throws(() => selectReferences({ ...baseline, asset: hero, references: corrupted }), /DESIGN_REFERENCE_INTEGRITY/);
});

test('DG-AI-04 compiler varies with product, theme and slot while validating immutable input', () => {
  const original = compilerInput();
  const name = compilerInput();
  name.context.profile.facts.name = 'A Different Serum';
  const theme = compilerInput();
  theme.plan.theme.themeId = theme.context.settings.themeId = 'clinical-science';
  assert.match(compile(name).prompt.text, /A Different Serum/);
  assert.notEqual(compile(original).prompt.textDigest, compile(name).prompt.textDigest);
  assert.notEqual(compile(original).prompt.textDigest, compile(theme).prompt.textDigest);
  assert.notEqual(compile(original).prompt.textDigest, compile(compilerInput('texture')).prompt.textDigest);
  assert.throws(() => compileImagePrompt({ ...original, inputDigest: '1'.repeat(64) }), /DIGEST_MISMATCH/);
  const bad = compilerInput('packaging');
  bad.bindings = [...bad.bindings].reverse();
  assert.throws(() => compile(bad), /REFERENCE_BINDINGS_INVALID/);
  assert.throws(() => compile({ ...original, limits: { ...original.limits, maxPromptBytes: 20 } }), /DESIGN_PROMPT_LIMIT/);
});

test('DG-AI-05 the standalone Worker request stays compatible with the pinned contract digest', () => {
  const value = fixtures.valid.find(item => item.caseId === 'WORKER-SUBMIT')!.value;
  const request = validateDesign<Record<string, unknown>>('Request', value, 'worker');
  const { requestDigest, ...payload } = request;
  assert.equal(designDigest(payload), requestDigest);
  assert.throws(() => validateDesign('Request', { ...request, untrustedGraph: {} }, 'worker'), /DESIGN_SCHEMA_INVALID/);
});

test('DG-AI-06 the historical profile prepares a contract-valid Hero using its own pins and baseline sampling', () => {
  const { capabilities, settings, baselineHeroSeed, templates, models } = historical;
  const liveProfile = validateDesign<WorkerProfile>('Profile', capabilities, 'worker');
  const { spec, references } = prepareBaseline(liveProfile, settings, baselineHeroSeed).slots[0];
  assert.equal(spec.modelProfileId, 'flux3-klein-int8-convrot-s2-4');
  assert.equal(spec.modelDigest, designDigest(models));
  assert.equal(spec.workflowDigest, designDigest(templates));
  assert.deepEqual(spec.inference, { width: 1024, height: 1024, seed: 42, ...settings });
  assert.deepEqual(spec.bindings.map(ref => ref.slot), [1, 2]);
  assert.equal(references.length, 2);
  const { specDigest, ...payload } = spec;
  assert.equal(designDigest(payload), specDigest);
  assert.equal(prepareBaseline().slots[0].spec.inference.seed, 41);
});
