import type { ExperimentConfig, ExperimentResult } from '@/types/experiment';

export const demoExperimentConfig: ExperimentConfig = {
  objective: 'Tối ưu CTR',
  trafficSplit: [
    { variant: 'Bản gốc', percentage: 25 },
    { variant: 'Biến thể A', percentage: 25 },
    { variant: 'Biến thể B', percentage: 25 },
    { variant: 'Biến thể C', percentage: 25 },
  ],
  primaryKpi: 'CTR',
  secondaryKpi: 'CPA',
  duration: '7 ngày mô phỏng',
  audience: 'Nữ 20–35, retargeting 30 ngày',
  market: 'Việt Nam',
};

/**
 * Canonical experiment results per docs/product/pipeline-contract.md#canonical-demo
 *
 * Winner is derived: variant-B beats Control on CTR, does not worsen CPA,
 * confidence ≥ 90%. The isWinner flag is kept for derivation convenience
 * but MUST NOT be exposed before Stage 7 completion.
 */
export const demoExperimentResults: ExperimentResult[] = [
  {
    variantId: 'control',
    variantLabel: 'Bản gốc',
    ctr: 1.42,
    ctrUplift: 0,
    holdRate: 57.6,
    cpa: 42650,
    purchases: 1256,
    confidence: 0,
    isWinner: false,
  },
  {
    variantId: 'variant-A',
    variantLabel: 'Biến thể A',
    ctr: 1.68,
    ctrUplift: 18.3,
    holdRate: 59.1,
    cpa: 38990,
    purchases: 1438,
    confidence: 78,
    isWinner: false,
  },
  {
    variantId: 'variant-B',
    variantLabel: 'Biến thể B',
    ctr: 1.97,
    ctrUplift: 38.7,
    holdRate: 63.4,
    cpa: 31250,
    purchases: 1842,
    confidence: 94,
    isWinner: true,
  },
  {
    variantId: 'variant-C',
    variantLabel: 'Biến thể C',
    ctr: 1.57,
    ctrUplift: 10.6,
    holdRate: 58.0,
    cpa: 41120,
    purchases: 1298,
    confidence: 61,
    isWinner: false,
  },
];
