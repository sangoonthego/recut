import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ContractViolation, validateContract } from '../contracts/runtime';
import type { components } from '../contracts/generated/public';
import {
  creativeSetupWorkspaceView,
  creativeSetupInputFromView,
  parseDurationSeconds,
  formatDurationString,
} from '../src/api/creative-setup';
import {
  CreativeSetupPrerequisiteError,
  type CreativeSetupInputRecord,
  type CreativeSetupRecord,
  type CreativeSetupRepository,
} from '../server/src/modules/creative-setup/repository';
import { CreativeSetupApplicationService } from '../server/src/workflows/creative-setup/service';
import type { FoundationRepository } from '../server/src/modules/foundation/repository';
import { AppError } from '../server/src/shared/errors';
import { buildFastifyApp } from '../server/src/fastify-app';
import type { ProductProfileApplicationService } from '../server/src/workflows/generate-product-profile/service';

type PublicDto = components['schemas'];

const sampleInput: PublicDto['CreativeSetupInput'] = {
  platform: 'TikTok',
  objective: 'Chuyển đổi',
  durationSeconds: 30,
  aspectRatio: '9:16',
  language: 'vi',
  tone: 'Chuyên nghiệp',
  cta: 'Mua ngay nhận ưu đãi 30%',
  creativeConstraints: ['Xuất hiện sản phẩm trong 3s đầu'],
  claimSafetyConstraints: ['Không cam kết 100%'],
  notes: 'Tập trung vào da nhạy cảm',
};

const sampleSetup: PublicDto['CreativeSetup'] = {
  id: 'setup-00000000-0000-4000-8000-000000000001',
  projectId: 'proj-00000000-0000-4000-8000-000000000001',
  version: 1,
  status: 'draft',
  ...sampleInput,
  createdAt: '2026-09-29T10:00:00.000Z',
};

test('CreativeSetupInput schema validation accepts valid input and rejects invalid fields', () => {
  assert.doesNotThrow(() => validateContract('CreativeSetupInput', sampleInput));

  // Invalid: missing platform
  const missingPlatform = { ...sampleInput };
  delete (missingPlatform as { platform?: string }).platform;
  assert.throws(() => validateContract('CreativeSetupInput', missingPlatform), (err: unknown) => err instanceof ContractViolation);

  // Invalid: durationSeconds too low (< 5)
  assert.throws(
    () => validateContract('CreativeSetupInput', { ...sampleInput, durationSeconds: 2 }),
    (err: unknown) => err instanceof ContractViolation,
  );

  for (const invalid of [
    { ...sampleInput, platform: 'Instagram Feed' },
    { ...sampleInput, objective: 'Engagement' },
    { ...sampleInput, aspectRatio: '4:5' },
  ]) {
    assert.throws(
      () => validateContract('CreativeSetupInput', invalid),
      (err: unknown) => err instanceof ContractViolation,
    );
  }
});

test('CreativeSetup schema validation accepts valid record and CreativeSetupState snapshot', () => {
  assert.doesNotThrow(() => validateContract('CreativeSetup', sampleSetup));

  const state: PublicDto['CreativeSetupState'] = {
    projectId: sampleSetup.projectId,
    setup: sampleSetup,
    creativeAngleReady: false,
    versions: [sampleSetup],
  };
  assert.doesNotThrow(() => validateContract('CreativeSetupState', state));

  // State with approved setup sets angle readiness
  const approvedState: PublicDto['CreativeSetupState'] = {
    projectId: sampleSetup.projectId,
    setup: { ...sampleSetup, status: 'approved', confirmedAt: '2026-09-29T10:05:00.000Z' },
    creativeAngleReady: true,
  };
  assert.doesNotThrow(() => validateContract('CreativeSetupState', approvedState));
});

test('Workspace view and input mappers round-trip without data loss', () => {
  const state: PublicDto['CreativeSetupState'] = {
    projectId: sampleSetup.projectId,
    setup: sampleSetup,
    creativeAngleReady: false,
  };
  const view = creativeSetupWorkspaceView(state);
  assert.ok(view);
  assert.equal(view.platform, 'TikTok');
  assert.equal(view.duration, '30s');
  assert.equal(view.cta, sampleInput.cta);
  assert.deepEqual(view.creativeConstraints, sampleInput.creativeConstraints);

  const mappedInput = creativeSetupInputFromView(view);
  assert.equal(mappedInput.durationSeconds, 30);
  assert.equal(mappedInput.platform, 'TikTok');
  assert.equal(mappedInput.cta, sampleInput.cta);

  assert.equal(parseDurationSeconds('15s'), 15);
  assert.equal(parseDurationSeconds('45s'), 45);
  assert.equal(formatDurationString(15), '15s');
  assert.equal(formatDurationString(30), '30s');
  assert.equal(formatDurationString(45), '45s');
});

class InMemoryCreativeSetupRepository implements CreativeSetupRepository {
  private setups: CreativeSetupRecord[] = [];
  public profileApproved = false;
  private readonly ownerUserId = 'user-1';

  async isProjectProfileApproved(projectId: string, ownerUserId: string): Promise<boolean> {
    void projectId;
    return ownerUserId === this.ownerUserId && this.profileApproved;
  }

  async getOwnedSetup(setupId: string, ownerUserId: string): Promise<CreativeSetupRecord | undefined> {
    if (ownerUserId !== this.ownerUserId) return undefined;
    return this.setups.find((s) => s.id === setupId);
  }

  async getLatestSetupByProject(projectId: string, ownerUserId: string): Promise<CreativeSetupRecord | undefined> {
    if (ownerUserId !== this.ownerUserId) return undefined;
    const list = this.setups.filter((s) => s.projectId === projectId).sort((a, b) => b.version - a.version);
    return list[0];
  }

  async getAllSetupsByProject(projectId: string, ownerUserId: string): Promise<CreativeSetupRecord[]> {
    if (ownerUserId !== this.ownerUserId) return [];
    return this.setups.filter((s) => s.projectId === projectId).sort((a, b) => b.version - a.version);
  }

  async saveSetupDraft(projectId: string, ownerUserId: string, input: CreativeSetupInputRecord): Promise<CreativeSetupRecord> {
    if (ownerUserId !== this.ownerUserId) {
      throw new CreativeSetupPrerequisiteError('PROJECT_NOT_FOUND', 'Project not found.');
    }
    if (!this.profileApproved) {
      throw new CreativeSetupPrerequisiteError('PROFILE_NOT_CONFIRMED', 'Product Profile must be confirmed before Creative Setup.');
    }
    const latest = await this.getLatestSetupByProject(projectId, ownerUserId);
    if (latest && latest.status === 'draft') {
      const updated: CreativeSetupRecord = {
        ...latest,
        ...input,
      };
      this.setups = this.setups.map((s) => (s.id === latest.id ? updated : s));
      return updated;
    }
    const version = latest ? latest.version + 1 : 1;
    const record: CreativeSetupRecord = {
      id: `setup-v${version}`,
      projectId,
      version,
      status: 'draft',
      ...input,
      createdAt: new Date().toISOString(),
    };
    this.setups.push(record);
    return record;
  }

  async confirmSetup(setupId: string, ownerUserId: string): Promise<CreativeSetupRecord | undefined> {
    const existing = await this.getOwnedSetup(setupId, ownerUserId);
    if (!existing) return undefined;
    if (!this.profileApproved) {
      throw new CreativeSetupPrerequisiteError('PROFILE_NOT_CONFIRMED', 'Product Profile must be confirmed before Creative Setup.');
    }
    // Supersede previously approved
    this.setups = this.setups.map((s) =>
      s.projectId === existing.projectId && s.status === 'approved' ? { ...s, status: 'superseded' } : s,
    );
    const confirmed: CreativeSetupRecord = {
      ...existing,
      status: 'approved',
      confirmedAt: new Date().toISOString(),
    };
    this.setups = this.setups.map((s) => (s.id === setupId ? confirmed : s));
    return confirmed;
  }
}

const fakeFoundation = {
  async findOwnedProject(projectId: string, ownerUserId: string) {
    return ownerUserId === 'user-1' ? { id: projectId, title: 'Test Project' } : undefined;
  },
} as unknown as FoundationRepository;

test('CreativeSetupApplicationService enforces confirmed profile prerequisite before saving or reading', async () => {
  const repo = new InMemoryCreativeSetupRepository();
  repo.profileApproved = false;
  const service = new CreativeSetupApplicationService(fakeFoundation, repo);

  // Fails with 409 PROFILE_NOT_CONFIRMED when profile is not approved
  await assert.rejects(
    service.getState('user-1', 'proj-1'),
    (err: unknown) => err instanceof AppError && err.status === 409 && err.code === 'PROFILE_NOT_CONFIRMED',
  );

  await assert.rejects(
    service.saveSetup('user-1', 'proj-1', sampleInput),
    (err: unknown) => err instanceof AppError && err.status === 409 && err.code === 'PROFILE_NOT_CONFIRMED',
  );
});

test('Creative Setup HTTP routes enforce authentication, ownership, validation, prerequisite and confirmation', async () => {
  const repo = new InMemoryCreativeSetupRepository();
  const service = new CreativeSetupApplicationService(fakeFoundation, repo);
  const app = buildFastifyApp({
    productProfile: {} as ProductProfileApplicationService,
    creativeSetup: service,
  }, new Map([
    ['owner-token', 'user-1'],
    ['other-token', 'user-2'],
  ]), false);

  try {
    const unauthorized = await app.inject({
      method: 'PUT', url: '/api/v1/projects/proj-1/creative-setup', payload: sampleInput,
    });
    assert.equal(unauthorized.statusCode, 401);

    const unowned = await app.inject({
      method: 'GET', url: '/api/v1/projects/proj-1/creative-setup',
      headers: { authorization: 'Bearer other-token' },
    });
    assert.equal(unowned.statusCode, 404);

    const invalid = await app.inject({
      method: 'PUT', url: '/api/v1/projects/proj-1/creative-setup',
      headers: { authorization: 'Bearer owner-token' },
      payload: { ...sampleInput, platform: 'Instagram Feed' },
    });
    assert.equal(invalid.statusCode, 422);
    assert.equal(invalid.json().code, 'VALIDATION_ERROR');

    const prerequisite = await app.inject({
      method: 'PUT', url: '/api/v1/projects/proj-1/creative-setup',
      headers: { authorization: 'Bearer owner-token' }, payload: sampleInput,
    });
    assert.equal(prerequisite.statusCode, 409);
    assert.equal(prerequisite.json().code, 'PROFILE_NOT_CONFIRMED');

    repo.profileApproved = true;
    const saved = await app.inject({
      method: 'PUT', url: '/api/v1/projects/proj-1/creative-setup',
      headers: { authorization: 'Bearer owner-token' }, payload: sampleInput,
    });
    assert.equal(saved.statusCode, 200);
    assert.equal(saved.json().status, 'draft');

    const confirmed = await app.inject({
      method: 'POST', url: `/api/v1/creative-setups/${saved.json().id}/confirm`,
      headers: { authorization: 'Bearer owner-token' },
    });
    assert.equal(confirmed.statusCode, 200);
    assert.equal(confirmed.json().status, 'approved');
  } finally {
    await app.close();
  }
});

test('CreativeSetupApplicationService versions drafts, preserves approved immutability, and unlocks CREATIVE_ANGLE_READY', async () => {
  const repo = new InMemoryCreativeSetupRepository();
  repo.profileApproved = true;
  const service = new CreativeSetupApplicationService(fakeFoundation, repo);

  // 1. Save initial draft -> version 1
  const v1 = await service.saveSetup('user-1', 'proj-1', sampleInput);
  assert.equal(v1.version, 1);
  assert.equal(v1.status, 'draft');

  // State shows angle not ready
  let state = await service.getState('user-1', 'proj-1');
  assert.equal(state.creativeAngleReady, false);
  assert.equal(state.setup?.version, 1);

  // 2. Confirm version 1 -> approved, creativeAngleReady becomes true
  const v1Confirmed = await service.confirmSetup('user-1', v1.id);
  assert.equal(v1Confirmed.status, 'approved');
  assert.ok(v1Confirmed.confirmedAt);

  state = await service.getState('user-1', 'proj-1');
  assert.equal(state.creativeAngleReady, true);
  assert.equal(state.setup?.status, 'approved');

  // 3. Edit after approval -> creates version 2 (draft), leaving version 1 immutable!
  const v2 = await service.saveSetup('user-1', 'proj-1', { ...sampleInput, tone: 'Luxury' });
  assert.equal(v2.version, 2);
  assert.equal(v2.status, 'draft');
  assert.equal(v2.tone, 'Luxury');

  // Version 1 remains unchanged in repository
  const oldV1 = await service.getSetup('user-1', v1.id);
  assert.equal(oldV1.version, 1);
  assert.equal(oldV1.status, 'approved');
  assert.equal(oldV1.tone, 'Chuyên nghiệp');

  // 4. Confirm version 2 -> version 1 becomes superseded, version 2 becomes approved
  const v2Confirmed = await service.confirmSetup('user-1', v2.id);
  assert.equal(v2Confirmed.status, 'approved');

  const oldV1After = await service.getSetup('user-1', v1.id);
  assert.equal(oldV1After.status, 'superseded');

  state = await service.getState('user-1', 'proj-1');
  assert.equal(state.creativeAngleReady, true);
  assert.equal(state.setup?.version, 2);
  assert.equal(state.setup?.status, 'approved');
  assert.equal(state.versions?.length, 2);
});

test('BE-PERF-TC-003: CreativeSetupApplicationService.getState derives latest from all versions without duplicate latest query', async () => {
  let latestCalls = 0;
  let allCalls = 0;
  let approvedCalls = 0;
  const repo: CreativeSetupRepository = {
    async isProjectProfileApproved() { approvedCalls++; return true; },
    async getOwnedSetup() { return undefined; },
    async getLatestSetupByProject() { latestCalls++; return sampleSetup; },
    async getAllSetupsByProject() { allCalls++; return [{ ...sampleSetup, status: 'approved', version: 2 }, sampleSetup]; },
    async saveSetupDraft() { return sampleSetup; },
    async confirmSetup() { return sampleSetup; },
  };
  const service = new CreativeSetupApplicationService(fakeFoundation, repo);
  const state = await service.getState('user-1', 'proj-1');
  assert.equal(approvedCalls, 1);
  assert.equal(allCalls, 1);
  assert.equal(latestCalls, 0, 'getState must derive latest from getAllSetupsByProject instead of issuing a second query');
  assert.equal(state.setup?.version, 2);
  assert.equal(state.creativeAngleReady, true);
  assert.equal(state.versions?.length, 2);
});
