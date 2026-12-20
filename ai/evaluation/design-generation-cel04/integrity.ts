import { designDigest, validateDesign } from '../../src/design-generation/contract';
import { sha256 } from '../../src/local-foundation/context';
import type { components } from '../../../contracts/generated/internal-ai-design-generation-worker-v1';
import { imageDiagnostics } from './image-diagnostics';
import type { ArtifactIdentity, ArtifactReader, ArtifactRoot, EvaluationImageRecord, ExperimentCohort } from './types';

type Wire = components['schemas']['Request'];
type Status = components['schemas']['Status'];
export type FilePin = string | { sha256: string; sizeBytes: number };
export type Ref = { slot: number; sha256: string; sizeBytes?: number };

export function requireEvidence(valid: unknown, description: string): asserts valid {
  if (!valid) throw new Error(description);
}

export function same(actual: unknown, expected: unknown, description: string): void {
  requireEvidence(expected !== undefined && actual !== undefined && designDigest(actual) === designDigest(expected), description);
}

export function digestField<T extends object, K extends keyof T>(document: T, field: K, context: string): void {
  const { [field]: reported, ...unsigned } = document;
  same(designDigest(unsigned), reported, context + ': ' + String(field));
}

export class EvidenceReader {
  readonly inventory = new Map<string, ArtifactIdentity>();

  constructor(private readonly reader: ArtifactReader) {}

  bytes(root: ArtifactRoot, file: string, pin?: FilePin): Buffer {
    let bytes: Buffer;
    try { bytes = this.reader.read(root, file); }
    catch (error) { throw new Error('Cannot read ' + root + ':' + file, { cause: error }); }
    const hash = sha256(bytes);
    const key = root + ':' + file;
    const previous = this.inventory.get(key);
    if (previous) same(hash, previous.sha256, 'Artifact changed during audit: ' + key);
    if (typeof pin === 'string') same(hash, pin, 'SHA-256 mismatch: ' + key);
    else if (pin) {
      same(hash, pin.sha256, 'SHA-256 mismatch: ' + key);
      same(bytes.length, pin.sizeBytes, 'Byte length mismatch: ' + key);
    }
    this.inventory.set(key, { root, file, sha256: hash, bytes: bytes.length });
    return bytes;
  }

  json<T>(root: ArtifactRoot, file: string): T {
    return JSON.parse(this.bytes(root, file).toString('utf8').replace(/^\uFEFF/, '')) as T;
  }

  pins(root: ArtifactRoot, files: Record<string, FilePin>): void {
    requireEvidence(Object.keys(files).length, 'Empty hash inventory for ' + root);
    for (const [file, pin] of Object.entries(files)) this.bytes(root, file, pin);
  }

  checksums(root: ArtifactRoot, file: string, prefix = ''): ReadonlyMap<string, string> {
    const checksums = new Map<string, string>();
    const lines = this.bytes(root, file).toString('utf8').trim().split(/\r?\n/);
    for (const line of lines) {
      const match = /^([a-f0-9]{64}) [ *](.+)$/.exec(line);
      requireEvidence(match && !checksums.has(prefix + match[2]), 'Invalid or duplicate checksum line in ' + file);
      checksums.set(prefix + match[2], match[1]);
    }
    this.pins(root, Object.fromEntries(checksums));
    return checksums;
  }
}

export interface RuntimeIdentity {
  profileId: string;
  modelDigest: string;
  workflowDigest: string;
  workerEpoch: string;
}

export interface OutputMapping {
  attemptId: string;
  workerEpoch: string;
  outputPath: string;
  outputSha256: string;
  outputBytes: number;
}

export function verifyWire(wireData: unknown, frozen: Pick<Wire, 'generationId' | 'slotId' | 'effectiveRole' | 'specDigest' | 'inference' | 'prompt'> & { references: Ref[] }, runtime: RuntimeIdentity, output: OutputMapping, requestDigest: string): Wire {
  const wire = validateDesign<Wire>('Request', wireData, 'worker');
  digestField(wire, 'requestDigest', output.attemptId);
  same(wire.requestDigest, requestDigest, 'Submitted request digest: ' + output.attemptId);
  same(wire.attemptId, output.attemptId, 'Output attempt identity');
  same(wire.expectedWorkerEpoch, runtime.workerEpoch, 'Submitted runtime epoch');
  same(output.workerEpoch, runtime.workerEpoch, 'Output runtime epoch');
  for (const key of ['profileId', 'modelDigest', 'workflowDigest'] as const) same(wire[key], runtime[key], key);
  for (const key of ['generationId', 'slotId', 'effectiveRole', 'specDigest', 'inference', 'prompt'] as const) same(wire[key], frozen[key], 'Frozen request ' + key);
  same(wire.references.map(({ slot, sha256 }) => ({ slot, sha256 })), frozen.references.map(({ slot, sha256 }) => ({ slot, sha256 })), 'Frozen reference order');
  return wire;
}

export async function verifyOutput(reader: EvidenceReader, root: ArtifactRoot, cohort: ExperimentCohort, id: string, output: OutputMapping, wire: Wire, terminal: unknown, compilerVersion: string) {
  const status = validateDesign<Status>('Status', terminal, 'worker');
  requireEvidence(status.state === 'SUCCEEDED' && status.output, 'Missing successful terminal receipt: ' + id);
  const dimensions = { width: wire.inference.width, height: wire.inference.height };
  for (const key of ['attemptId', 'specDigest', 'requestDigest'] as const) same(status.receipt[key], wire[key], 'Terminal receipt ' + key);
  same(status.receipt.workerEpoch, wire.expectedWorkerEpoch, 'Terminal epoch');
  same(status.output.sha256, output.outputSha256, 'Output hash disagrees with receipt');
  same(status.output.sizeBytes, output.outputBytes, 'Output length disagrees with receipt');
  same({ width: status.output.width, height: status.output.height }, dimensions, 'Receipt dimensions');
  const bytes = reader.bytes(root, output.outputPath, { sha256: output.outputSha256, sizeBytes: output.outputBytes });
  const imageId = cohort + ':' + id;
  const diagnostics = await imageDiagnostics(bytes, { imageId, ...dimensions });
  const image: EvaluationImageRecord = { ...reader.inventory.get(root + ':' + output.outputPath)!, imageId, generationCohort: cohort,
    ...dimensions, attemptId: wire.attemptId, requestDigest: wire.requestDigest, workerEpoch: wire.expectedWorkerEpoch,
    profileId: wire.profileId, modelDigest: wire.modelDigest, workflowDigest: wire.workflowDigest, compilerVersion };
  return { image, diagnostics, receiptInferenceMs: status.output.inferenceMs };
}
