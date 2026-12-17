import {
  DesignDomainError,
  EDITABLE_CORRECTION_FIELDS,
  VISUAL_FACT_FIELDS,
  type DesignAnalysis,
  type DesignApprovedFactItem,
  type DesignBaseProduct,
  type DesignFactCandidate,
  type DesignFactDecision,
  type DesignFactField,
  type DesignProductEvidence,
  type DesignProductFacts,
  type EditableCorrectionField,
  type VisualFactField,
} from './model';
import { hasForbiddenMedicalOrAbsoluteClaim, isClaimValuePermitted } from './grounding';

const EDITABLE_FIELD_SET = new Set<string>(EDITABLE_CORRECTION_FIELDS);
const VISUAL_FIELD_SET = new Set<string>(VISUAL_FACT_FIELDS);

export interface ConfirmProductInput {
  readonly expectedRevision: number;
  readonly currentDraftRevision: number;
  readonly currentIdentityDigest: string;
  readonly analysis: DesignAnalysis | null;
  readonly analysisId: string;
  readonly baseProduct: DesignBaseProduct;
  readonly decisions: readonly DesignFactDecision[];
}

export interface ResolvedConfirmation {
  readonly canonicalFacts: DesignProductFacts;
  readonly visualFacts: readonly DesignApprovedFactItem[];
  readonly approvedFacts: readonly DesignApprovedFactItem[];
  readonly resolvedDecisions: readonly {
    readonly factId: string;
    readonly field: DesignFactField;
    readonly action: 'ACCEPT' | 'REJECT' | 'CORRECT';
    readonly originalValue: string;
    readonly finalValue: string | null;
    readonly origin: 'OBSERVED' | 'INFERRED';
  }[];
}

function isEditableCorrectionField(field: DesignFactField): field is EditableCorrectionField {
  return EDITABLE_FIELD_SET.has(field);
}

function isVisualFactField(field: DesignFactField): field is VisualFactField {
  return VISUAL_FIELD_SET.has(field);
}

function dedupeStrings(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/**
 * Enforces 1-to-1 candidate decisions, editable MVP allowlist, claim safety,
 * and canonical required ProductProfile fields before atomic confirmation.
 */
export function validateAndResolveConfirmation(
  input: ConfirmProductInput,
): ResolvedConfirmation {
  if (input.expectedRevision !== input.currentDraftRevision) {
    throw new DesignDomainError(
      'DESIGN_REVISION_CONFLICT',
      'Draft revision does not match the current revision.',
    );
  }
  if (
    !input.analysis
    || input.analysis.id !== input.analysisId
    || input.analysis.identityDigest !== input.currentIdentityDigest
  ) {
    throw new DesignDomainError(
      'DESIGN_ANALYSIS_STALE',
      'Analysis does not match the current product and selected references.',
    );
  }

  const candidateById = new Map<string, DesignFactCandidate>(
    input.analysis.facts.map((fact) => [fact.factId, fact]),
  );
  const seenIds = new Set<string>();

  const scalarOverrides: Partial<Record<'name' | 'brand' | 'category' | 'summary' | 'productType' | 'targetAudience', string>> = {};
  const listAdditions: Record<'benefits' | 'ingredients' | 'claims' | 'usps' | 'useCases', string[]> = {
    benefits: [],
    ingredients: [],
    claims: [],
    usps: [],
    useCases: [],
  };
  const visualFactMap = new Map<VisualFactField, DesignApprovedFactItem>();
  const approvedFacts: DesignApprovedFactItem[] = [];
  const evidenceEntries: DesignProductEvidence[] = [];
  const resolvedDecisions: ResolvedConfirmation['resolvedDecisions'][number][] = [];

  for (const decision of input.decisions) {
    const candidate = candidateById.get(decision.factId);
    if (!candidate) {
      throw new DesignDomainError(
        'DESIGN_FACT_NOT_PERMITTED',
        `Unknown candidate factId ${decision.factId}.`,
      );
    }
    if (seenIds.has(decision.factId)) {
      throw new DesignDomainError(
        'DESIGN_CONFIRMATION_INCOMPLETE',
        `Duplicate decision for factId ${decision.factId}.`,
      );
    }
    seenIds.add(decision.factId);

    if (decision.action === 'REJECT') {
      resolvedDecisions.push({
        factId: candidate.factId,
        field: candidate.field,
        action: 'REJECT',
        originalValue: candidate.value,
        finalValue: null,
        origin: candidate.origin,
      });
      continue;
    }

    let finalValue: string;
    if (decision.action === 'CORRECT') {
      if (!isEditableCorrectionField(candidate.field)) {
        throw new DesignDomainError(
          'DESIGN_FACT_NOT_PERMITTED',
          `Field ${candidate.field} cannot be corrected in Design MVP.`,
        );
      }
      finalValue = decision.value.trim();
      if (!finalValue) {
        throw new DesignDomainError(
          'DESIGN_CONFIRMATION_INCOMPLETE',
          `Correction for ${candidate.field} cannot be empty.`,
        );
      }
      if (candidate.field === 'category' && finalValue !== 'Skincare' && finalValue !== 'Cosmetics') {
        throw new DesignDomainError(
          'DESIGN_FACT_NOT_PERMITTED',
          'Category must be Skincare or Cosmetics.',
        );
      }
      if (hasForbiddenMedicalOrAbsoluteClaim(finalValue)) {
        throw new DesignDomainError(
          'DESIGN_FACT_NOT_PERMITTED',
          `Corrected value for ${candidate.field} contains an unsupported claim.`,
        );
      }
    } else {
      finalValue = candidate.value.trim();
      if (!finalValue) {
        throw new DesignDomainError(
          'DESIGN_CONFIRMATION_INCOMPLETE',
          `Accepted value for ${candidate.field} cannot be empty.`,
        );
      }
      if (!isClaimValuePermitted(candidate.field, finalValue, input.baseProduct)) {
        throw new DesignDomainError(
          'DESIGN_FACT_NOT_PERMITTED',
          `Candidate fact for ${candidate.field} is not permitted without supporting source data.`,
        );
      }
    }

    resolvedDecisions.push({
      factId: candidate.factId,
      field: candidate.field,
      action: decision.action,
      originalValue: candidate.value,
      finalValue,
      origin: candidate.origin,
    });

    approvedFacts.push({
      factId: candidate.factId,
      field: candidate.field,
      value: finalValue,
    });

    if (isVisualFactField(candidate.field)) {
      visualFactMap.set(candidate.field, {
        factId: candidate.factId,
        field: candidate.field,
        value: finalValue,
      });
    } else if (
      candidate.field === 'name'
      || candidate.field === 'brand'
      || candidate.field === 'category'
      || candidate.field === 'summary'
      || candidate.field === 'productType'
      || candidate.field === 'targetAudience'
    ) {
      scalarOverrides[candidate.field] = finalValue;
      evidenceEntries.push({
        field: candidate.field,
        value: finalValue,
        source: decision.action === 'CORRECT' ? 'user-claim' : 'product-input',
      });
    } else {
      listAdditions[candidate.field].push(finalValue);
      evidenceEntries.push({
        field: candidate.field,
        value: finalValue,
        source: decision.action === 'CORRECT' ? 'user-claim' : 'product-input',
      });
    }
  }

  for (const factId of candidateById.keys()) {
    if (!seenIds.has(factId)) {
      throw new DesignDomainError(
        'DESIGN_CONFIRMATION_INCOMPLETE',
        `Missing confirmation decision for factId ${factId}.`,
      );
    }
  }

  const name = (scalarOverrides.name ?? input.baseProduct.name).trim();
  const brand = (scalarOverrides.brand ?? input.baseProduct.brand).trim();
  const rawCategory = (scalarOverrides.category ?? input.baseProduct.category).trim();
  const summary = (scalarOverrides.summary ?? input.baseProduct.description).trim();

  if (!name || !brand || !summary || (rawCategory !== 'Skincare' && rawCategory !== 'Cosmetics')) {
    throw new DesignDomainError(
      'DESIGN_CONFIRMATION_INCOMPLETE',
      'Confirmed product profile requires non-empty name, brand, summary and valid category.',
    );
  }

  const productType = (scalarOverrides.productType ?? input.baseProduct.productType ?? '').trim();
  const targetAudience = (scalarOverrides.targetAudience ?? input.baseProduct.targetAudience ?? '').trim();

  const canonicalFacts: DesignProductFacts = {
    name,
    brand,
    category: rawCategory,
    summary,
    ...(productType ? { productType } : {}),
    benefits: dedupeStrings([...input.baseProduct.benefits, ...listAdditions.benefits]),
    usps: dedupeStrings(listAdditions.usps),
    ingredients: dedupeStrings([...input.baseProduct.ingredients, ...listAdditions.ingredients]),
    claims: dedupeStrings([...input.baseProduct.claims, ...listAdditions.claims]),
    ...(targetAudience ? { targetAudience } : {}),
    useCases: dedupeStrings(listAdditions.useCases),
    evidence: evidenceEntries,
    missingFields: [],
  };

  return {
    canonicalFacts,
    visualFacts: [...visualFactMap.values()],
    approvedFacts,
    resolvedDecisions,
  };
}
