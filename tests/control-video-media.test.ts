import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { createFfmpegVideoProcessor } from '../server/src/modules/control-video/adapters/outbound/media/ffmpeg-media';
import { openLocalVideoStorage } from '../server/src/modules/control-video/adapters/outbound/media/local-storage';
import { mediaKey, VideoMediaError, type MediaPlan } from '../server/src/modules/control-video/domain/media';
import type { Attempt } from '../server/src/modules/control-video/domain/model';
import type { RetrievedVideo } from '../server/src/modules/control-video/domain/remote';
import { mediaFixture } from './fixtures/control-video-media';

const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const digest = 'a'.repeat(64);
const attempt: Attempt = {
  jobId: randomUUID(), attemptId: randomUUID(), projectId: randomUUID(), snapshotDigest: digest,
  snapshot: { source: { scriptId: randomUUID(), scriptRevision: 1, scriptVersion: 1, contextDigest: digest,
    heroAssetId: randomUUID(), heroSha256: digest }, context: {} },
  preparation: { id: digest, jobId: randomUUID(), projectId: randomUUID(), snapshotDigest: digest,
    specDigest: digest, configurationDigest: digest, workflowDigest: digest, handoffDigest: digest, handoffJson: '{}' },
};
const plan: MediaPlan = { specDigest: digest, width: 144, height: 256, fps: 25, audio: 'later-composition',
  durationSeconds: 2, aspectRatio: '9:16',
  scenes: [{ sceneId: 'first', startSeconds: 0, endSeconds: 1, generatedFrames: 25 },
    { sceneId: 'second', startSeconds: 1, endSeconds: 2, generatedFrames: 25 }] };

function clip(sceneId: string, bytes: Uint8Array): RetrievedVideo {
  return { sceneId, promptId: 'prompt-' + sceneId, endpointKey: digest, payloadDigest: digest,
    sha256: hash(bytes), sizeBytes: bytes.byteLength, bytes, mediaType: 'video/mp4' };
}

function lease(clips: RetrievedVideo[]) {
  return { assetId: randomUUID(), sources: clips.map(({ sceneId, promptId, endpointKey, payloadDigest, sha256, sizeBytes }) =>
    ({ sceneId, promptId, endpointKey, payloadDigest, sha256, sizeBytes })) };
}

function mediaCode(...codes: string[]) {
  return (error: unknown) => error instanceof VideoMediaError && codes.includes(error.code);
}

test('M07/M08/M10/M11/M13–M16/M20: real normalization, order, padding, audio policy, frame counts and storage', async t => {
  const fixture = await mediaFixture(t);
  const storage = await openLocalVideoStorage(fixture.root, 32 * 1024 * 1024);
  const actual = createFfmpegVideoProcessor({ ...fixture, storage });
  const red = clip('first', await fixture.clip({ color: 'red', duration: 1, size: '160x96', fps: '30000/1001', audio: true }));
  const blue = clip('second', await fixture.clip({ color: 'blue', duration: 1, size: '96x160', fps: '24' }));
  const claim = lease([red, blue]);
  const result = await actual.assemble(attempt, plan, claim, [blue, red]);
  assert.equal(result.durationMs, 2000);
  assert.equal(result.manifest.output.frames, 50);
  assert.deepEqual(result.manifest.scenes.map(scene => [scene.sceneId, scene.sha256, scene.sourceAudio, scene.startFrame, scene.endFrame]),
    [['first', red.sha256, true, 0, 25], ['second', blue.sha256, false, 25, 50]]);
  assert.equal(result.manifest.scenes[0]!.sourceFps, '30000/1001');
  assert.ok(result.manifest.scenes.every(scene => scene.normalizedSha256 !== scene.sha256));
  assert.equal(await storage.blob.get(result.storageKey, 'video/mp4').then(hash), result.sha256);
  const path = join(fixture.root, claim.assetId + '.mp4');
  const [r, , b] = await fixture.pixel(path, 0.5, 72, 128);
  assert.ok(r! > 200 && b! < 30);
  const [nextRed, , nextBlue] = await fixture.pixel(path, 1.5, 72, 128);
  assert.ok(nextRed! < 30 && nextBlue! > 200);
  const pad = await fixture.pixel(path, 0.5, 72, 4);
  assert.ok(pad.every(channel => channel < 12), 'landscape source was padded rather than stretched');
  assert.ok(!(await readdir(fixture.root)).includes(claim.assetId + '.work'));
});

test('M01–M06/M09/M12/M18/M19: corrupt input, false MIME, resource limits, unsafe paths, timeout and incomplete scenes fail closed', async t => {
  const fixture = await mediaFixture(t);
  const storage = await openLocalVideoStorage(fixture.root, 1024 * 1024);
  const actual = createFfmpegVideoProcessor({ ...fixture, storage });
  const bytes = await fixture.clip({ color: 'red', duration: 1 });
  const a = clip('first', bytes), b = clip('second', bytes);
  const claim = lease([a, b]);
  await assert.rejects(actual.assemble(attempt, plan, claim, [a]), mediaCode('VIDEO_MEDIA_INPUT'));
  await assert.rejects(actual.assemble(attempt, plan, claim, [a, a]), mediaCode('VIDEO_MEDIA_INPUT'));
  await assert.rejects(actual.assemble(attempt, plan, claim, [a, { ...b, promptId: 'foreign' }]), mediaCode('VIDEO_MEDIA_INPUT'));
  await assert.rejects(actual.assemble(attempt, plan, claim, [a, { ...b, sizeBytes: b.sizeBytes + 1 }]), mediaCode('VIDEO_MEDIA_INPUT'));
  await assert.rejects(actual.assemble(attempt, plan, claim, [a, { ...b, bytes: Uint8Array.from(b.bytes).fill(0) }]), mediaCode('VIDEO_MEDIA_INPUT'));
  await assert.rejects(actual.assemble(attempt, plan, claim, [a, { ...b, mediaType: 'image/png' as 'video/mp4' }]), mediaCode('VIDEO_MEDIA_INPUT'));
  await assert.rejects(storage.blob.put('control-video/../foreign.mp4', bytes, 'video/mp4'), mediaCode('VIDEO_MEDIA_STORAGE'));
  await assert.rejects(storage.blob.get('https://example.invalid/foreign.mp4', 'video/mp4'), mediaCode('VIDEO_MEDIA_STORAGE'));

  const broken = clip('second', Buffer.from("ffconcat version 1.0\nfile 'http://127.0.0.1:1/f.mp4'\n"));
  await assert.rejects(actual.assemble(attempt, plan, lease([a, broken]), [a, broken]), mediaCode('VIDEO_MEDIA_PROBE'));
  const truncated = clip('second', bytes.subarray(0, Math.floor(bytes.length * 0.85)));
  await assert.rejects(actual.assemble(attempt, plan, lease([a, truncated]), [a, truncated]),
    mediaCode('VIDEO_MEDIA_PROBE', 'VIDEO_MEDIA_NORMALIZE', 'VIDEO_MEDIA_QUALITY'));
  const corruptPackets = Buffer.from(bytes);
  const mediaOffset = corruptPackets.indexOf('mdat');
  assert.ok(mediaOffset > 0);
  assert.ok(mediaOffset + 4 < corruptPackets.length - 32);
  corruptPackets.fill(0xff, corruptPackets.length - 32);
  const metadataPath = join(fixture.root, 'clip-900.mp4');
  await writeFile(metadataPath, corruptPackets);
  assert.deepEqual((await fixture.probe(metadataPath)).streams[0],
    { codec_name: 'h264', width: 128, height: 128, nb_frames: '30' });
  const metadataOnly = clip('second', corruptPackets);
  await assert.rejects(actual.assemble(attempt, plan, lease([a, metadataOnly]), [a, metadataOnly]),
    mediaCode('VIDEO_MEDIA_NORMALIZE'));
  const invalidDuration = clip('second', await fixture.clip({ color: 'green', duration: 0.25 }));
  await assert.rejects(actual.assemble(attempt, plan, lease([a, invalidDuration]), [a, invalidDuration]), mediaCode('VIDEO_MEDIA_DURATION'));
  const unsupported = clip('second', await fixture.clip({ color: 'green', duration: 1, codec: 'mjpeg' }));
  await assert.rejects(actual.assemble(attempt, plan, lease([a, unsupported]), [a, unsupported]), mediaCode('VIDEO_MEDIA_PROBE'));
  const oversized = new Uint8Array(14 * 1024 * 1024);
  const large = Array.from({ length: 5 }, (_, index) => clip('large-' + index, oversized));
  const largePlan = { ...plan, durationSeconds: 5, scenes: large.map(({ sceneId }, index) =>
    ({ sceneId, startSeconds: index, endSeconds: index + 1, generatedFrames: 25 })) };
  await assert.rejects(actual.assemble(attempt, largePlan, lease(large), large), mediaCode('VIDEO_MEDIA_LIMIT'));
  const timeout = createFfmpegVideoProcessor({ ...fixture, storage, timeoutMs: 1 });
  await assert.rejects(timeout.assemble(attempt, plan, claim, [a, b]), mediaCode('VIDEO_MEDIA_TIMEOUT'));
  assert.ok((await readdir(fixture.root)).every(name => /^clip-\d+\.mp4$/.test(name)));
});

test('M21/M22/M24: finalization is exclusive and compensation touches only the reserved key', async t => {
  const fixture = await mediaFixture(t);
  const storage = await openLocalVideoStorage(fixture.root, 1024);
  const published = randomUUID(), absent = randomUUID();
  const bytes = Buffer.from('small storage fixture');
  await storage.createWork(published);
  await storage.blob.put(mediaKey(published), bytes, 'video/mp4');
  await assert.rejects(storage.blob.put(mediaKey(published), Buffer.from('different'), 'video/mp4'));
  const work = await storage.createWork(absent);
  await assert.rejects(storage.blob.put(mediaKey(absent), Buffer.alloc(1025), 'video/mp4'), mediaCode('VIDEO_MEDIA_LIMIT'));
  await writeFile(join(work, 'stored.mp4'), Buffer.from('partial data after interruption'));
  await assert.rejects(storage.blob.get(mediaKey(absent), 'video/mp4'), { name: 'MediaBlobNotFoundError' });
  const linked = join(fixture.root, 'linked');
  await symlink(work, linked, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(openLocalVideoStorage(linked, 1024), mediaCode('VIDEO_MEDIA_STORAGE'));
  await storage.discard(absent);
  assert.deepEqual(await storage.blob.get(mediaKey(published), 'video/mp4'), bytes);
});
