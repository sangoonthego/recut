import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { auditCorpus } from '../../ai/evaluation/design-generation-cel04/corpus-audit';
import { requireEvidence } from '../../ai/evaluation/design-generation-cel04/integrity';
import { adjudicationSchema, policyDigest, releasePolicySchema } from '../../ai/evaluation/design-generation-cel04/release-gate';
import type { ImplementationEvidence } from '../../ai/evaluation/design-generation-cel04/report';
import { reviewers } from '../../ai/evaluation/design-generation-cel04/reviewer-package';
import { historicalDefaults, historicalReader, jsonText, outputStore } from './design-generation-cel04-files.mts';
import { evaluateRun, importScores, lockScores, prepareRun, runReport, runStatus } from './design-generation-cel04-run.mts';

const usage = 'Usage: node --import tsx scripts/evaluation/design-generation-cel04-cli.mts <audit|prepare|status|policy-digest|import-scores|lock-scores|evaluate|report> [--output <external-run-dir>]';

export async function main(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    help: { type: 'boolean' }, output: { type: 'string' }, 'p05-freeze': { type: 'string' }, 'p05-run': { type: 'string' },
    closure: { type: 'string' }, 'cel02-run': { type: 'string' }, 'cel03-run': { type: 'string' }, references: { type: 'string' },
    input: { type: 'string' }, reviewer: { type: 'string' }, policy: { type: 'string' }, adjudication: { type: 'string' }, verification: { type: 'string' },
  } });
  if (values.help) return { exit: 0, output: usage + '\n\nHistorical root overrides accept the exact manifest directories. Import requires --input, --reviewer, and --policy. Evaluate accepts --adjudication after score lock.\n' };
  requireEvidence(positionals.length === 1, usage);
  const command = positionals[0];
  const load = <T,>(file?: string): T => {
    requireEvidence(file, 'Required file argument missing');
    return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as T;
  };
  const output = (value: unknown, exit = 0) => ({ output: jsonText(value), exit });
  if (command === 'policy-digest') {
    const policy = releasePolicySchema.parse(load(values.policy));
    return output({ version: policy.version, policyDigest: policyDigest(policy), manifestDigest: policy.manifestDigest, protocolDigest: policy.protocolDigest });
  }
  const paths = { ...historicalDefaults, p05Freeze: values['p05-freeze'] ?? historicalDefaults.p05Freeze, p05Run: values['p05-run'] ?? historicalDefaults.p05Run,
    closure: values.closure ?? historicalDefaults.closure, cel02Run: values['cel02-run'] ?? historicalDefaults.cel02Run, cel03Run: values['cel03-run'] ?? historicalDefaults.cel03Run,
    references: values.references ?? historicalDefaults.references };
  if (command === 'audit' || command === 'prepare') {
    const port = historicalReader(paths);
    const audit = await auditCorpus(port);
    const inventory = { technicalReadiness: audit.ready ? 'PASS' : 'FAIL', preliminaryReleaseDecision: audit.ready ? 'PENDING_EVALUATION' : 'NO_GO', manifestDigest: audit.manifestDigest,
      uniqueGenerations: audit.manifest.images.length, distinctByteContents: new Set(audit.manifest.images.map(row => row.sha256)).size, reusedComparators: audit.cel02?.pairs.length ?? 0,
      perCohort: audit.integrity, inventoryFailures: audit.inventoryFailures, p05DryRun: audit.p05?.dryRun, p05RequestInventoryDigest: audit.p05?.requestInventoryDigest, telemetry: audit.telemetry,
      diagnostics: { decoded: audit.diagnostics.images.length, distanceCount: audit.diagnostics.pairwiseDistances.length, exactDuplicates: audit.diagnostics.exactDuplicateGroups } };
    if (command === 'audit' || !audit.ready) return output(inventory, audit.ready ? 0 : 2);
    requireEvidence(values.output, '--output is required for prepare');
    const evidence = values.verification ? load<ImplementationEvidence>(values.verification) : undefined;
    return output(await prepareRun(outputStore(values.output, paths), audit, port, evidence));
  }
  requireEvidence(values.output, usage);
  const store = outputStore(values.output, paths);
  if (command === 'status') return output(runStatus(store));
  if (command === 'report') return { output: runReport(store), exit: 0 };
  if (command === 'import-scores') {
    const reviewer = reviewers.find(id => id === values.reviewer);
    requireEvidence(reviewer && values.input, 'import-scores requires --reviewer and --input');
    return output(importScores(store, reviewer, resolve(values.input), releasePolicySchema.parse(load(values.policy))));
  }
  if (command === 'lock-scores') return output(lockScores(store));
  if (command === 'evaluate') {
    const decision = evaluateRun(store, values.adjudication ? adjudicationSchema.parse(load(values.adjudication)) : undefined);
    return output(decision, 'evaluationStatus' in decision ? 2 : 0);
  }
  throw new Error(usage);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then(result => {
    process.stdout.write(result.output);
    process.exitCode = result.exit;
  }).catch(error => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
