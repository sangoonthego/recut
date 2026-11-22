import { z } from 'zod';
import { sha256 } from '../local-foundation/context';

export class GenerationError extends Error {
  constructor(readonly code: string, readonly retryable = false, readonly paths: string[] = []) {
    super(code); this.name = 'GenerationError';
  }
}
export function parse<S extends z.ZodTypeAny>(schema: S, input: unknown, code: string): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new GenerationError(code, false, result.error.issues.map(x => x.path.join('.')));
  return result.data;
}
export function freeze<T>(value: T): T {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}
export const digest = (value: unknown): string => sha256(JSON.stringify(value));
const text = z.string().trim().min(1).max(4000);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const providerDescriptorSchema = z.object({
  provider: text, model: text, promptVersion: text, configurationVersion: text, simulated: z.boolean(),
}).strict();
export type GenerationProviderDescriptor = z.infer<typeof providerDescriptorSchema>;
export const promptDraftSchema = z.object({ shots: z.array(z.object({
  sceneId: text, visualPrompt: text, cameraMotion: text, subjectMotion: text, pacing: text,
  negativePrompt: z.string().max(2000),
}).strict()).min(1).max(20) }).strict();
export type PromptDraft = z.infer<typeof promptDraftSchema>;

/** Private, versioned compilation artifact. Not a public DTO or a new shared capability contract. */
export const generationSpecSchema = z.object({
  format: z.literal('recut-generation-spec-v1'), compilerVersion: z.literal('adaptive-v1'),
  mode: z.literal('control'), targetCapabilityId: text,
  context: z.object({ projectId: text, productId: text, scriptId: text, scriptVersion: z.number().int().positive(),
    scriptRevision: z.number().int().positive(), contextDigest: hash, inputDigest: hash }).strict(),
  output: z.object({ durationSeconds: z.number().positive(), aspectRatio: z.enum(['9:16', '1:1', '16:9']),
    language: text, promptLanguage: z.literal('en'), audioHandling: z.literal('later-composition') }).strict(),
  shots: z.array(z.object({
    sceneId: text, order: z.number().int().nonnegative(), role: text,
    startSeconds: z.number().nonnegative(), endSeconds: z.number().positive(), targetDurationSeconds: z.number().positive(),
    approvedVisualDirection: text, productVisible: z.boolean(), approvedProductAction: z.string().max(300),
    camera: z.object({ instruction: text, origin: z.enum(['EXPLICIT', 'DEFAULTED']) }).strict(),
    referenceAssetIds: z.array(text).max(64),
    visualPrompt: text, cameraMotion: text, subjectMotion: text, pacing: text, negativePrompt: z.string().max(2000),
    voiceOver: z.string().max(500), onScreenText: z.string().max(300),
    lockedAttributes: z.array(text).min(1), allowedChanges: z.array(text).length(0),
  }).strict()).min(1).max(20),
  provenance: providerDescriptorSchema.extend({ createdAt: z.string().datetime(), compilerInputDigest: hash,
    configurationFingerprint: hash, providerCalls: z.literal(1) }).strict(),
  limitations: z.array(text).min(1), reviewRequired: z.literal(true), executionReady: z.literal(false),
}).strict();
export type GenerationSpec = z.infer<typeof generationSpecSchema>;
