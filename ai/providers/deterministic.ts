import { createHash } from 'node:crypto';

/** No network/model claims: foundation provider records explicit simulation lineage. */
export function provenance(input: unknown) {
  return {
    provider: 'deterministic-local',
    modelVersion: 'none',
    promptVersion: 'none',
    configurationVersion: 'foundation-v1',
    inputDigest: createHash('sha256').update(JSON.stringify(input)).digest('hex'),
    simulated: true as const,
    createdAt: new Date().toISOString(),
  };
}
