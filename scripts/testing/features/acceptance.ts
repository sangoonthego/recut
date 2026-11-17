import type { Feature } from './model';

export type CaseAudit = {
  verification: 'VERIFIED';
  verificationScope: string;
  causes: string[];
  actualBehavior: string;
  contractStatus: string;
  requiredChange: string;
  sources: string[];
};
type Row = [string, string, string, string, string];
const rows: Row[] = [
  ['PI-01', '', 'Manual Product save/readback exists with an owned project.', 'Implemented public Product PUT/GET.', 'Preserve exact saved fields and ownership.'],
  ['PI-02', 'B', 'Required/type/HTTPS/category checks exist. Exhaustive boundaries need dedicated assertions.', 'Closed ProductInput and safe Error envelope.', 'Exercise empty and maximum-length negatives without mutation.'],
  ['PI-03', '', 'Saved Product/Profile is recovered through public reads after reload.', 'Server-backed state is authoritative.', 'Preserve real reload and fresh-context evidence.'],
  ['PI-04', '', 'Foreign resources return404 and anonymous requests401.', 'Frozen owner-scoped public security.', 'Preserve no-mutation and safe-response assertions.'],
  ['PI-05', 'D/C', 'sourceUrl is metadata and is never fetched for extraction.', 'No active URL-import capability.', 'Separate importer contract, security and provider authority required.'],
  ['PI-06', 'D/C', 'Metadata URL validation exists. Remote404/timeout/login fetching is absent.', 'URL storage does not authorize fetching.', 'Define approved fetching/failure behavior before implementation.'],
  ['PI-07', 'D/C/F', 'Deterministic analysis copies description and explicitly supplied arrays. It does not parse prose into new ingredients/benefits.', 'Backend rejects parsed arrays absent from structured source input.', 'Approve an extraction/evidence policy before claiming text extraction acceptance.'],
  ['PI-08', 'D', 'Packaging image upload/OCR understanding is unavailable.', 'No active upload/image-intelligence public contract.', 'Retain NOT_IMPLEMENTED until an approved image workflow exists.'],
  ['PI-09', 'B/F', 'Existing repository locks and keyed Jobs support stable Product/Job identities.', 'Same-key command replay and changed-input conflict are defined.', 'Verify concurrent saves, replay identities and durable duplicate counts.'],
  ['PI-10', 'B/F', 'Schema limits count Unicode code points. UI trims supplied manual strings.', 'ProductInput defines exact maximum lengths and item counts.', 'Exercise Unicode at limits and limit+1 with unchanged persistence on rejection.'],
  ['PI-11', 'D/C', 'HTTPS metadata validation exists. Fetch/upload security workflows are absent.', 'No importer/asset contract activation.', 'Define URL-fetch/upload security and rejection fixtures separately.'],
  ['PI-12', '', 'Owned async Product Profile Job creates schema-valid deterministic facts.', 'Public202 Job lifecycle and explicit simulated provenance.', 'Preserve Job/result association and terminal-state checks.'],
  ['PI-13', '', 'Exact Profile version confirmation and server reload exist.', 'Immutable confirmed artifact and provenance semantics.', 'Preserve confirmation/readback identity.'],
  ['PI-14', 'B/F', 'Existing retryable Job handling preserves an approved Profile and retries the same Job.', 'Retry uses the same Job identity and a new attempt.', 'Fresh fault/retry persistence and user-facing recovery evidence required.'],
  ['PI-15', 'B/F/D', 'Evidence sources and missingFields exist. Full conflicting-value review is incomplete.', 'Facts schema has evidence/missingFields, with no complete conflict-review representation.', 'Verify supported provenance and retain full conflict/uncertainty acceptance PENDING.'],
  ['CA-01', '', 'Generation persists three schema-valid deterministic candidates.', 'Exactly three candidates with pinned confirmed context.', 'Preserve distinct candidates, cards and grounding.'],
  ['CA-02', 'B/F', 'Backend requires approved Profile/Setup. Unsaved form/direct-route evidence needs expansion.', 'Unconfirmed prerequisites409 and invalid body422.', 'Verify UI feedback and zero generation requests/Jobs for invalid prerequisites.'],
  ['CA-03', 'B/F', 'Retryable failures and interruption recovery reuse Job identity.', 'No partial candidates before successful commit.', 'Fresh provider-fault/retry and safe UI recovery evidence required.'],
  ['CA-04', 'B/F', 'Invalid provider output is rejected atomically before candidate publication.', 'Closed internal output and final safe error semantics.', 'Fresh invalid-output persistence/response evidence required.'],
  ['CA-05', 'C/D/E', 'Current public generation is async202. Active deterministic/Qwen Angle adapters differ from the workbook Gemini/HTTP200 expectation.', 'Canonical expectation conflicts with active provider/wire boundary.', 'Explicit provider/contract decision and live-call authority required.'],
  ['CA-06', 'B/F', 'Candidates pin Profile/Setup and carry grounding; strict fixed-template validation exists.', 'Source facts/constraints govern candidate content.', 'Check all candidates against exact source fields and explicit matching rubric.'],
  ['CA-07', 'B/F', 'Grounded templates and cautious fallback avoid unsupported supplied claims.', 'No clinical/absolute/performance guarantees from unapproved claims.', 'Run explicit unsafe-claim fixtures and bounded safety rubric.'],
  ['CA-08', 'B/F', 'Busy guards/keyed replay prevent duplicate active generation.', 'Same-key replay and different-key active409.', 'Verify rapid browser intent, replay identities and candidate/Job counts.'],
  ['CA-09', '', 'One tentative choice is explicitly confirmed and persisted.', 'Exactly ONE immutable confirmation per generation.', 'Preserve multi-selection rejection and actual UI confirmation.'],
  ['CA-10', 'C', 'Confirmed choice is immutable. Choosing another requires a new generation.', 'Workbook replacement conflicts with frozen confirmCreativeAngle semantics.', 'Obtain an explicit semantic decision before replacement behavior.'],
  ['CA-11', '', 'Fresh browser context restores the exact selected Angle without generation.', 'Persisted selection remains authoritative.', 'Preserve fresh-context/no-POST checks.'],
  ['CA-12', 'A/B', 'Regeneration requires an explicit Confirm/Cancel gate with a pinned context/Job/batch.', 'Client confirmation fits existing keyed async generation and immutable history.', 'Verify Cancel no-op, Confirm one new batch, selection reset, history and stale-dialog denial.'],
  ['CA-13', '', 'Changed confirmed Setup invalidates old candidate readiness.', 'New batch must pin current approved context.', 'Preserve stale-confirmation denial and fresh context identity.'],
  ['CA-14', '', 'Foreign and anonymous reads/mutations are rejected.', 'Owner-scoped public operations.', 'Preserve no-mutation and safe-error checks.'],
  ['CA-15', '', 'Confirmed Angle is propagated to Script context and survives Back/reload.', 'Downstream uses the exact immutable selected artifact.', 'Preserve selected identity through downstream navigation.'],
  ['CV-01', 'D/C', 'Pure experiment control object exists. Durable authenticated experiment creation is absent.', 'No active public CV create/read contract; intervention-candidate prerequisites are pending.', 'Approve a CONTRACT/DB MVP design before durable creation.'],
  ['CV-02', 'B/F/D', 'Pure guards require one changed attribute and all other attributes locked.', 'Plan semantics exist without public persistence/media acceptance.', 'Deepen domain negatives and retain durable acceptance PENDING.'],
  ['CV-03', 'B/F/D', 'Pure input and output guards reject unlocked or changed locked attributes.', 'Structural checks do not establish semantic video change isolation.', 'Preserve schema-valid multiple-change negatives and media limitation.'],
  ['CV-04', 'F/D', 'Pure acceptance supports same-Job replay and append-only version/parent metadata.', 'Durable variant identity/lineage API is absent.', 'Verify pure replay/conflict rules; durable lineage remains pending.'],
  ['CV-05', 'D', 'Localized generated video is unavailable.', 'Rendering/model capability requires separate scope.', 'Retain NOT_IMPLEMENTED and no generated-media claims.'],
  ['CV-06', 'D', 'No produced playable vertical variant is available.', 'Media decode/aspect acceptance requires actual output.', 'Retain NOT_IMPLEMENTED until real media exists.'],
  ['CV-07', 'D', 'Pure plan replay exists. Durable generation Job retry/idempotency is absent.', 'Shared Job schemas do not create a public CV workflow.', 'Approve real lifecycle orchestration separately.'],
  ['CV-08', 'F/D', 'Plan attributes are validated. Generated video consistency is unmeasured.', 'Plan equality is a partial invariant only.', 'Preserve partial evidence and require actual output evaluation.'],
  ['CV-09', 'B/F/D', 'Pure acceptance exactly preserves every locked attribute.', 'No rendered parameter/visual preservation proof.', 'Deepen schema-bound lock/immutability tests and retain media limitation.'],
  ['CV-10', 'F/D', 'Existing experiment rejects a different intervention/control.', 'No authenticated new-experiment creation operation.', 'Approve durable experiment workflow before complete acceptance.'],
  ['CV-11', 'F/D', 'Pure control identity is compared with approvedScriptVersionId.', 'No public persisted approval lookup for CV.', 'Retain object-level proof and require durable approval validation.'],
  ['CV-12', 'F/D', 'Pure owner equality is enforced.', 'Authenticated experiment endpoints are absent.', 'Retain domain ownership proof and require real endpoint ownership tests.'],
  ['CV-13', 'D', 'Observable rendered timeline comparison is absent.', 'No media-generation output to inspect.', 'Retain NOT_IMPLEMENTED.'],
  ['CV-14', 'D', 'Render failure/recovery workflow is absent.', 'No active renderer/export Job boundary.', 'Retain NOT_IMPLEMENTED pending approved lifecycle.'],
  ['CV-15', 'D', 'Real variant comparison/export and outcome evaluation are absent.', 'No completed evidence may imply a winner or uplift.', 'Retain NOT_IMPLEMENTED and explicit simulation boundaries.'],
];

const sources = {
  PI: ['contracts/schemas/foundation.json', 'ai/capabilities/product-intelligence.ts',
    'server/src/workflows/generate-product-profile/service.ts', 'tests/database/foundation.test.ts'],
  CA: ['contracts/openapi/public.json', 'src/features/creative-angle/pages/CreativeAnglePage.tsx',
    'src/features/creative-angle/queries/use-angle-workspace.ts', 'tests/database/foundation.test.ts'],
  CV: ['contracts/README.md', 'docs/product/pipeline-contract.md',
    'server/src/modules/experiment/controlled-variant.ts', 'ai/capabilities/variant-planning.ts'],
};

export function caseAudit(feature: Feature, caseId: string): CaseAudit | undefined {
  if (feature === 'CS') return undefined;
  const row = rows.find(value => value[0] === caseId);
  if (!row || !caseId.startsWith(feature + '-')) throw Error('Missing canonical acceptance diagnosis');
  return { verification: 'VERIFIED', verificationScope: 'Source/contract inspection. Runtime execution and business acceptance are recorded separately by the current case report.',
    causes: row[1] ? row[1].split('/') : [], actualBehavior: row[2], contractStatus: row[3],
    requiredChange: row[4], sources: sources[feature] };
}
