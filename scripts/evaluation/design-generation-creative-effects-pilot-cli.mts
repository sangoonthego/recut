import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import fluxProfileDoc from '../../ai/design-worker/flux3-int8-convrot-profile.json';
import { designDigest, validateDesign, type Binding, type WorkerProfile } from '../../ai/src/design-generation/contract';
import type { CreativeContext } from '../../ai/src/design-generation/baseline-planner';
import type { AvailableReference } from '../../ai/src/design-generation/references';
import type { DesignThemeId } from '../../ai/src/design-generation/theme-dna';
import {
  buildCinematicCapabilityPilotBundle,
  buildMixedTreatmentCampaignValidationPlan,
  type BaselineArtisticReferenceInput,
} from '../../ai/evaluation/design-generation-creative-effects-pilot';

const LIVE_PROFILE = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');
const CONFIRMED_ROOT = 'C:/temp/recut-p05-benchmark-confirmed';
const EXECUTION_MANIFEST_PATH = 'C:/temp/recut-p05-benchmark-execution/p05-b-full/p05b_full_20261219_084800/provenance/consolidated-output-manifest.json';
const PILOT_OUTPUT_ROOT = 'C:/temp/recut-dg-cinematic-pilot-01';

const TARGET_CASES = [
  {
    pairId: 'P05_PAIR_03',
    benchmarkProductId: 'P01_SERUM',
    explicitRestrictions: ['no water droplets'],
    brand: 'The Ordinary',
    name: 'Hyaluronic Acid 2% + B5',
    category: 'Skincare',
    productType: 'serum',
    container: 'frosted glass dropper bottle',
    themeId: 'clinical-science' as DesignThemeId,
  },
  {
    pairId: 'P05_PAIR_06',
    benchmarkProductId: 'P02_SUNSCREEN',
    explicitRestrictions: [] as string[],
    brand: 'La Roche-Posay',
    name: 'Anthelios UVMune 400 SPF 50+ Hydrating Milk',
    category: 'Skincare',
    productType: 'sunscreen',
    container: 'matte white and orange squeeze tube',
    themeId: 'optical-art' as DesignThemeId,
  },
  {
    pairId: 'P05_PAIR_09',
    benchmarkProductId: 'P03_MOISTURIZER',
    explicitRestrictions: [] as string[],
    brand: 'NIVEA',
    name: 'Creme 150 mL',
    category: 'Skincare',
    productType: 'moisturizer',
    container: 'Flat round blue aluminum tin',
    themeId: 'sculptural-luxury' as DesignThemeId,
  },
] as const;

interface ExperimentEntry {
  pairId: string;
  conditionId: string;
  benchmarkProductId: string;
  themeId: DesignThemeId;
  seed: number;
  compilerVersion: string;
  promptText: string;
  promptBytes: number;
  generationSpecDigest: string;
  referenceBindings: Binding[];
  workerRequestPreview: { requestDigest: string };
}

interface RefManifestRecord {
  mediaId: string;
  derivativeAssetId: string;
  derivativeSha256: string;
  sizeBytes: number;
  roles: AvailableReference['metadata']['roles'];
  quality: AvailableReference['metadata']['quality'];
  identityMatch: AvailableReference['metadata']['identityMatch'];
}

interface ExecOutputEntry {
  pairId: string;
  conditionId: string;
  attemptId: string;
  workerEpoch: string;
  outputSha256: string;
  outputBytes: number;
}

function buildContextForProduct(cfg: (typeof TARGET_CASES)[number]): CreativeContext {
  const id = `cinematic_pilot_01_${cfg.benchmarkProductId.toLowerCase()}`;
  const settings: CreativeContext['settings'] = {
    themeId: cfg.themeId,
    requestedRoles: ['artistic'],
    includeContent: false,
    locale: 'vi-VN',
    platform: 'instagram',
    objective: 'awareness',
  };
  const digest = designDigest({ id, brand: cfg.brand, name: cfg.name, settings });
  return {
    generationId: id,
    snapshotDigest: digest,
    profile: {
      id: `prof_${id}`,
      projectId: 'proj_cinematic_pilot_01',
      productId: cfg.benchmarkProductId,
      version: 1,
      facts: {
        brand: cfg.brand,
        name: cfg.name,
        category: cfg.category,
        productType: cfg.productType,
        summary: `${cfg.brand} ${cfg.name} (${cfg.container})`,
        benefits: [],
        usps: [],
        ingredients: [],
        claims: [],
        useCases: ['daily skincare'],
        evidence: [],
        missingFields: [],
      },
      provenance: {
        provider: 'baseline',
        modelVersion: 'p05-confirmed-product-evidence',
        promptVersion: 'v1',
        configurationVersion: 'v1',
        inputDigest: digest,
        simulated: true,
        createdAt: '2026-12-19T00:00:00Z',
      },
      status: 'approved',
      confirmedAt: '2026-12-19T00:00:00Z',
    },
    visualProfileId: `vp_${id}`,
    visualFacts: [
      { factId: 'vf_container', field: 'container', value: cfg.container },
    ],
    approvedFacts: [],
    settings,
  };
}

function main(): void {
  const exp = JSON.parse(readFileSync(`${CONFIRMED_ROOT}/manifests/experiment.json`, 'utf8')) as {
    entries: ExperimentEntry[];
    products: { benchmarkProductId: string; productIdentity: string }[];
  };
  const refManifest = JSON.parse(readFileSync(`${CONFIRMED_ROOT}/manifests/reference-manifest.json`, 'utf8')) as RefManifestRecord[];
  const execManifest = JSON.parse(readFileSync(EXECUTION_MANIFEST_PATH, 'utf8')) as {
    outputs: ExecOutputEntry[];
  };

  const refByMediaId = new Map<string, RefManifestRecord>(refManifest.map(r => [r.mediaId, r]));

  const cases: BaselineArtisticReferenceInput[] = TARGET_CASES.map(cfg => {
    const entry = exp.entries.find(e => e.pairId === cfg.pairId && e.conditionId === 'CONDITION_B_V2_1');
    if (!entry) throw new Error(`MISSING_P05_ENTRY:${cfg.pairId}`);
    const execRec = execManifest.outputs.find(o => o.pairId === cfg.pairId && o.conditionId === 'CONDITION_B_V2_1');
    if (!execRec) throw new Error(`MISSING_P05B3_EXEC:${cfg.pairId}`);
    const prod = exp.products.find(p => p.benchmarkProductId === cfg.benchmarkProductId);

    const refs: AvailableReference[] = entry.referenceBindings.map(b => {
      const m = refByMediaId.get(b.mediaId);
      const sha = m?.derivativeSha256 ?? b.sha256;
      return {
        derivativeAssetId: b.derivativeAssetId,
        derivativeSha256: sha,
        sizeBytes: m?.sizeBytes ?? 350_000,
        metadata: {
          mediaId: b.mediaId,
          sha256: sha,
          roles: [b.role],
          quality: 'USABLE',
          identityMatch: 'MATCH',
          evidence: [],
        },
      };
    });

    return {
      pairId: cfg.pairId,
      benchmarkProductId: cfg.benchmarkProductId,
      productIdentity: prod?.productIdentity ?? `${cfg.brand} ${cfg.name}`,
      themeId: cfg.themeId,
      seed: entry.seed,
      context: buildContextForProduct(cfg),
      references: refs,
      primaryMediaId: entry.referenceBindings[0].mediaId,
      explicitRestrictions: cfg.explicitRestrictions,
      baselineV21: {
        compilerVersion: entry.compilerVersion,
        promptText: entry.promptText,
        promptBytes: entry.promptBytes,
        specDigest: entry.generationSpecDigest,
        workerRequestDigest: entry.workerRequestPreview.requestDigest,
        p05B3JobId: execRec.attemptId,
        p05B3WorkerEpoch: execRec.workerEpoch,
        p05B3OutputSha256: execRec.outputSha256,
        p05B3OutputBytes: execRec.outputBytes,
        referenceBindings: entry.referenceBindings,
      },
    };
  });

  const pilotBundle = buildCinematicCapabilityPilotBundle({ profile: LIVE_PROFILE, cases });
  const mixedPlan = buildMixedTreatmentCampaignValidationPlan();

  mkdirSync(resolve(PILOT_OUTPUT_ROOT, 'requests'), { recursive: true });
  writeFileSync(resolve(PILOT_OUTPUT_ROOT, 'pilot-manifest.json'), `${JSON.stringify(pilotBundle, null, 2)}\n`, 'utf8');
  writeFileSync(resolve(PILOT_OUTPUT_ROOT, 'mixed-treatment-campaign-plan.json'), `${JSON.stringify(mixedPlan, null, 2)}\n`, 'utf8');
  writeFileSync(resolve(PILOT_OUTPUT_ROOT, 'evaluation-rubric.json'), `${JSON.stringify(pilotBundle.evaluationRubric, null, 2)}\n`, 'utf8');

  for (const cand of pilotBundle.candidates) {
    const reqPath = resolve(PILOT_OUTPUT_ROOT, 'requests', `${cand.pilotCaseId}_${cand.benchmarkProductId}.request.json`);
    writeFileSync(reqPath, `${JSON.stringify(cand.workerRequestPayload, null, 2)}\n`, 'utf8');
  }

  // Offline Worker FluxProfile + ComfyUI graph verification via Python (0 network calls, 0 GPU calls)
  const pyCode = [
    'import json, pathlib, sys',
    'sys.path.insert(0, str(pathlib.Path("ai/design-worker").resolve()))',
    'from workflow import FluxProfile',
    'profile_doc = json.loads(pathlib.Path("ai/design-worker/flux3-int8-convrot-profile.json").read_text(encoding="utf-8"))',
    'profile = FluxProfile(profile_doc, simulation=False)',
    'root = pathlib.Path(sys.argv[1])',
    'manifest = json.loads((root / "pilot-manifest.json").read_text(encoding="utf-8"))',
    'results = []',
    'for c in manifest["candidates"]:',
    '    req = c["workerRequestPayload"]',
    '    worker_req = {',
    '        "profileId": req["modelProfileId"],',
    '        "modelDigest": req["modelDigest"],',
    '        "workflowDigest": req["workflowDigest"],',
    '        "inference": req["inference"],',
    '        "prompt": req["prompt"]["text"],',
    '        "references": [{"slot": r["slot"], "role": r["role"], "sha256": r["sha256"]} for r in req["references"]],',
    '    }',
    '    profile.verify_request(worker_req)',
    '    fnames = [f"staged_ref_{r[\'slot\']}.png" for r in req["references"]]',
    '    graph, out_node = profile.compile(worker_req, fnames, "recut_pilot_check")',
    '    results.append({"pilotCaseId": c["pilotCaseId"], "valid": True, "graphCompiled": True, "outputNode": out_node, "nodeCount": len(graph), "promptBytes": len(req["prompt"]["text"].encode("utf-8")), "refCount": len(req["references"]), "seed": req["inference"]["seed"]})',
    'print(json.dumps({"pythonProfileValidation": "PASS", "validatedCount": len(results), "cases": results}))',
  ].join('\n');

  const pyOut = execFileSync('python', ['-B', '-c', pyCode, PILOT_OUTPUT_ROOT], { encoding: 'utf8' });
  const pyResult = JSON.parse(pyOut);
  writeFileSync(resolve(PILOT_OUTPUT_ROOT, 'offline-worker-validation.json'), `${JSON.stringify(pyResult, null, 2)}\n`, 'utf8');

  console.log(JSON.stringify({
    pilotOutputRoot: PILOT_OUTPUT_ROOT,
    bundleDigest: pilotBundle.bundleDigest,
    candidateCount: pilotBundle.candidates.length,
    pythonProfileValidation: pyResult,
    candidates: pilotBundle.candidates.map(c => ({
      pilotCaseId: c.pilotCaseId,
      baselinePairId: c.baselinePairId,
      product: c.benchmarkProductId,
      themeId: c.themeId,
      seed: c.seed,
      primaryEffect: c.expectedVisualMechanism.primaryEffectLabel,
      promptBytesV21: c.baselineProvenance.promptBytes,
      promptBytesV22: c.promptBytesV22,
      controlledLocksOk: Object.entries(c.controlledVariableComparison)
        .filter(([k]) => k !== 'changedVariables')
        .every(([, v]) => v === true),
      requestDigest: c.workerRequestPayload.requestDigest,
    })),
  }, null, 2));
}

main();
