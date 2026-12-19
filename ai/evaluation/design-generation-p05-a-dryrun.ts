import sharp from 'sharp';
import fluxProfileDoc from '../design-worker/flux3-int8-convrot-profile.json';
import type { CreativeContext, RequestedRole } from '../src/design-generation/baseline-planner';
import type { DesignThemeId } from '../src/design-generation/baseline-themes';
import { designDigest, validateDesign, type WorkerProfile } from '../src/design-generation/contract';
import { buildBlindEvaluationPackage } from './design-generation-p05/evaluation-protocol';
import { runOfflineExecutionDryRun } from './design-generation-p05/execution-preflight';
import {
  buildControlledExperimentBundle,
  type BenchmarkProductExperimentInput,
} from './design-generation-p05/experiment-builder';
import { auditProductIndependence } from './design-generation-p05/product-selection';
import { prepareReferenceDerivativeFromBuffer } from './design-generation-p05/reference-preparation';

const liveProfile = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');

async function makeSyntheticPng(r: number, g: number, b: number): Promise<Buffer> {
  return sharp({ create: { width: 128, height: 128, channels: 3, background: { r, g, b } } }).png().toBuffer();
}

function makeDemoContext(opts: {
  id: string;
  brand: string;
  name: string;
  productType: string;
  themeId: DesignThemeId;
  roles: RequestedRole[];
}): CreativeContext {
  const settings: CreativeContext['settings'] = {
    themeId: opts.themeId,
    requestedRoles: opts.roles,
    includeContent: false,
    locale: 'vi-VN',
    platform: 'instagram',
    objective: 'awareness',
  };
  const digest = designDigest(opts);
  return {
    generationId: opts.id,
    snapshotDigest: digest,
    profile: {
      id: `prof_${opts.id}`,
      projectId: 'proj_p05a_demo',
      productId: `prd_${opts.id}`,
      version: 1,
      facts: {
        brand: opts.brand,
        name: opts.name,
        category: 'Skincare',
        productType: opts.productType,
        summary: `${opts.brand} ${opts.name} daily skincare.`,
        benefits: ['hydration'],
        usps: ['gentle'],
        ingredients: [],
        claims: [],
        useCases: ['daily routine'],
        evidence: [],
        missingFields: [],
      },
      provenance: {
        provider: 'baseline',
        modelVersion: 'p05a-synthetic-demo',
        promptVersion: 'v1',
        configurationVersion: 'v1',
        inputDigest: digest,
        simulated: true,
        createdAt: '2026-12-18T00:00:00Z',
      },
      status: 'approved',
      confirmedAt: '2026-12-18T00:00:00Z',
    },
    visualProfileId: `vp_${opts.id}`,
    visualFacts: [],
    approvedFacts: [],
    settings,
  };
}

async function main() {
  const specs: readonly {
    id: string;
    brand: string;
    name: string;
    container: string;
    themeId: DesignThemeId;
    rgb: [number, number, number];
    baseSeed: number;
    rationale: string;
    restrictions?: string[];
  }[] = [
    { id: 'P01_SERUM_SYNTH', brand: 'Luma Derm', name: 'Ceramide Drops', container: 'dropper bottle', themeId: 'clinical-science', rgb: [220, 232, 240], baseSeed: 4201, rationale: 'Clinical Science serum dropper baseline (synthetic demo only)', restrictions: ['no water droplets'] },
    { id: 'P02_SUNSCREEN_SYNTH', brand: 'Helio', name: 'Mineral UV Tube', container: 'squeeze tube', themeId: 'optical-art', rgb: [245, 244, 236], baseSeed: 4211, rationale: 'Optical Art sunscreen tube baseline (synthetic demo only)' },
    { id: 'P03_MOISTURIZER_SYNTH', brand: 'Nube', name: 'Barrier Cream Jar', container: 'moisturizer jar', themeId: 'sculptural-luxury', rgb: [232, 224, 214], baseSeed: 4221, rationale: 'Sculptural Luxury moisturizer jar baseline (synthetic demo only)' },
  ];

  const products: BenchmarkProductExperimentInput[] = [];
  const refBuffers = new Map<string, Buffer>();

  for (const s of specs) {
    const rawBuf = await makeSyntheticPng(...s.rgb);
    const prep = await prepareReferenceDerivativeFromBuffer({
      mediaId: `m_${s.id}_front`,
      inputOrder: 0,
      bytes: rawBuf,
      provenanceKind: 'SYNTHETIC',
      visuallyReviewed: true,
      userConfirmedIdentity: 'MATCH',
      explicitRoles: ['FRONT'],
      profile: liveProfile,
    });
    refBuffers.set(prep.derivative.derivativeSha256, prep.derivative.derivativeBuffer);

    const selection = auditProductIndependence({
      benchmarkProductId: s.id,
      productIdentity: `${s.brand} ${s.name}`,
      brand: s.brand,
      productName: s.name,
      category: 'Skincare',
      containerType: s.container,
      provenanceKind: 'SYNTHETIC',
      sourceProvenance: 'In-memory sharp synthetic demonstration buffer (NOT real held-out product photography)',
      referenceMediaIds: [prep.derivative.mediaId],
      sourceContentDigests: [prep.derivative.sourceSha256],
      rightsOrAuthorizationStatus: 'SYNTHETIC_FIXTURE_ONLY',
      selectionRationale: s.rationale,
    });

    products.push({
      selection,
      context: makeDemoContext({
        id: `gen_${s.id}`,
        brand: s.brand,
        name: s.name,
        productType: s.container,
        themeId: s.themeId,
        roles: ['hero', 'lifestyle', 'artistic'],
      }),
      mediaInputs: [prep.mediaInput],
      primaryMediaId: prep.derivative.mediaId,
      userIntent: s.restrictions ? { explicitRestrictions: s.restrictions } : undefined,
      baseSeed: s.baseSeed,
      themeSelectionRationale: s.rationale,
    });
  }

  const bundle = buildControlledExperimentBundle({
    gitHeadReported: 'a27f6c1d8d2c0d7f50add50254cc12e2f068e39a',
    profile: liveProfile,
    products,
  });
  const blindPkg = buildBlindEvaluationPackage(bundle.entries, 20261218);
  const dryRun = runOfflineExecutionDryRun({
    bundle,
    profile: liveProfile,
    referenceBuffersBySha256: refBuffers,
    executionOrderSeed: 20261218,
  });

  console.log(JSON.stringify({
    experimentId: bundle.experimentId,
    provenanceKind: bundle.provenanceKind,
    realBenchmarkReady: bundle.realBenchmarkReady,
    manifestDigest: bundle.manifestDigest,
    v1SourceDigest: bundle.sourceProvenance.v1SourceDigest,
    v21SourceDigest: bundle.sourceProvenance.v21SourceDigest,
    pairCount: bundle.pairReports.length,
    entryCount: bundle.entries.length,
    pairStatuses: bundle.pairReports.map(p => ({ pairId: p.pairId, status: p.status })),
    promptBytesByPair: bundle.pairReports.map(p => {
      const a = bundle.entries.find(e => e.pairId === p.pairId && e.conditionId === 'CONDITION_A_V1');
      const b = bundle.entries.find(e => e.pairId === p.pairId && e.conditionId === 'CONDITION_B_V2_1');
      return {
        pairId: p.pairId,
        product: b?.benchmarkProductId,
        role: b?.effectiveRole,
        theme: b?.themeId,
        v1Bytes: a?.promptBytes,
        v21Bytes: b?.promptBytes,
        v21Mandatory: b?.expectedMandatoryRequirements !== 'UNAVAILABLE_IN_V1' ? b?.expectedMandatoryRequirements.length : 0,
        status: p.status,
      };
    }),
    blindReviewerItemCount: blindPkg.reviewerItems.length,
    dryRunPassed: dryRun.dryRunPassed,
    validatedRequestCount: dryRun.validatedRequestCount,
    estimatedGpuBudgetsSec: dryRun.estimatedGpuBudgetsSec,
    executionPlan: dryRun.executionPlan.map(s => ({
      order: s.order,
      pairId: s.pairId,
      conditionId: s.conditionId,
      seed: s.seed,
      status: s.executionStatus,
    })),
    blockers: dryRun.blockers,
  }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
