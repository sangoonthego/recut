import sharp from 'sharp';
import { designDigest } from '../../src/design-generation/contract';
import { sha256 } from '../../src/local-foundation/context';
import { csv, parseCsv } from './csv';
import type { CorpusAudit } from './corpus-audit';
import { reviewerPng } from './image-diagnostics';
import { EvidenceReader, requireEvidence, same } from './integrity';
import { loadP05References } from './p05';
import { defectCodes, loadRubrics, p05Protocol, severities, type EvaluationRubric } from './protocols';
import type { ArtifactReader, ExperimentCohort, ExperimentMembership } from './types';

export const reviewers = ['reviewer-01', 'reviewer-02'] as const;
export type ReviewerId = typeof reviewers[number];
export const assignmentSeed = 'cel04-blind.v1:20261219';

export interface ScoringTarget {
  cohort: ExperimentCohort;
  kind: 'image' | 'campaign' | 'preference';
  visibleId: string;
  subjectId: string;
  membership?: ExperimentMembership;
}

export interface ReviewerAssignment {
  version: 'cel04-reviewer.v1';
  reviewerId: ReviewerId;
  manifestDigest: string;
  packageId: string;
  rubricRevisions: Record<ExperimentCohort, string>;
}

export interface PackagePlan {
  assignment: ReviewerAssignment;
  targets: ScoringTarget[];
  templateHashes: Record<string, string>;
  files: Map<string, Buffer>;
}

export const celScoreFiles = ['image-scores.csv', 'campaign-scores.csv', 'critical-defects.csv', 'pair-preferences.csv'] as const;
export const p05ImageFile = (id: ReviewerId) => 'p05/score-templates/' + id + '-image-scores.csv';
export const p05CampaignFile = (id: ReviewerId) => 'p05/score-templates/' + id + '-campaign-scores.csv';
export const imageHeader = ['cohort', 'imageId', 'metricId', 'score', 'notes'];
export const campaignHeader = ['cohort', 'campaignId', 'metricId', 'score', 'notes'];
export const defectsHeader = ['cohort', 'imageId', 'defectCode', 'severity', 'description', 'supportingObservation'];
export const preferenceHeader = ['cohort', 'pairId', 'option', 'notes'];

export function anonymousIds(subjects: string[], prefix: string, seed = assignmentSeed) {
  same(new Set(subjects).size, subjects.length, 'Unique anonymous assignment subjects');
  return new Map([...subjects].sort((left, right) => sha256(seed + ':' + left).localeCompare(sha256(seed + ':' + right))).map((id, index) => [id, prefix + String(index + 1).padStart(2, '0')]));
}

const legacyLeak = /CONDITION_[AB]_V|design-image-compiler|v2\.2\.1-effects|cel(?:02|03)_\d{8}|(?:\b[a-z]:[\\/]|\/home\/)|rawRestrictedSha256|sanitized-provenance|blind-mapping/i;

export async function verifyReviewerFiles(files: Map<string, Buffer>, reviewerId: ReviewerId) {
  for (const [path, bytes] of files) {
    requireEvidence(!legacyLeak.test(path) && !path.includes(reviewerId === 'reviewer-01' ? 'reviewer-02' : 'reviewer-01'), 'Restricted reviewer filename: ' + path);
    if (path.endsWith('.png')) {
      const meta = await sharp(bytes).metadata();
      requireEvidence(!meta.exif && !meta.xmp && !meta.iptc && !meta.comments?.length, 'Unexpected reviewer PNG metadata: ' + path);
      // sharp exposes standard metadata. Inspect PNG text chunks as well, including compressed text.
      for (let start = 8; start + 12 <= bytes.length;) {
        const length = bytes.readUInt32BE(start);
        const type = bytes.toString('ascii', start + 4, start + 8);
        requireEvidence(start + 12 + length <= bytes.length && !['tEXt', 'zTXt', 'iTXt', 'eXIf'].includes(type), 'Unexpected reviewer PNG chunk: ' + path);
        start += length + 12;
      }
    } else requireEvidence(!legacyLeak.test(bytes.toString('utf8')), 'Restricted reviewer content: ' + path);
  }
}

function scoreGrid(targets: ScoringTarget[], metricKind: 'image' | 'campaign', rubrics: EvaluationRubric[]) {
  const head = metricKind === 'image' ? imageHeader : campaignHeader;
  return csv([head, ...targets.filter(target => target.kind === metricKind && target.cohort !== 'P05_COMPILER').flatMap(target =>
    rubrics.find(rubric => rubric.cohort === target.cohort)![metricKind].map(metric => [target.cohort, target.visibleId, metric.id, '', '']))]);
}

function targetLine(target: ScoringTarget) {
  const info = target.membership!.context;
  const role = info.requestedRole && info.requestedRole !== info.role ? info.role + ' (approved fallback for ' + info.requestedRole + ')' : info.role;
  return '- [' + target.visibleId + '](../evaluation-images/' + target.visibleId + '.png) · ' + role + (info.treatment ? ' · ' + info.treatment : '') + (info.mechanism ? ' · ' + info.mechanism : '');
}

function imageTable(targets: ScoringTarget[]) {
  const ids = targets.map(target => target.visibleId);
  return '| ' + ids.join(' | ') + ' |\n| ' + ids.map(() => '---').join(' | ') + ' |\n| ' + ids.map(id => '![' + id + '](../evaluation-images/' + id + '.png)').join(' | ') + ' |\n';
}

function blankLegacy(bytes: Buffer, scoresStart: number, expected: number) {
  const [header, ...rows] = parseCsv(bytes.toString('utf8'));
  same(rows.length, expected, 'P05 template row count');
  requireEvidence(rows.every(row => row.length === header.length && row.slice(scoresStart).every(cell => cell === '')), 'P05 source contains nonblank or malformed reviewer rows. Audit the original separately.');
}

export async function preparePackages(audit: CorpusAudit, port: ArtifactReader) {
  requireEvidence(audit.ready && audit.p05, 'Reviewer preparation requires all three verified cohorts');
  const reader = new EvidenceReader(port);
  const rubrics = loadRubrics(reader);
  const refs = loadP05References(reader);
  const common = new Map<string, Buffer>();
  const put = (name: string, value: string | Buffer) => common.set(name, Buffer.from(value));
  const context = audit.manifest.memberships.filter(row => row.cohort !== 'P05_COMPILER');
  const imageIds = anonymousIds(context.map(row => row.imageId), 'I');
  const pairIds = anonymousIds(audit.manifest.pairs.filter(pair => pair.cohort === 'CEL02_CINEMATIC').map(pair => pair.id), 'P');
  const campaignIds = anonymousIds(audit.manifest.campaigns.map(campaign => campaign.id), 'C');
  const targets: ScoringTarget[] = context.map(row => ({ cohort: row.cohort, kind: 'image', visibleId: imageIds.get(row.imageId)!, subjectId: row.imageId, membership: row }));
  targets.sort((left, right) => left.visibleId.localeCompare(right.visibleId));
  for (const target of targets) {
    const source = audit.manifest.images.find(image => image.imageId === target.subjectId)!;
    put('evaluation-images/' + target.visibleId + '.png', await reviewerPng(reader.bytes(source.root, source.file, { sha256: source.sha256, sizeBytes: source.bytes })));
  }
  const refLinks = new Map<string, string[]>();
  for (const [index, ref] of refs.filter(item => item.conditioningEligible).entries()) {
    const file = 'reference-images/R' + (index + 1) + '.png';
    put(file, await reviewerPng(reader.bytes('p05Freeze', ref.derivativePath, ref.derivativeSha256)));
    const links = refLinks.get(ref.benchmarkProductId) ?? [];
    links.push('[' + ref.semanticRoles.join(', ') + '](../' + file + ')');
    refLinks.set(ref.benchmarkProductId, links);
    put('reference-images/R' + (index + 1) + '-credit.md', 'Open Beauty Facts contributor image, CC BY-SA 3.0. Resized and re-encoded for review.\n\n[Product page](' + ref.sourcePageUrl + ') · [Original](' + ref.originalImageUrl + ') · [License](https://creativecommons.org/licenses/by-sa/3.0/)\n');
  }
  const imageTargets = [...targets];
  const describe = (row: ExperimentMembership) => '# ' + row.context.product + '\n\nTheme — ' + row.context.theme + '\n\nReferences — ' + refLinks.get(row.context.productId)!.join(' · ') + '\n\nExplicit creative restrictions — ' + (row.context.restrictions.join('; ') || 'None specified') + '\n\nPreserve the supplied product appearance and avoid invented packaging, formula, claims, captions and watermarks.\n';
  for (const [id, visibleId] of pairIds) {
    const members = imageTargets.filter(target => target.membership?.comparisonId === id);
    const info = members[0].membership!;
    put('comparison-sheets/' + visibleId + '.md', describe(info) + '\nAssess both images as artistic product photographs. Intended visual mechanism — ' + info.context.mechanism + '.\n\n' + imageTable(members));
    targets.push({ cohort: 'CEL02_CINEMATIC', kind: 'preference', visibleId, subjectId: id });
  }
  for (const [id, visibleId] of campaignIds) {
    const campaign = audit.manifest.campaigns.find(row => row.id === id)!;
    const members = imageTargets.filter(target => target.membership?.campaignId === id);
    put('campaign-sheets/' + visibleId + '.md', describe(members[0].membership!) + '\n' + campaign.themeGuidance + '\n\nEligible roles — ' + campaign.eligibleRoles.join(', ') + '\n\nEvidence-excluded roles — ' + campaign.excludedRoles.map(row => row.role + ' (' + row.reason + ')').join(', ') + '\n\n' + members.map(targetLine).join('\n') + '\n\n' + imageTable(members.slice(0, 2)) + '\n' + imageTable(members.slice(2)));
    targets.push({ cohort: 'CEL03_CAMPAIGN', kind: 'campaign', visibleId, subjectId: id });
  }
  for (const row of audit.p05.mapping) {
    const subjectId = 'P05_COMPILER:' + row.pairId + '_' + row.conditionId;
    targets.push({ cohort: 'P05_COMPILER', kind: 'image', visibleId: row.reviewItemId, subjectId, membership: audit.manifest.memberships.find(item => item.imageId === subjectId) });
  }
  for (const row of audit.p05.campaigns) targets.push({ cohort: 'P05_COMPILER', kind: 'campaign', visibleId: row.productId + ':' + row.campaignSetLabel, subjectId: row.productId + ':' + row.conditionId });
  for (const pair of audit.p05.pairs) targets.push({ cohort: 'P05_COMPILER', kind: 'preference', visibleId: pair.id, subjectId: pair.id });
  put('image-scores.csv', scoreGrid(targets, 'image', rubrics));
  put('campaign-scores.csv', scoreGrid(targets, 'campaign', rubrics));
  put('critical-defects.csv', csv([defectsHeader]));
  put('pair-preferences.csv', csv([preferenceHeader, ...targets.filter(row => row.kind === 'preference').map(row => [row.cohort, row.visibleId, '', ''])]));
  for (const rubric of rubrics) put(rubric.cohort + '-rubric.json', JSON.stringify(rubric, null, 2) + '\n');
  for (const file of audit.p05.reviewerFiles) {
    const pin = audit.manifest.artifacts.find(row => row.root === 'p05Run' && row.file === 'outputs/blinded/' + file);
    requireEvidence(pin, 'P05 package bytes were not verified: ' + file);
    put('p05/' + file, reader.bytes('p05Run', pin.file, pin.sha256));
  }
  const rubricRevisions = { P05_COMPILER: p05Protocol.revision, CEL02_CINEMATIC: rubrics[0].revision, CEL03_CAMPAIGN: rubrics[1].revision };
  const packages: PackagePlan[] = [];
  for (const reviewerId of reviewers) {
    const files = new Map(common);
    for (const [file, count, start] of [[p05ImageFile(reviewerId), 18, 5], [p05CampaignFile(reviewerId), 6, 3]] as const) {
      const source = 'outputs/blinded/' + reviewerId + '/' + file.split('/').at(-1);
      const bytes = reader.bytes('p05Run', source);
      blankLegacy(bytes, start, count);
      files.set(file, bytes);
    }
    const templateHashes = Object.fromEntries([...files].map(([file, bytes]) => [file, sha256(bytes)]));
    const base = { version: 'cel04-reviewer.v1' as const, reviewerId, manifestDigest: audit.manifestDigest, rubricRevisions };
    const assignment = { ...base, packageId: designDigest({ ...base, seed: assignmentSeed, templateHashes }) };
    files.set('assignment.json', Buffer.from(JSON.stringify(assignment, null, 2) + '\n'));
    files.set('submission.json', Buffer.from(JSON.stringify({ ...assignment, revision: 1, supersedes: null, exposure: '', independent: false }, null, 2) + '\n'));
    files.set('instructions.md', Buffer.from('# Independent visual review\n\nComplete your own scores before discussing the images. If you have already seen the outputs identified by method, set exposure to INFORMED in submission.json. Otherwise use BLINDED. Set independent to true only if you performed the assessment independently. The operator must confirm the review protocol before scoring.\n\nUse the original P05 rubric, reference and review sheets under p05. Its score templates are under p05/score-templates. Use the individual images and the comparison and campaign sheets for the other cohorts. Score every required row using its rubric. Binary metrics require PASS or FAIL. P05 may use N/A only according to its rubric. Explain any conditional P05 N/A in notes. Leave optional preferences blank, select TIE, or state the visible image ID you prefer.\n\nRecord observable defects in critical-defects.csv with supporting detail. P05 critical codes may also be recorded in its original score column. Severity is CRITICAL for material identity, factual or hard-restriction problems, MAJOR for defects that require substantial correction, MINOR for localized issues and COSMETIC for presentation issues. Minor small-text artifacts need evidence of material impact before a critical classification.\n\nCodes — ' + defectCodes.join(', ') + '\n\nSeverities — ' + severities.join(', ') + '\n\nReturn submission.json and all six scoring CSVs to the evaluation operator.\n'));
    await verifyReviewerFiles(files, reviewerId);
    packages.push({ assignment, targets, templateHashes, files });
  }
  return { packages, rubrics };
}
