import { createHash } from 'node:crypto';
import {
  DEFAULT_DIMENSION_WEIGHTS,
  DEFECT_CODES,
  IMAGE_QUALITY_ASSESSMENT_VERSION,
  QUALITY_DIMENSIONS,
  RUBRIC_WEIGHTS_VERSION,
  type DefectCode,
  type DefectFinding,
  type DimensionAssessment,
  type ImageQualityAssessment,
  type InterventionCandidate,
  type OcrFieldMeasurement,
  type PromptAuditFinding,
  type PromptQualityAudit,
  type QualityDecision,
  type QualityDimension,
  type QualityScoreSummary,
  type QualityValidationResult,
  type SubjectType,
} from './types';

const WORKER_MAX_PROMPT_BYTES = 2800;
const DEFECT_CODE_SET = new Set<string>(DEFECT_CODES);

export const DEFAULT_OCR_NORMALIZATION_RULES = [
  'unicode_nfkc',
  'uppercase',
  'collapse_whitespace',
  'trim',
] as const;

export function normalizeTextForOcr(raw: string): string {
  return raw.normalize('NFKC').toUpperCase().replace(/\s+/g, ' ').trim();
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;
  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    const chA = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j += 1) {
      const cost = chA === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j];
  }
  return prev[n];
}

/**
 * Computes Character Error Rate (CER = editDistance / referenceCharCount).
 * Returns null when reference transcription or observed text is unavailable (never fabricates a 0 or 1).
 */
export function computeCer(
  referenceTranscription: string | null,
  observedText: string | null,
): {
  readonly normalizedReference: string | null;
  readonly normalizedObserved: string | null;
  readonly cer: number | null;
} {
  if (referenceTranscription === null || observedText === null) {
    return { normalizedReference: null, normalizedObserved: null, cer: null };
  }
  const normalizedReference = normalizeTextForOcr(referenceTranscription);
  const normalizedObserved = normalizeTextForOcr(observedText);
  if (normalizedReference.length === 0) {
    return { normalizedReference, normalizedObserved, cer: null };
  }
  const dist = levenshteinDistance(normalizedReference, normalizedObserved);
  return {
    normalizedReference,
    normalizedObserved,
    cer: Number((dist / normalizedReference.length).toFixed(4)),
  };
}

export function buildOcrMeasurement(input: {
  readonly fieldName: string;
  readonly referenceTranscription: string | null;
  readonly rawObservedText: string | null;
  readonly visibility: OcrFieldMeasurement['visibility'];
  readonly method: OcrFieldMeasurement['method'];
  readonly confidence: OcrFieldMeasurement['confidence'];
  readonly notes?: string;
}): OcrFieldMeasurement {
  const canScore =
    input.visibility !== 'UNREADABLE_SMALL_OR_ANGLED'
    && input.visibility !== 'ABSENT'
    && input.referenceTranscription !== null
    && input.rawObservedText !== null;
  const computed = canScore
    ? computeCer(input.referenceTranscription, input.rawObservedText)
    : { normalizedReference: null, normalizedObserved: null, cer: null };

  return {
    fieldName: input.fieldName,
    referenceTranscription: input.referenceTranscription,
    rawObservedText: input.rawObservedText,
    normalizedObservedText: computed.normalizedObserved,
    normalizationRules: [...DEFAULT_OCR_NORMALIZATION_RULES],
    cer: computed.cer,
    visibility: input.visibility,
    method: input.method,
    confidence: input.confidence,
    ...(input.notes ? { notes: input.notes } : {}),
  };
}

/**
 * Deterministic static audit of a confirmed compiled prompt for anatomy/interaction
 * underspecification and theme material leakage risks.
 */
export function auditPromptForQualityRisks(
  prompt: string,
  subjectType: SubjectType,
): PromptQualityAudit {
  const promptSha256 = createHash('sha256').update(prompt, 'utf8').digest('hex');
  const promptBytes = Buffer.byteLength(prompt, 'utf8');
  const lower = prompt.toLowerCase();

  const mentionsParticipantCount = /\b(one|single)\s+(adult\s+)?(person|model|woman|man)\b/i.test(prompt);
  const mentionsExplicitHandCount = /\b(exactly\s+two|two\s+visible|only\s+two|single\s+hand|one\s+hand)\b/i.test(prompt);
  const mentionsExplicitHandAssignments =
    /\bone\s+hand\b[\s\S]{0,120}\b(other\s+hand|second\s+hand|while\s+the\s+other\s+\w+)\b/i.test(prompt);
  const pluralHandsMatches = prompt.match(/\bhands\b/gi) ?? [];
  const pluralHandsOccurrences = pluralHandsMatches.length;

  const mentionsMetallicStyling = /\b(brushed\s+champagne\s+metal|metallic|gold\s+accent|chrome|silver)\b/i.test(prompt);
  const mentionsWhiteCapExplicitly =
    /\b(cap\s+white|white\s+(?:matte\s+)?(?:dropper|cap|collar|bulb))\b/i.test(prompt);
  const hasEnvironmentalMaterialGuard =
    /environmental\s+styling\s+only[\s\S]{0,120}never\s+alter[\s\S]{0,80}(bottle|cap)/i.test(prompt);

  const findings: PromptAuditFinding[] = [];

  if (subjectType === 'HANDS' || subjectType === 'HUMAN_MODEL') {
    if (!mentionsParticipantCount) {
      findings.push({
        category: 'PROMPT_UNDERSPECIFICATION',
        code: 'MISSING_PARTICIPANT_COUNT',
        detail: `Prompt for ${subjectType} does not explicitly specify a single person/participant count.`,
      });
    }
    if (subjectType === 'HANDS' && (!mentionsExplicitHandCount || !mentionsExplicitHandAssignments)) {
      findings.push({
        category: 'PROMPT_UNDERSPECIFICATION',
        code: 'MISSING_HAND_ROLE_ASSIGNMENT',
        detail:
          'HANDS prompt does not specify exact hand count or assign which hand holds the bottle vs. the dropper.',
      });
    }
    if (subjectType === 'HANDS' && pluralHandsOccurrences >= 3) {
      findings.push({
        category: 'PROMPT_UNDERSPECIFICATION',
        code: 'REPEATED_PLURAL_HANDS_CLAUSES',
        detail: `Prompt repeats plural "hands" ${pluralHandsOccurrences} times across distinct action/framing clauses without unifying them to two hands.`,
        matchedExcerpt: lower.includes('hands gently hold cap') ? 'Hands gently hold cap ... hands poised over bottle ... layout of hands' : undefined,
      });
    }
  }

  if (mentionsMetallicStyling && !mentionsWhiteCapExplicitly) {
    findings.push({
      category: 'PROMPT_UNDERSPECIFICATION',
      code: 'UNSPECIFIED_CAP_COLOR_WITH_METALLIC_THEME',
      detail:
        'Prompt includes metallic environmental styling cues ("brushed champagne metal") without explicitly stating the protected white dropper cap color.',
    });
  }

  return {
    promptSha256,
    promptBytes,
    withinWorkerByteLimit: promptBytes <= WORKER_MAX_PROMPT_BYTES,
    subjectType,
    mentionsParticipantCount,
    mentionsExplicitHandCount,
    mentionsExplicitHandAssignments,
    pluralHandsOccurrences,
    mentionsMetallicStyling,
    mentionsWhiteCapExplicitly,
    hasEnvironmentalMaterialGuard,
    findings,
  };
}

/**
 * Normalizes weighted quality score over ONLY ASSESSED dimensions.
 * Never treats NOT_APPLICABLE or NOT_ASSESSED as 0 or 4.
 */
export function evaluateNormalizedWeightedScore(
  dimensions: Readonly<Record<QualityDimension, DimensionAssessment>>,
  weights: Readonly<Record<QualityDimension, number>> = DEFAULT_DIMENSION_WEIGHTS,
  weightsVersion = RUBRIC_WEIGHTS_VERSION,
): QualityScoreSummary {
  const notApplicableDimensions: QualityDimension[] = [];
  const notAssessedDimensions: QualityDimension[] = [];
  let assessedWeightSum = 0;
  let weightedPointsSum = 0;
  let assessedCount = 0;

  for (const dim of QUALITY_DIMENSIONS) {
    const entry = dimensions[dim];
    if (entry.status === 'NOT_APPLICABLE') {
      notApplicableDimensions.push(dim);
      continue;
    }
    if (entry.status === 'NOT_ASSESSED' || entry.score === null) {
      notAssessedDimensions.push(dim);
      continue;
    }
    const w = weights[dim] ?? 0;
    assessedWeightSum += w;
    weightedPointsSum += (entry.score / 4) * w;
    assessedCount += 1;
  }

  const applicableDimensionCount = QUALITY_DIMENSIONS.length - notApplicableDimensions.length;
  const coverageRatio =
    applicableDimensionCount > 0
      ? Number((assessedCount / applicableDimensionCount).toFixed(4))
      : 0;
  const normalizedWeightedScore =
    assessedWeightSum > 0
      ? Number(((weightedPointsSum / assessedWeightSum) * 100).toFixed(2))
      : null;

  return {
    weightsVersion,
    normalizedWeightedScore,
    applicableDimensionCount,
    assessedDimensionCount: assessedCount,
    notApplicableDimensions,
    notAssessedDimensions,
    coverageRatio,
    calibrationDisclaimer:
      'Initial uncalibrated engineering rubric score normalized over assessed applicable dimensions; not a calibrated probability of commercial performance.',
  };
}

const HARD_FAILURE_CODES_AT_MAJOR = new Set<DefectCode>([
  'PRODUCT_IDENTITY_MISMATCH',
  'PACKAGING_STRUCTURE_DISTORTION',
  'UNSUPPORTED_LABEL_CONTENT',
  'EXTRA_HAND',
  'EXTRA_LIMB',
  'MALFORMED_HAND',
  'HUMAN_PRESENCE_VIOLATION',
  'IMAGE_CORRUPTION',
]);

/**
 * Severity-aware quality decision policy.
 * Critical/major hard defects cannot be masked by a high weighted average.
 * Missing required applicable dimensions prevent automatic QUALITY_PASS.
 */
export function decideQualityOutcome(input: {
  readonly subjectType: SubjectType;
  readonly dimensions: Readonly<Record<QualityDimension, DimensionAssessment>>;
  readonly findings: readonly DefectFinding[];
}): { readonly decision: QualityDecision; readonly reasons: readonly string[] } {
  const reasons: string[] = [];

  // 1. Check required applicable dimensions for NOT_ASSESSED
  const missingRequired: QualityDimension[] = [];
  for (const dim of QUALITY_DIMENSIONS) {
    const entry = input.dimensions[dim];
    if (entry.status === 'NOT_ASSESSED') {
      missingRequired.push(dim);
    }
  }

  // 2. Check hard quality failure triggers BEFORE checking NOT_ASSESSED or average score
  const hardFailureFindings = input.findings.filter(
    (f) =>
      f.severity === 'CRITICAL'
      || (f.severity === 'MAJOR' && HARD_FAILURE_CODES_AT_MAJOR.has(f.defectCode)),
  );
  const zeroScoreDimensions = QUALITY_DIMENSIONS.filter(
    (dim) => input.dimensions[dim].status === 'ASSESSED' && input.dimensions[dim].score === 0,
  );

  if (hardFailureFindings.length > 0 || zeroScoreDimensions.length > 0) {
    for (const f of hardFailureFindings) {
      reasons.push(`Hard failure defect: ${f.defectCode} (${f.severity}) in ${f.dimension}.`);
    }
    for (const dim of zeroScoreDimensions) {
      reasons.push(`Critical rubric failure (score=0) in ${dim}.`);
    }
    return { decision: 'QUALITY_FAIL', reasons };
  }

  if (missingRequired.length > 0) {
    reasons.push(`Required applicable dimensions unassessed: ${missingRequired.join(', ')}.`);
    return { decision: 'QUALITY_NOT_ASSESSED', reasons };
  }

  // 3. Review triggers: MAJOR/MODERATE/MINOR findings, score <= 3, or LOW confidence / ambiguous evidence
  const reviewFindings = input.findings.filter(
    (f) => f.severity === 'MAJOR' || f.severity === 'MODERATE' || f.severity === 'MINOR',
  );
  const lowConfidenceDims = QUALITY_DIMENSIONS.filter(
    (dim) =>
      input.dimensions[dim].status === 'ASSESSED'
      && (input.dimensions[dim].confidence === 'LOW' || Boolean(input.dimensions[dim].uncertaintyNotes)),
  );
  const nonPerfectDims = QUALITY_DIMENSIONS.filter(
    (dim) =>
      input.dimensions[dim].status === 'ASSESSED'
      && input.dimensions[dim].score !== null
      && input.dimensions[dim].score <= 3,
  );

  if (reviewFindings.length > 0 || lowConfidenceDims.length > 0 || nonPerfectDims.length > 0) {
    for (const f of reviewFindings) {
      reasons.push(`Reviewable defect: ${f.defectCode} (${f.severity}) in ${f.dimension}.`);
    }
    for (const dim of lowConfidenceDims) {
      reasons.push(`Uncertainty preserved in ${dim} (requires human confirmation).`);
    }
    if (reviewFindings.length === 0 && lowConfidenceDims.length === 0) {
      reasons.push(`Sub-perfect rubric score in: ${nonPerfectDims.join(', ')}.`);
    }
    return { decision: 'QUALITY_REVIEW_REQUIRED', reasons };
  }

  reasons.push('All applicable dimensions assessed at score=4 with zero observed defects and high/medium confidence.');
  return { decision: 'QUALITY_PASS', reasons };
}

/**
 * Validates structural schema & domain invariants of an ImageQualityAssessment.
 */
export function validateQualityAssessment(assessment: unknown): QualityValidationResult {
  const errors: string[] = [];
  if (!assessment || typeof assessment !== 'object') {
    return { valid: false, errors: ['Assessment must be an object.'] };
  }
  const a = assessment as Partial<ImageQualityAssessment>;

  if (a.schemaVersion !== IMAGE_QUALITY_ASSESSMENT_VERSION) {
    errors.push(`Unsupported schemaVersion: ${String(a.schemaVersion)}.`);
  }
  if (!a.outputAssetId || typeof a.outputAssetId !== 'string') {
    errors.push('outputAssetId is required.');
  }
  if (!a.outputSha256 || !/^[a-f0-9]{64}$/i.test(a.outputSha256)) {
    errors.push('outputSha256 must be a 64-char hex digest.');
  }
  if (!a.compiledPromptSha256 || !/^[a-f0-9]{64}$/i.test(a.compiledPromptSha256)) {
    errors.push('compiledPromptSha256 must be a 64-char hex digest.');
  }
  if (!a.dimensions || typeof a.dimensions !== 'object') {
    errors.push('dimensions map is required.');
    return { valid: false, errors };
  }

  for (const dim of QUALITY_DIMENSIONS) {
    const entry = a.dimensions[dim];
    if (!entry) {
      errors.push(`Missing dimension entry: ${dim}.`);
      continue;
    }
    if (entry.status === 'ASSESSED') {
      if (entry.score === null || ![0, 1, 2, 3, 4].includes(entry.score)) {
        errors.push(`ASSESSED dimension ${dim} must have an integer rubric score 0..4.`);
      }
    } else if (entry.score !== null) {
      errors.push(`${entry.status} dimension ${dim} must have score=null (not ${entry.score}).`);
    }
  }

  // Enforce PRODUCT_ONLY anatomy rule: do not assign a perfect score merely because no human is present
  if (
    a.subjectType === 'PRODUCT_ONLY'
    && a.dimensions.HUMAN_ANATOMY?.status === 'ASSESSED'
    && !(a.findings ?? []).some((f) => f.defectCode === 'HUMAN_PRESENCE_VIOLATION')
  ) {
    errors.push('PRODUCT_ONLY images without HUMAN_PRESENCE_VIOLATION must mark HUMAN_ANATOMY as NOT_APPLICABLE.');
  }

  // Validate findings & no-fabricated-bbox invariant
  if (!Array.isArray(a.findings)) {
    errors.push('findings must be an array.');
  } else {
    for (let i = 0; i < a.findings.length; i += 1) {
      const f = a.findings[i];
      if (!DEFECT_CODE_SET.has(f.defectCode)) {
        errors.push(`findings[${i}] uses unknown defectCode: ${String(f.defectCode)}.`);
      }
      if (!f.evidence?.region) {
        errors.push(`findings[${i}] is missing evidence.region.`);
      } else {
        const { bbox, bboxSource, qualitativeLocation } = f.evidence.region;
        if (bbox !== null && bboxSource === 'NONE') {
          errors.push(`findings[${i}] has non-null bbox with bboxSource=NONE (fabricated bounding box forbidden).`);
        }
        if (bbox !== null) {
          if (
            !Array.isArray(bbox)
            || bbox.length !== 4
            || bbox.some((v) => typeof v !== 'number' || v < 0 || v > 1)
            || bbox[0] >= bbox[2]
            || bbox[1] >= bbox[3]
          ) {
            errors.push(`findings[${i}] has invalid normalized_xyxy bbox.`);
          }
        }
        if (!qualitativeLocation || qualitativeLocation.trim().length === 0) {
          errors.push(`findings[${i}] requires qualitativeLocation.`);
        }
      }
    }
  }

  // Verify decision policy consistency (no masked hard failures or auto-PASS with missing dims)
  if (a.subjectType && a.dimensions && Array.isArray(a.findings)) {
    const expected = decideQualityOutcome({
      subjectType: a.subjectType,
      dimensions: a.dimensions,
      findings: a.findings,
    });
    if (a.qualityDecision === 'QUALITY_PASS' && expected.decision !== 'QUALITY_PASS') {
      errors.push(`qualityDecision=QUALITY_PASS contradicts policy outcome ${expected.decision}.`);
    }
    if (expected.decision === 'QUALITY_FAIL' && a.qualityDecision !== 'QUALITY_FAIL') {
      errors.push(`Hard failure defect requires qualityDecision=QUALITY_FAIL, got ${String(a.qualityDecision)}.`);
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Generates engineering-ranked candidate interventions from confirmed findings.
 */
export function buildInterventionCandidates(
  findings: readonly DefectFinding[],
): readonly InterventionCandidate[] {
  const candidates: InterventionCandidate[] = [];
  let rank = 1;

  for (const finding of findings) {
    if (finding.defectCode === 'EXTRA_HAND' || finding.defectCode === 'EXTRA_LIMB') {
      candidates.push({
        rank: rank++,
        interventionType: 'PROMPT_CONSTRAINT_REFINEMENT',
        targetDefect: finding.defectCode,
        supportingObservation: finding.observation,
        rootCauseHypothesis:
          finding.rootCauseHypotheses[0]?.hypothesis
          ?? 'Prompt underspecifies exact participant/hand count and explicit per-hand object assignments.',
        expectedBenefit: 'Eliminate redundant third hand while keeping overhead skincare ritual composition intact.',
        implementationCost: 'LOW',
        gpuCost: 'LOW',
        productFidelityRisk: 'LOW',
        creativeAdherenceRisk: 'LOW',
        validationRequirement: 'Controlled single-variable E1 comparison against frozen E0 baseline at seed=103.',
      });
      candidates.push({
        rank: rank++,
        interventionType: 'SEED_VARIATION',
        targetDefect: finding.defectCode,
        supportingObservation: finding.observation,
        rootCauseHypothesis: 'Hand count failure may be sensitive to initial noise seed under overhead perspective.',
        expectedBenefit: 'Quantify whether extra-hand rate is seed-specific or systematic without changing prompt.',
        implementationCost: 'LOW',
        gpuCost: 'MEDIUM',
        productFidelityRisk: 'LOW',
        creativeAdherenceRisk: 'LOW',
        validationRequirement: 'Controlled multi-seed E2 test using exact original prompt.',
      });
    } else if (finding.defectCode === 'THEME_MATERIAL_LEAKAGE') {
      candidates.push({
        rank: rank++,
        interventionType: 'PROMPT_CONSTRAINT_REFINEMENT',
        targetDefect: finding.defectCode,
        supportingObservation: finding.observation,
        rootCauseHypothesis:
          finding.rootCauseHypotheses[0]?.hypothesis
          ?? 'Theme metallic material cues bleed onto cap when explicit white matte dropper finish is omitted.',
        expectedBenefit: 'Restore original white matte dropper cap while retaining champagne silk and travertine scene.',
        implementationCost: 'LOW',
        gpuCost: 'LOW',
        productFidelityRisk: 'LOW',
        creativeAdherenceRisk: 'LOW',
        validationRequirement: 'Controlled single-variable comparison adding explicit white matte dropper cap lock.',
      });
    } else if (finding.defectCode === 'LABEL_TEXT_CORRUPTION') {
      candidates.push({
        rank: rank++,
        interventionType: 'REFERENCE_CONDITIONING_REFINEMENT',
        targetDefect: finding.defectCode,
        supportingObservation: finding.observation,
        rootCauseHypothesis:
          finding.rootCauseHypotheses[0]?.hypothesis
          ?? 'Small bottle frame scale, angled perspective, or mixed label editions across references degrade text rendering.',
        expectedBenefit: 'Reduce headline/sub-copy character corruption by ensuring consistent front-label reference editions and stronger bottle prominence.',
        implementationCost: 'LOW',
        gpuCost: 'LOW',
        productFidelityRisk: 'LOW',
        creativeAdherenceRisk: 'MEDIUM',
        validationRequirement: 'Matched reference-pair comparison with measured brand/title CER.',
      });
    } else if (finding.defectCode === 'DISTRACTING_FOREGROUND_PROP') {
      candidates.push({
        rank: rank++,
        interventionType: 'MANUAL_REVIEW',
        targetDefect: finding.defectCode,
        supportingObservation: finding.observation,
        rootCauseHypothesis: 'Metallic theme material cues spawned unrequested secondary metallic foreground prop.',
        expectedBenefit: 'Flag for marketer review or refine negative styling constraint only if recurrent across seeds.',
        implementationCost: 'LOW',
        gpuCost: 'ZERO',
        productFidelityRisk: 'LOW',
        creativeAdherenceRisk: 'LOW',
        validationRequirement: 'Human review confirmation before changing theme material prompts.',
      });
    }
  }

  return candidates;
}
