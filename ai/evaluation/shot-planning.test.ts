import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { preparationScenario } from './generation-preparation-fixtures';
import { planShots, validateShotManifest } from '../src/generation-preparation/shot-planning';
import { PreparationError, type ShotManifest, type ShotPlanningInput } from '../src/generation-preparation/types';
import { sha256, validateGenerationContext } from '../src/local-foundation/context';

let original: Promise<ShotPlanningInput> | undefined;
const scenario = async () => structuredClone(await (original ??= preparationScenario()));
function reject(input: ShotPlanningInput, code: string) {
  assert.throws(() => planShots(input), (error: unknown) => error instanceof PreparationError && error.code === code);
}
function issue(manifest: ShotManifest, input: ShotPlanningInput, code: string) {
  assert.ok(validateShotManifest(manifest, input).some(item => item.code === code), code);
}
function rebind(input: ShotPlanningInput) {
  input.validated = validateGenerationContext(input.validated.context);
  input.foundation.context = structuredClone(input.validated.identity);
  input.foundation.intake.context = structuredClone(input.validated.identity);
  input.foundation.grounding.context = structuredClone(input.validated.identity);
  input.foundation.grounding.sourceFacts = structuredClone(input.validated.context.profile.facts);
}

test('S04-P01 every source scene and exact approved content are preserved', async () => {
  const input = await scenario(), manifest = planShots(input), scenes = input.validated.context.approvedScript.content.scenes;
  assert.equal(manifest.canonicalShots.length, 6);
  assert.deepEqual(manifest.canonicalShots.map(shot => shot.originalScene), scenes);
  assert.deepEqual(validateShotManifest(manifest, input), []);
});
test('S04-P02 source ordering and existing functional roles are unchanged', async () => {
  const input = await scenario(), shots = planShots(input).canonicalShots;
  assert.deepEqual(shots.map(shot => shot.role), input.validated.context.approvedScript.content.scenes.map(scene => scene.functionalRole));
  assert.deepEqual(shots.map(shot => shot.order), [0, 1, 2, 3, 4, 5]);
});
test('S04-P03 continuity and integer-millisecond source boundaries remain exact', async () => {
  const shots = planShots(await scenario()).canonicalShots;
  shots.forEach((shot, index) => { assert.equal(shot.startSeconds, index * 2.5); assert.equal(shot.endSeconds, (index + 1) * 2.5); });
});
test('S04-P04 canonical duration stays fifteen seconds independently of the research probe', async () => {
  const manifest = planShots(await scenario());
  assert.equal(manifest.durationSeconds, 15); assert.equal(manifest.canonicalShots.at(-1)!.endSeconds, 15);
  assert.equal(manifest.researchProbes[0].generationDurationSeconds, 5);
});
test('S04-P05 manifest-local shot IDs remain stable and unique across repeated planning', async () => {
  const input = await scenario(), first = planShots(input), second = planShots(input);
  assert.deepEqual(first.canonicalShots.map(shot => shot.id), second.canonicalShots.map(shot => shot.id));
  assert.equal(new Set(first.canonicalShots.map(shot => shot.id)).size, 6);
});
test('S04-P06 each shot pins its exact parent Script scene and source revision', async () => {
  const input = await scenario(), script = input.validated.context.approvedScript;
  planShots(input).canonicalShots.forEach((shot, index) => {
    assert.equal(shot.parentSceneId, script.content.scenes[index].id);
    assert.deepEqual(shot.provenance, { scriptId: script.id, version: script.version, revision: script.revision,
      scenePointer: '/content/scenes/' + index });
  });
});
test('S04-P07 product visibility and all six S03 identity locks retain evidence references', async () => {
  const input = await scenario(), shots = planShots(input).canonicalShots;
  shots.forEach((shot, index) => {
    assert.equal(shot.productVisible, input.validated.context.approvedScript.content.scenes[index].productDirection.visible);
    assert.equal(shot.identityLocks.length, 6);
    shot.identityLocks.forEach(lock => {
      const comparison = input.foundation.grounding.comparisons.find(row => row.attribute === lock.attribute)!;
      assert.equal(lock.value, comparison.expected); assert.deepEqual(lock.evidenceRefs, comparison.evidenceRefs);
    });
  });
});
test('S04-P08 missing/unknown grounding attributes become explicit null locks requiring review', async () => {
  const input = await scenario();
  input.foundation.grounding.comparisons = input.foundation.grounding.comparisons.filter(row => row.attribute !== 'labelColor');
  input.foundation.grounding.comparisons.find(row => row.attribute === 'bottleColor')!.status = 'UNKNOWN';
  const manifest = planShots(input); assert.equal(manifest.readiness, 'NEEDS_REVIEW');
  for (const attribute of ['labelColor', 'bottleColor']) {
    const lock = manifest.canonicalShots[0].identityLocks.find(row => row.attribute === attribute)!;
    assert.equal(lock.status, 'UNKNOWN'); assert.equal(lock.value, null);
  }
  assert.ok(manifest.issues.some(item => item.code === 'S04_IDENTITY_ATTRIBUTE_UNKNOWN'));
});
test('S04-P09 no unsupported marketing copy is introduced into derived shots or probe', async () => {
  const input = await scenario(), manifest = planShots(input), generated = JSON.stringify(manifest);
  for (const claim of input.foundation.grounding.unsupportedClaims) assert.equal(generated.includes(claim.value), false);
  assert.equal(manifest.readiness, 'NEEDS_REVIEW'); assert.equal(manifest.executionReady, false);
  assert.ok(manifest.canonicalShots[0].reviewFlags.some(flag => /clinical|advertising/i.test(flag)));
});
test('S04-P10 research-hero-01 selects PRODUCT_REVEAL without becoming an approved revision', async () => {
  const manifest = planShots(await scenario()), probe = manifest.researchProbes[0];
  const parent = manifest.canonicalShots.find(shot => shot.id === probe.parentShotId)!;
  assert.equal(probe.id, 'research-hero-01'); assert.equal(parent.role, 'PRODUCT_REVEAL');
  assert.equal(probe.parentSceneId, parent.parentSceneId); assert.equal(probe.originalDurationSeconds, 2.5);
  assert.equal(probe.generationDurationSeconds, 5); assert.equal(probe.productOnly, true);
  assert.equal(probe.approvedScriptRevision, false); assert.match(probe.compositionInstructions, /trim.*\[0, 2\.5\]/);
  assert.match(probe.rationale, /not.*approved Script revision/);
});
test('S04-P11 camera motion is constrained, product-static and explicitly unmeasured', async () => {
  const shots = planShots(await scenario()).canonicalShots;
  for (const shot of shots) {
    assert.equal(shot.motion.product, 'static');
    assert.ok(['static', 'gentle-push-in'].includes(shot.motion.camera));
    assert.match(shot.motion.evaluation, /unmeasured/);
  }
});
test('S04-P12 deterministic output is detached and never mutates accepted upstream data', async () => {
  const input = await scenario(), before = structuredClone(input), first = planShots(input);
  assert.deepEqual(planShots(input), first); assert.deepEqual(input, before);
  first.canonicalShots[0].originalScene.visualDirection = 'Detached mutation'; first.canonicalShots[0].identityLocks[0].value = 'other';
  assert.deepEqual(input, before); assert.notDeepEqual(planShots(input), first);
});
test('S04-P13 approved audio/captions remain later-composition dependencies', async () => {
  const input = await scenario(); planShots(input).canonicalShots.forEach((shot, index) => {
    assert.equal(shot.audio.handling, 'later-composition');
    assert.equal(shot.audio.voiceOver, input.validated.context.approvedScript.content.scenes[index].voiceOver);
    assert.equal(shot.audio.onScreenText, input.validated.context.approvedScript.content.scenes[index].onScreenText);
  });
});
test('S04-P14 supplied-byte identity is preserved separately from JSON snapshot binding', async () => {
  const input = await scenario(), bytes = Buffer.from(JSON.stringify(input.validated.context, null, 2));
  input.validated = validateGenerationContext(input.validated.context, bytes);
  input.foundation.context = structuredClone(input.validated.identity); input.foundation.intake.context = structuredClone(input.validated.identity);
  input.foundation.grounding.context = structuredClone(input.validated.identity);
  const manifest = planShots(input); assert.equal(manifest.context.contextSha256, sha256(bytes));
  assert.equal(manifest.inputHashes.contextJson, input.validated.contextJsonSha256);
  assert.notEqual(manifest.inputHashes.context, manifest.inputHashes.contextJson);
});
test('S04-P15 verified alpha-WebP source media is retained without a source-PNG assumption', async () => {
  const input = await scenario(), hero = input.foundation.intake.assets[0];
  const bytes = await sharp(hero.bytes).webp({ lossless: true }).toBuffer();
  hero.bytes = bytes; hero.byteLength = bytes.length; hero.sha256 = sha256(bytes); hero.mediaType = 'image/webp'; hero.metadata.format = 'webp';
  input.validated.context.assets[0].sha256 = hero.sha256; input.validated.context.assets[0].mediaType = 'image/webp';
  input.foundation.prepared.sourceSha256 = hero.sha256; input.foundation.grounding.sourceImageSha256 = hero.sha256;
  input.foundation.grounding.observations.source.forEach(observation => { observation.source.assetSha256 = hero.sha256; });
  rebind(input); const manifest = planShots(input);
  assert.equal(manifest.assets.source.path, 'assets/product-source.webp'); assert.equal(manifest.assets.source.mediaType, 'image/webp');
});
test('S04-P16 explicit movement prohibitions preserve supported constrained camera directions', async () => {
  for (const [direction, camera] of [
    ['Static camera; no orbit or product rotation.', 'static'],
    ['Gentle push-in without orbit, spin or product rotation.', 'gentle-push-in'],
    ['Slow lateral movement; no camera tilt.', 'limited-lateral'],
  ]) {
    const input = await scenario(); input.validated.context.approvedScript.content.scenes[0].cameraDirection = direction;
    rebind(input); assert.equal(planShots(input).canonicalShots[0].motion.camera, camera);
  }
});

test('S04-N01 dropped, reordered or remapped scenes fail derived validation', async () => {
  const input = await scenario();
  const dropped = planShots(input); dropped.canonicalShots.pop(); issue(dropped, input, 'S04_SCENE_COUNT_CHANGED');
  const reordered = planShots(input); reordered.canonicalShots.reverse(); issue(reordered, input, 'S04_PARENT_MAPPING_CHANGED');
  const remapped = planShots(input); remapped.canonicalShots[0].parentSceneId = 'unrelated'; issue(remapped, input, 'S04_PARENT_MAPPING_CHANGED');
});
test('S04-N02 gap, overlap and changed overall duration cannot pass manifest review', async () => {
  const input = await scenario();
  for (const change of [0.1, -0.1]) {
    const manifest = planShots(input); manifest.canonicalShots[1].startSeconds += change; issue(manifest, input, 'S04_TIMELINE_CHANGED');
  }
  const duration = planShots(input); duration.durationSeconds = 30; issue(duration, input, 'S04_TIMELINE_CHANGED');
});
test('S04-N03 source timing corruption is invalid upstream rather than silently repaired', async () => {
  const input = await scenario(); input.validated.context.approvedScript.content.scenes[1].startSeconds += 0.1;
  reject(input, 'S04_CONTEXT_INVALID');
});
test('S04-N04 duplicate shot IDs and altered source content are rejected', async () => {
  const input = await scenario(), ids = planShots(input); ids.canonicalShots[1].id = ids.canonicalShots[0].id;
  issue(ids, input, 'S04_SHOT_ID_CHANGED');
  const content = planShots(input); content.canonicalShots[0].originalScene.voiceOver = 'Invented copy'; issue(content, input, 'S04_SCRIPT_CONTENT_CHANGED');
});
test('S04-N05 dropped identity locks, product visibility and framing fail review', async () => {
  const input = await scenario(), locks = planShots(input); locks.canonicalShots[0].identityLocks.pop(); issue(locks, input, 'S04_IDENTITY_LOCK_CHANGED');
  const visibility = planShots(input); visibility.canonicalShots[0].productVisible = false; issue(visibility, input, 'S04_PRODUCT_REQUIREMENT_CHANGED');
});
test('S04-N06 contradictory motion and unapproved generated visual copy are rejected', async () => {
  const input = await scenario(), motion = planShots(input);
  motion.canonicalShots[3].motion.camera = 'static'; issue(motion, input, 'S04_MOTION_CONTRADICTION');
  const copy = planShots(input); copy.canonicalShots[0].visualAction += ' Clinically proven 99% improvement.';
  issue(copy, input, 'S04_CREATIVE_CONTENT_CHANGED');
});
test('S04-N07 contradictory accepted camera directions block planning without rewriting source', async () => {
  const input = await scenario(); input.validated.context.approvedScript.content.scenes[0].cameraDirection = 'Static camera and a gentle push-in';
  rebind(input); reject(input, 'S04_CAMERA_CONTRADICTION');
});
test('S04-N08 stale context snapshots and foundation identities fail with stable upstream codes', async () => {
  const snapshot = await scenario(); snapshot.validated.context.profile.facts.summary += ' Changed'; reject(snapshot, 'S04_CONTEXT_SNAPSHOT_MISMATCH');
  const identity = await scenario(); identity.foundation.context.scriptRevision++; reject(identity, 'S04_FOUNDATION_IDENTITY_MISMATCH');
});
test('S04-N09 actual source/reference/mask byte hashes cannot be substituted', async () => {
  const source = await scenario(); source.foundation.intake.assets[0].bytes[0] ^= 1; reject(source, 'S04_SOURCE_ASSET_MISMATCH');
  for (const key of ['referencePng', 'maskPng'] as const) {
    const input = await scenario(); input.foundation.prepared[key][0] ^= 1; reject(input, 'S04_PREPARED_ASSET_MISMATCH');
  }
});
test('S04-N10 mismatched S03 source facts, image hashes and blocked grounding cannot plan', async () => {
  const facts = await scenario(); facts.foundation.grounding.sourceFacts.name = 'Another product'; reject(facts, 'S04_GROUNDING_LINEAGE_MISMATCH');
  const hash = await scenario(); hash.foundation.grounding.maskSha256 = '0'.repeat(64); reject(hash, 'S04_GROUNDING_LINEAGE_MISMATCH');
  const blocked = await scenario(); blocked.foundation.grounding.readiness = blocked.foundation.creativeReadiness = 'BLOCKED';
  reject(blocked, 'S04_GROUNDING_BLOCKED');
});
test('S04-N11 contradictions and inconsistent MATCH rows are invalid upstream', async () => {
  const contradiction = await scenario(); contradiction.foundation.grounding.comparisons[0].status = 'CONTRADICTION'; reject(contradiction, 'S04_GROUNDING_BLOCKED');
  const mismatch = await scenario(); mismatch.foundation.grounding.comparisons[0].preparedValue = 'Different product'; reject(mismatch, 'S04_GROUNDING_COMPARISON_INVALID');
});
test('S04-N12 research probe retiming, source revision promotion and parent changes are rejected', async () => {
  const input = await scenario();
  for (const change of [(m: ShotManifest) => { m.researchProbes[0].originalDurationSeconds = 5; },
    (m: ShotManifest) => { m.researchProbes[0].approvedScriptRevision = true as false; },
    (m: ShotManifest) => { m.researchProbes[0].parentShotId = 'missing'; }]) {
    const manifest = planShots(input); change(manifest); issue(manifest, input, 'S04_RESEARCH_PROBE_CHANGED');
  }
});
test('S04-N13 unsafe portable references and dropped review readiness cannot pass', async () => {
  const input = await scenario(), path = planShots(input); path.assets.reference.path = '../private.png'; issue(path, input, 'S04_ASSET_REFERENCE_INVALID');
  const readiness = planShots(input); readiness.readiness = 'READY'; readiness.issues = []; issue(readiness, input, 'S04_REVIEW_FLAGS_CHANGED');
});
test('S04-N14 source Script using a known unapproved marketing statement is rejected', async () => {
  const input = await scenario(); input.validated.context.approvedScript.content.scenes[0].visualDirection += ' ' + input.foundation.grounding.unsupportedClaims[0].value;
  rebind(input); reject(input, 'S04_UNAPPROVED_SCRIPT_CLAIM');
});
test('S04-N15 malformed derived manifests return diagnostics; invalid upstream throws PreparationError', async () => {
  const input = await scenario();
  assert.equal(validateShotManifest(null as unknown as ShotManifest, input)[0].code, 'S04_MANIFEST_INVALID');
  assert.throws(() => planShots(null as unknown as ShotPlanningInput), PreparationError);
});
test('S04-N16 unknown metadata cannot smuggle a GPU or approval attestation into a validated manifest', async () => {
  const input = await scenario(), manifest = planShots(input);
  Object.assign(manifest, { gpuRuntimeVerified: true });
  issue(manifest, input, 'S04_MANIFEST_CONTENT_CHANGED');
  const shot = planShots(input); Object.assign(shot.canonicalShots[0], { clinicalEfficacyApproved: true });
  issue(shot, input, 'S04_MANIFEST_CONTENT_CHANGED');
});
test('S04-N17 retained observations must bind source/prepared bytes and substantiate MATCH comparisons', async () => {
  const missing = await scenario(); Reflect.deleteProperty(missing.foundation.grounding, 'observations');
  reject(missing, 'S04_GROUNDING_OBSERVATION_MISMATCH');
  const hash = await scenario(); hash.foundation.grounding.observations.source[0].source.assetSha256 = '0'.repeat(64);
  reject(hash, 'S04_GROUNDING_OBSERVATION_MISMATCH');
  const comparison = await scenario();
  const row = comparison.foundation.grounding.comparisons.find(item => item.attribute === 'bottleColor')!;
  row.expected = row.sourceValue = row.preparedValue = 'an invented colour';
  reject(comparison, 'S04_GROUNDING_OBSERVATION_MISMATCH');
});
test('S04-N18 recognized camera wording cannot hide an unsupported later movement', async () => {
  for (const direction of ['Static camera, then rapid full orbit around the bottle',
    'Static camera while the bottle spins', 'Gentle push-in followed by a rapid zoom out',
    'Slow lateral camera movement with a camera tilt', 'Static camera and handheld shake',
    'Static camera, no orbit, then the bottle spins']) {
    const input = await scenario(); input.validated.context.approvedScript.content.scenes[0].cameraDirection = direction;
    rebind(input); reject(input, 'S04_CAMERA_REVIEW_REQUIRED');
  }
});
