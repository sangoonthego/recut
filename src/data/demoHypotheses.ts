import type { Hypothesis, Intervention, LockedVariable } from '@/types/hypothesis';

/**
 * Canonical hypotheses per docs/product/pipeline-contract.md#canonical-demo
 * The primary hypothesis is hyp-demo-proof-delay (rank 1).
 * Additional hypotheses exist as alternatives that the user does NOT select.
 */
export const demoHypotheses: Hypothesis[] = [
  {
    id: 'hyp-demo-proof-delay',
    weakRegionId: 'wr-demo-13-21',
    rank: 1,
    title: 'Bằng chứng xuất hiện quá muộn',
    confidence: 76,
    estimatedUplift: 'Ước tính hướng, không phải outcome',
    statement:
      'Viewers may leave during the application sequence because proof of outcome appears only after the Demo region.',
    prior:
      'Earlier proof cues are expected to improve relevance; directional estimate only, not an outcome.',
    evidence: [
      { label: 'Giữ chân tại 13s', value: '55%' },
      { label: 'Giữ chân tại 21s', value: '29%' },
      { label: 'Giảm giữ chân (tuyệt đối)', value: '−26 điểm %' },
      { label: 'Giảm giữ chân (tương đối)', value: '−47,3%' },
      { label: 'Tương tác trung bình', value: '0,70%' },
      { label: 'Delta tương tác vs benchmark', value: '−0,80 điểm %' },
      { label: 'CTR đoạn Demo', value: '0,58%' },
      { label: 'Delta CTR vs benchmark', value: '−1,92 điểm %' },
    ],
    reasoning:
      'Đoạn Demo (13–21s) là vùng mất giữ chân lớn nhất liên tục. Bằng chứng about outcome chỉ xuất hiện sau 21s, khi đa số viewer đã rời đi. Đưa proof preview sớm hơn có thể giữ chân qua vùng yếu. Đây là bằng chứng tương quan, không phải chẩn đoán nhân quả.',
  },
  {
    id: 'hyp-hook-weak',
    weakRegionId: 'wr-hook-0-3',
    rank: 2,
    title: 'Móc câu mở đầu yếu',
    confidence: 61,
    estimatedUplift: 'Ước tính hướng, không phải outcome',
    statement:
      'The opening hook may not create a strong enough pattern interrupt for the target audience.',
    prior:
      'Product-first hooks may improve early retention; directional estimate only.',
    evidence: [
      { label: 'Giảm giữ chân 0–3s', value: '−28%' },
      { label: 'CTR đoạn móc câu', value: '0,82%' },
      { label: 'Tỷ lệ tương tác', value: '1,10%' },
    ],
    reasoning:
      'Phần mở đầu chưa tạo được pattern interrupt rõ ràng. Sản phẩm xuất hiện muộn. Tuy nhiên giảm giữ chân 0–3s là bình thường trên nền tảng ngắn.',
  },
];

/**
 * Canonical intervention: int-proof-preview-timing
 * Only this intervention is valid for the canonical demo experiment.
 */
export const demoInterventions: Intervention[] = [
  {
    id: 'int-proof-preview-timing',
    hypothesisId: 'hyp-demo-proof-delay',
    targetRegionId: 'wr-demo-13-21',
    label: 'Thời điểm proof preview trong vùng Demo',
    description:
      'Đưa proof preview (1,5s hiển thị "Kết quả sau 7 ngày") vào vùng Demo sớm hơn để giữ chân viewer qua đoạn application sequence.',
    changeFamily: 'Timing of an existing proof preview',
    allowedChanges: ['proofPreviewStartTime'],
    thumbnail: 'proof',
    confidence: 76,
    estimatedUplift: 'Ước tính hướng, không phải outcome',
  },
];

/**
 * Canonical locked variables per docs/product/pipeline-contract.md#canonical-demo
 */
export const demoLockedVariables: LockedVariable[] = [
  { label: 'Móc câu', value: '"Da sáng khỏe sau 7 ngày" — giữ nguyên' },
  { label: 'Vấn đề', value: 'Da xỉn màu, nám, tàn nhang — giữ nguyên' },
  { label: 'Giới thiệu sản phẩm', value: 'Product reveal + core benefit — giữ nguyên' },
  { label: 'Footage ứng dụng', value: 'Application sequence — giữ nguyên' },
  { label: 'Khối bằng chứng chính', value: 'Before/after proof block — giữ nguyên' },
  { label: 'CTA', value: 'Mua ngay, giảm 30%, mã LUMINA30 — giữ nguyên' },
  { label: 'Sản phẩm', value: 'Vitamin C Brightening Serum' },
  { label: 'Ưu đãi', value: 'Giảm 30% — mã LUMINA30' },
  { label: 'Khán giả', value: 'Nữ 20–35, retargeting 30 ngày' },
  { label: 'Thời lượng', value: '33 giây' },
  { label: 'Preview asset', value: '"Kết quả sau 7 ngày" — cố định' },
  { label: 'Preview duration', value: '1,5 giây — cố định' },
];
