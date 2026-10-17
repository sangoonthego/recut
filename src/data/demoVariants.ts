import type { Variant, RemakeSettings } from '@/types/remake';

/**
 * Canonical remake settings per docs/product/pipeline-contract.md#canonical-demo
 */
export const demoRemakeSettings: RemakeSettings = {
  hypothesisId: 'hyp-demo-proof-delay',
  interventionId: 'int-proof-preview-timing',
  targetRegionId: 'wr-demo-13-21',
  changeFamily: 'Timing of an existing proof preview',
  allowedChanges: ['proofPreviewStartTime'],
  previewDuration: 1.5,
  previewContent: 'Kết quả sau 7 ngày',
};

/**
 * Canonical controlled variants per docs/product/pipeline-contract.md#canonical-demo
 *
 * All variants share the same hypothesis, intervention, target region, and locked
 * variables. Only `proofPreviewStartTime` differs.
 *
 * No variant has isWinner — winner is derived from experiment results only.
 */
export const demoVariants: Variant[] = [
  {
    id: 'control',
    label: 'Bản gốc',
    description: 'Không có proof preview trước khối bằng chứng chính tại 21s.',
    hypothesisId: 'hyp-demo-proof-delay',
    interventionId: 'int-proof-preview-timing',
    targetRegionId: 'wr-demo-13-21',
    proofPreviewStartTime: 21,
    isControl: true,
    scenes: [
      { id: 'c-s1', name: 'Móc câu', startTime: 0, endTime: 3, function: 'hook', thumbnail: 'hook', locked: true },
      { id: 'c-s2', name: 'Vấn đề', startTime: 3, endTime: 7, function: 'problem', thumbnail: 'problem', locked: true },
      { id: 'c-s3', name: 'Giới thiệu', startTime: 7, endTime: 13, function: 'reveal', thumbnail: 'reveal', locked: true },
      { id: 'c-s4', name: 'Demo', startTime: 13, endTime: 21, function: 'demo', thumbnail: 'demo', locked: true, isTargetRegion: true },
      { id: 'c-s5', name: 'Bằng chứng', startTime: 21, endTime: 29, function: 'proof', thumbnail: 'proof', locked: true },
      { id: 'c-s6', name: 'CTA', startTime: 29, endTime: 33, function: 'cta', thumbnail: 'cta', locked: true },
    ],
  },
  {
    id: 'variant-A',
    label: 'Biến thể A',
    description: 'Proof preview bắt đầu tại 18s — muộn trong vùng Demo.',
    hypothesisId: 'hyp-demo-proof-delay',
    interventionId: 'int-proof-preview-timing',
    targetRegionId: 'wr-demo-13-21',
    proofPreviewStartTime: 18,
    isControl: false,
    scenes: [
      { id: 'a-s1', name: 'Móc câu', startTime: 0, endTime: 3, function: 'hook', thumbnail: 'hook', locked: true },
      { id: 'a-s2', name: 'Vấn đề', startTime: 3, endTime: 7, function: 'problem', thumbnail: 'problem', locked: true },
      { id: 'a-s3', name: 'Giới thiệu', startTime: 7, endTime: 13, function: 'reveal', thumbnail: 'reveal', locked: true },
      { id: 'a-s4', name: 'Demo + Preview @18s', startTime: 13, endTime: 21, function: 'demo', thumbnail: 'demo', locked: false, isTargetRegion: true },
      { id: 'a-s5', name: 'Bằng chứng', startTime: 21, endTime: 29, function: 'proof', thumbnail: 'proof', locked: true },
      { id: 'a-s6', name: 'CTA', startTime: 29, endTime: 33, function: 'cta', thumbnail: 'cta', locked: true },
    ],
  },
  {
    id: 'variant-B',
    label: 'Biến thể B',
    description: 'Proof preview bắt đầu tại 15s — sau 2 giây đầu của Demo.',
    hypothesisId: 'hyp-demo-proof-delay',
    interventionId: 'int-proof-preview-timing',
    targetRegionId: 'wr-demo-13-21',
    proofPreviewStartTime: 15,
    isControl: false,
    scenes: [
      { id: 'b-s1', name: 'Móc câu', startTime: 0, endTime: 3, function: 'hook', thumbnail: 'hook', locked: true },
      { id: 'b-s2', name: 'Vấn đề', startTime: 3, endTime: 7, function: 'problem', thumbnail: 'problem', locked: true },
      { id: 'b-s3', name: 'Giới thiệu', startTime: 7, endTime: 13, function: 'reveal', thumbnail: 'reveal', locked: true },
      { id: 'b-s4', name: 'Demo + Preview @15s', startTime: 13, endTime: 21, function: 'demo', thumbnail: 'demo', locked: false, isTargetRegion: true },
      { id: 'b-s5', name: 'Bằng chứng', startTime: 21, endTime: 29, function: 'proof', thumbnail: 'proof', locked: true },
      { id: 'b-s6', name: 'CTA', startTime: 29, endTime: 33, function: 'cta', thumbnail: 'cta', locked: true },
    ],
  },
  {
    id: 'variant-C',
    label: 'Biến thể C',
    description: 'Proof preview bắt đầu tại 13s — ngay tại điểm bắt đầu Demo.',
    hypothesisId: 'hyp-demo-proof-delay',
    interventionId: 'int-proof-preview-timing',
    targetRegionId: 'wr-demo-13-21',
    proofPreviewStartTime: 13,
    isControl: false,
    scenes: [
      { id: 'c2-s1', name: 'Móc câu', startTime: 0, endTime: 3, function: 'hook', thumbnail: 'hook', locked: true },
      { id: 'c2-s2', name: 'Vấn đề', startTime: 3, endTime: 7, function: 'problem', thumbnail: 'problem', locked: true },
      { id: 'c2-s3', name: 'Giới thiệu', startTime: 7, endTime: 13, function: 'reveal', thumbnail: 'reveal', locked: true },
      { id: 'c2-s4', name: 'Demo + Preview @13s', startTime: 13, endTime: 21, function: 'demo', thumbnail: 'demo', locked: false, isTargetRegion: true },
      { id: 'c2-s5', name: 'Bằng chứng', startTime: 21, endTime: 29, function: 'proof', thumbnail: 'proof', locked: true },
      { id: 'c2-s6', name: 'CTA', startTime: 29, endTime: 33, function: 'cta', thumbnail: 'cta', locked: true },
    ],
  },
];
