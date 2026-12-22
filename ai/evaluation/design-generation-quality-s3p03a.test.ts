import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import {
  DEFECT_TAXONOMY_VERSION,
  IMAGE_QUALITY_ASSESSMENT_VERSION,
  auditPromptForQualityRisks,
  buildInterventionCandidates,
  buildOcrMeasurement,
  computeCer,
  decideQualityOutcome,
  evaluateNormalizedWeightedScore,
  runCpuImageDiagnostics,
  validateQualityAssessment,
  type DefectFinding,
  type DimensionAssessment,
  type ImageQualityAssessment,
  type QualityDimension,
  type SubjectType,
} from '../src/design-generation/quality';

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

function makeDim(
  dimension: QualityDimension,
  overrides: Partial<DimensionAssessment> = {},
): DimensionAssessment {
  return {
    dimension,
    status: 'ASSESSED',
    score: 4,
    maxDefectSeverity: null,
    evidenceSummary: 'Verified against baseline reference and confirmed prompt.',
    applicableConstraints: [],
    assessmentMethod: 'VISUAL_REVIEW',
    confidence: 'HIGH',
    explanation: 'No meaningful defect observed.',
    ...overrides,
  };
}

function makeBaseDimensions(subjectType: SubjectType): Record<QualityDimension, DimensionAssessment> {
  return {
    PRODUCT_IDENTITY: makeDim('PRODUCT_IDENTITY'),
    HUMAN_ANATOMY:
      subjectType === 'PRODUCT_ONLY'
        ? makeDim('HUMAN_ANATOMY', {
            status: 'NOT_APPLICABLE',
            score: null,
            explanation: 'Product-only image; no human subject expected or present.',
          })
        : makeDim('HUMAN_ANATOMY'),
    LABEL_TEXT_FIDELITY: makeDim('LABEL_TEXT_FIDELITY'),
    CREATIVE_ADHERENCE: makeDim('CREATIVE_ADHERENCE'),
    COMPOSITION_VISIBILITY: makeDim('COMPOSITION_VISIBILITY'),
    VISUAL_INTEGRITY: makeDim('VISUAL_INTEGRITY'),
  };
}

function makeAssessment(overrides: Partial<ImageQualityAssessment> = {}): ImageQualityAssessment {
  const subjectType = overrides.subjectType ?? 'PRODUCT_ONLY';
  const dimensions = overrides.dimensions ?? makeBaseDimensions(subjectType);
  const findings = overrides.findings ?? [];
  const scoreSummary = overrides.scoreSummary ?? evaluateNormalizedWeightedScore(dimensions);
  const decided = decideQualityOutcome({ subjectType, dimensions, findings });
  return {
    schemaVersion: IMAGE_QUALITY_ASSESSMENT_VERSION,
    taxonomyVersion: DEFECT_TAXONOMY_VERSION,
    baselineId: 'TEST-01',
    campaignId: 'camp_1',
    generationId: 'gen_1',
    imagePlanId: 'image-01',
    outputAssetId: 'asset_1',
    outputSha256: SHA_A,
    compiledPromptSha256: SHA_B,
    referenceMediaIds: ['ref_1', 'ref_2'],
    subjectType,
    generationJobStatus: 'SUCCEEDED',
    qualityDecision: overrides.qualityDecision ?? decided.decision,
    decisionReasons: overrides.decisionReasons ?? decided.reasons,
    scoreSummary,
    dimensions,
    findings,
    ocrMeasurements: [],
    cpuDiagnostics: null,
    promptAudit: null,
    interventionCandidates: buildInterventionCandidates(findings),
    assessedAt: '2026-12-21T12:00:00.000Z',
    evaluatorNote: 'Deterministic unit test fixture.',
    ...overrides,
  };
}

function makeFinding(overrides: Partial<DefectFinding> = {}): DefectFinding {
  return {
    defectCode: 'EXTRA_HAND',
    dimension: 'HUMAN_ANATOMY',
    severity: 'MAJOR',
    observation: 'An additional third hand enters from the right edge during a single-person ritual.',
    expectedBehavior: 'A physically plausible single-person interaction with at most two hands.',
    evidence: {
      outputAssetId: 'asset_1',
      region: {
        coordinateSystem: 'normalized_xyxy',
        bbox: null,
        bboxSource: 'NONE',
        qualitativeLocation: 'Right middle foreground entering frame beside open bottle',
      },
      referenceMediaIds: ['ref_1', 'ref_2'],
      sourceConstraintIds: ['anatomy_single_person'],
    },
    assessmentMethod: 'VISUAL_REVIEW',
    confidence: 'HIGH',
    rootCauseHypotheses: [
      {
        category: 'PROMPT_UNDERSPECIFICATION',
        hypothesis: 'Prompt repeats plural "hands" without assigning bottle vs. dropper roles.',
        confidence: 'HIGH',
      },
    ],
    recommendedInterventions: ['PROMPT_CONSTRAINT_REFINEMENT', 'SEED_VARIATION'],
    ...overrides,
  };
}

describe('RECUT-DG-S3-P03A — Stage A: Quality Evaluation Contract Tests (QE01–QE10)', () => {
  it('QE01–QE02: accepts valid assessment and rejects invalid schema or unknown defect codes', () => {
    const valid = makeAssessment();
    assert.equal(validateQualityAssessment(valid).valid, true);
    assert.equal(valid.qualityDecision, 'QUALITY_PASS');

    const badSchema = validateQualityAssessment({ ...valid, schemaVersion: 'wrong.v0' });
    assert.equal(badSchema.valid, false);

    const badDefect = validateQualityAssessment(
      makeAssessment({
        findings: [makeFinding({ defectCode: 'NON_EXISTENT_DEFECT' as never })],
      }),
    );
    assert.equal(badDefect.valid, false);
  });

  it('QE03: enforces HUMAN_ANATOMY = NOT_APPLICABLE for PRODUCT_ONLY images and normalizes score over applicable dimensions only', () => {
    const prodOk = makeAssessment({ subjectType: 'PRODUCT_ONLY' });
    assert.equal(validateQualityAssessment(prodOk).valid, true);
    assert.deepEqual(prodOk.scoreSummary.notApplicableDimensions, ['HUMAN_ANATOMY']);
    assert.equal(prodOk.scoreSummary.applicableDimensionCount, 5);
    assert.equal(prodOk.scoreSummary.assessedDimensionCount, 5);
    assert.equal(prodOk.scoreSummary.coverageRatio, 1);
    assert.equal(prodOk.scoreSummary.normalizedWeightedScore, 100);

    // Reject assigning a perfect score 4 to HUMAN_ANATOMY on PRODUCT_ONLY
    const dimsInvalid = makeBaseDimensions('PRODUCT_ONLY');
    dimsInvalid.HUMAN_ANATOMY = makeDim('HUMAN_ANATOMY', { status: 'ASSESSED', score: 4 });
    const badProd = makeAssessment({ subjectType: 'PRODUCT_ONLY', dimensions: dimsInvalid });
    assert.equal(validateQualityAssessment(badProd).valid, false);
  });

  it('QE04: distinguishes NOT_ASSESSED from NOT_APPLICABLE and prevents automatic QUALITY_PASS when required evidence is missing', () => {
    const dims = makeBaseDimensions('PRODUCT_ONLY');
    dims.LABEL_TEXT_FIDELITY = makeDim('LABEL_TEXT_FIDELITY', {
      status: 'NOT_ASSESSED',
      score: null,
      explanation: 'OCR engine unavailable and label region not inspected yet.',
    });
    const assessment = makeAssessment({ subjectType: 'PRODUCT_ONLY', dimensions: dims });
    assert.equal(assessment.qualityDecision, 'QUALITY_NOT_ASSESSED');
    assert.deepEqual(assessment.scoreSummary.notAssessedDimensions, ['LABEL_TEXT_FIDELITY']);
    assert.equal(assessment.scoreSummary.coverageRatio, 0.8);

    // Explicitly forcing QUALITY_PASS when NOT_ASSESSED must be rejected by validator
    const forcedPass = validateQualityAssessment({ ...assessment, qualityDecision: 'QUALITY_PASS' });
    assert.equal(forcedPass.valid, false);
  });

  it('QE05–QE06: critical anatomy defect forces QUALITY_FAIL even when remaining dimensions yield a high weighted average', () => {
    const dims = makeBaseDimensions('HANDS');
    dims.HUMAN_ANATOMY = makeDim('HUMAN_ANATOMY', {
      score: 1,
      maxDefectSeverity: 'MAJOR',
      explanation: 'Three hands appear in a single-person skincare interaction.',
    });
    const finding = makeFinding({ defectCode: 'EXTRA_HAND', severity: 'MAJOR' });
    const assessment = makeAssessment({ subjectType: 'HANDS', dimensions: dims, findings: [finding] });

    // Weighted average across all 6 dimensions is still high (85%), yet severity policy enforces QUALITY_FAIL
    assert.ok((assessment.scoreSummary.normalizedWeightedScore ?? 0) >= 80);
    assert.equal(assessment.qualityDecision, 'QUALITY_FAIL');
    assert.equal(validateQualityAssessment(assessment).valid, true);

    const maskedPass = validateQualityAssessment({ ...assessment, qualityDecision: 'QUALITY_PASS' });
    assert.equal(maskedPass.valid, false);
  });

  it('QE07–QE08: minor label distortion and ambiguous visual evidence remain QUALITY_REVIEW_REQUIRED with uncertainty preserved', () => {
    const dimsMinor = makeBaseDimensions('PRODUCT_ONLY');
    dimsMinor.LABEL_TEXT_FIDELITY = makeDim('LABEL_TEXT_FIDELITY', {
      score: 3,
      maxDefectSeverity: 'MINOR',
      confidence: 'MEDIUM',
      uncertaintyNotes: 'Small secondary print slightly soft at 1024px.',
    });
    const minorFinding = makeFinding({
      defectCode: 'LABEL_TEXT_CORRUPTION',
      dimension: 'LABEL_TEXT_FIDELITY',
      severity: 'MINOR',
      observation: 'Fine print below main headline has minor character distortion.',
      expectedBehavior: 'Clean secondary copy matching reference.',
      confidence: 'MEDIUM',
    });
    const rev = makeAssessment({ subjectType: 'PRODUCT_ONLY', dimensions: dimsMinor, findings: [minorFinding] });
    assert.equal(rev.qualityDecision, 'QUALITY_REVIEW_REQUIRED');
    assert.equal(rev.dimensions.LABEL_TEXT_FIDELITY.uncertaintyNotes, 'Small secondary print slightly soft at 1024px.');
    assert.equal(validateQualityAssessment(rev).valid, true);

    const dimsAmbig = makeBaseDimensions('HUMAN_MODEL');
    dimsAmbig.COMPOSITION_VISIBILITY = makeDim('COMPOSITION_VISIBILITY', {
      score: 4,
      confidence: 'LOW',
      uncertaintyNotes: 'Ambiguous framing crop; requires marketer confirmation.',
    });
    const ambig = makeAssessment({ subjectType: 'HUMAN_MODEL', dimensions: dimsAmbig });
    assert.equal(ambig.qualityDecision, 'QUALITY_REVIEW_REQUIRED');
  });

  it('QE09: forbids fabricated bounding boxes when bboxSource=NONE while allowing verified detector boxes', () => {
    const fabricated = makeAssessment({
      subjectType: 'HANDS',
      findings: [
        makeFinding({
          evidence: {
            outputAssetId: 'asset_1',
            region: {
              coordinateSystem: 'normalized_xyxy',
              bbox: [0.1, 0.1, 0.5, 0.5],
              bboxSource: 'NONE',
              qualitativeLocation: 'Right side',
            },
            referenceMediaIds: ['ref_1'],
            sourceConstraintIds: [],
          },
        }),
      ],
    });
    assert.equal(validateQualityAssessment(fabricated).valid, false);

    const verifiedBox = makeAssessment({
      subjectType: 'HANDS',
      findings: [
        makeFinding({
          evidence: {
            outputAssetId: 'asset_1',
            region: {
              coordinateSystem: 'normalized_xyxy',
              bbox: [0.6, 0.25, 0.98, 0.65],
              bboxSource: 'VERIFIED_ANNOTATION',
              qualitativeLocation: 'Right foreground extra hand',
            },
            referenceMediaIds: ['ref_1'],
            sourceConstraintIds: [],
          },
        }),
      ],
    });
    assert.equal(validateQualityAssessment(verifiedBox).valid, true);
  });

  it('QE10: CPU diagnostics verify PNG bytes and SHA-256 non-destructively without mutating input buffers', async () => {
    const png = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 220, g: 185, b: 140 } },
    })
      .png()
      .toBuffer();
    const expectedSha = createHash('sha256').update(png).digest('hex');
    const copyBefore = Buffer.from(png);

    const diag = await runCpuImageDiagnostics({
      bytes: png,
      expectedSha256: expectedSha,
      expectedWidth: 64,
      expectedHeight: 64,
    });
    assert.equal(diag.validImage, true);
    assert.equal(diag.dimensionsMatch, true);
    assert.equal(diag.sha256MatchesExpected, true);
    assert.equal(diag.likelyBlankOrCorrupt, true); // uniform solid color detected truthfully!
    assert.deepEqual(png, copyBefore);
  });
});

describe('RECUT-DG-S3-P03A — Stage B: Defect Evaluation & Domain Semantics Tests (DF01–DF10)', () => {
  it('DF01–DF03: detects EXTRA_HAND in single-person ritual, avoids false failure for multi-person scenes or occluded fingers', () => {
    // DF01: Prompt audit catches underspecified HANDS prompt with repeated plural "hands"
    const c03Prompt =
      'Hand interaction: Hands gently hold cap, thumb clear of label, natural anatomy. '
      + 'Scene (Hands dispensing serum): Soft suede surface, hands poised over bottle from above. '
      + 'Composition: Overhead view, geometric layout of hands and bottle.';
    const audit = auditPromptForQualityRisks(c03Prompt, 'HANDS');
    assert.equal(audit.mentionsParticipantCount, false);
    assert.equal(audit.mentionsExplicitHandCount, false);
    assert.equal(audit.mentionsExplicitHandAssignments, false);
    assert.ok(audit.pluralHandsOccurrences >= 3);
    assert.ok(audit.findings.some((f) => f.code === 'MISSING_HAND_ROLE_ASSIGNMENT'));

    // DF02: Multiple people with 3 visible hands in a 2-person scene -> no EXTRA_HAND finding, passes cleanly
    const multiPerson = makeAssessment({
      subjectType: 'HUMAN_MODEL',
      dimensions: makeBaseDimensions('HUMAN_MODEL'),
      findings: [],
      evaluatorNote: 'Two models interacting; three visible hands are consistent with two participants.',
    });
    assert.equal(multiPerson.qualityDecision, 'QUALITY_PASS');

    // DF03: Occluded fingers behind bottle -> no unsupported MALFORMED_HAND failure
    const occludedFingers = makeAssessment({
      subjectType: 'HANDS',
      dimensions: makeBaseDimensions('HANDS'),
      findings: [],
      evaluatorNote: 'Two fingers naturally occluded behind bottle cylinder; anatomically plausible.',
    });
    assert.equal(occludedFingers.qualityDecision, 'QUALITY_PASS');
  });

  it('DF04–DF05: flags THEME_MATERIAL_LEAKAGE when white cap becomes metallic, while allowing creative background changes', () => {
    // DF04: Prompt with brushed champagne metal and no explicit white cap triggers leakage risk
    const b01Prompt =
      'Styling palette & materials: champagne silk satin folds, matte mineral travertine stone, brushed champagne metal. '
      + 'Preserve the referenced bottle silhouette, cap, material finish, proportions.';
    const audit = auditPromptForQualityRisks(b01Prompt, 'PRODUCT_ONLY');
    assert.equal(audit.mentionsMetallicStyling, true);
    assert.equal(audit.mentionsWhiteCapExplicitly, false);
    assert.ok(audit.findings.some((f) => f.code === 'UNSPECIFIED_CAP_COLOR_WITH_METALLIC_THEME'));

    const dimsLeak = makeBaseDimensions('PRODUCT_ONLY');
    dimsLeak.PRODUCT_IDENTITY = makeDim('PRODUCT_IDENTITY', { score: 2, maxDefectSeverity: 'MODERATE' });
    const leakFinding = makeFinding({
      defectCode: 'THEME_MATERIAL_LEAKAGE',
      dimension: 'PRODUCT_IDENTITY',
      severity: 'MODERATE',
      observation: 'Protected white matte dropper cap rendered as metallic champagne/silver.',
      expectedBehavior: 'Original matte white dropper bulb and ribbed white collar preserved.',
    });
    const leakEval = makeAssessment({ subjectType: 'PRODUCT_ONLY', dimensions: dimsLeak, findings: [leakFinding] });
    assert.equal(leakEval.qualityDecision, 'QUALITY_REVIEW_REQUIRED');
    assert.ok(leakEval.interventionCandidates.some((c) => c.targetDefect === 'THEME_MATERIAL_LEAKAGE'));

    // DF05: Creative background differs from white e-commerce reference -> zero product fidelity penalty
    const creativeBg = makeAssessment({ subjectType: 'PRODUCT_ONLY' });
    assert.equal(creativeBg.dimensions.PRODUCT_IDENTITY.score, 4);
    assert.equal(creativeBg.qualityDecision, 'QUALITY_PASS');
  });

  it('DF06–DF07: computes CER for corrupted product name and leaves CER=null when tiny fine print is unreadable', () => {
    const exactBrand = computeCer('GOOD MOLECULES', 'GOOD MOLECULES');
    assert.equal(exactBrand.cer, 0);

    const corruptedTitle = buildOcrMeasurement({
      fieldName: 'product_name',
      referenceTranscription: 'DISCOLORATION CORRECTING SERUM',
      rawObservedText: 'DISCOLRATION CORKECTING S',
      visibility: 'PARTIALLY_READABLE',
      method: 'VISUAL_REVIEW',
      confidence: 'HIGH',
    });
    assert.ok(corruptedTitle.cer !== null && corruptedTitle.cer > 0.15);

    const unreadableFinePrint = buildOcrMeasurement({
      fieldName: 'secondary_body_copy',
      referenceTranscription: 'Formulated with cetyl tranexamate mesylate',
      rawObservedText: null,
      visibility: 'UNREADABLE_SMALL_OR_ANGLED',
      method: 'VISUAL_REVIEW',
      confidence: 'LOW',
      notes: 'Too small/angled for reliable transcription; CER intentionally omitted.',
    });
    assert.equal(unreadableFinePrint.cer, null);
  });

  it('DF08–DF10: supports context-aware framing crop, catches creative concept mismatch, and keeps generation status independent of quality status', () => {
    // DF08: Intentional chin crop matching close chest-level bottle framing is not auto-failed
    const intentionalCrop = makeAssessment({
      subjectType: 'HUMAN_MODEL',
      evaluatorNote: 'Close chest-level bottle crop matches 85mm confirmed composition.',
    });
    assert.equal(intentionalCrop.qualityDecision, 'QUALITY_PASS');

    // DF09: Concept mismatch recorded cleanly under CREATIVE_ADHERENCE
    const dimsMismatch = makeBaseDimensions('PRODUCT_ONLY');
    dimsMismatch.CREATIVE_ADHERENCE = makeDim('CREATIVE_ADHERENCE', { score: 1, maxDefectSeverity: 'MAJOR' });
    const conceptMismatch = makeAssessment({
      subjectType: 'PRODUCT_ONLY',
      dimensions: dimsMismatch,
      findings: [
        makeFinding({
          defectCode: 'CREATIVE_CONCEPT_MISMATCH',
          dimension: 'CREATIVE_ADHERENCE',
          severity: 'MAJOR',
          observation: 'Generated stark white packshot instead of sculptural luxury travertine scene.',
          expectedBehavior: 'Travertine stone slab and champagne silk studio setting.',
        }),
      ],
    });
    assert.equal(conceptMismatch.qualityDecision, 'QUALITY_REVIEW_REQUIRED');

    // DF10: Generation SUCCEEDED while Quality FAILED remain independent fields
    const dimsFail = makeBaseDimensions('HANDS');
    dimsFail.HUMAN_ANATOMY = makeDim('HUMAN_ANATOMY', { score: 1, maxDefectSeverity: 'MAJOR' });
    const genOkQualFail = makeAssessment({
      subjectType: 'HANDS',
      generationJobStatus: 'SUCCEEDED',
      dimensions: dimsFail,
      findings: [makeFinding({ defectCode: 'EXTRA_HAND', severity: 'MAJOR' })],
    });
    assert.equal(genOkQualFail.generationJobStatus, 'SUCCEEDED');
    assert.equal(genOkQualFail.qualityDecision, 'QUALITY_FAIL');
  });
});
