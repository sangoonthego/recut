import type { LearningRecord } from '@/types/memory';

/**
 * Initial confidence memory — historical learnings from DISTINCT experiments.
 *
 * MUST NOT include the current experiment learning (proof preview timing).
 * That learning is saved only after Stage 7 completes.
 */
export const demoLearningRecords: LearningRecord[] = [
  {
    id: 'learn-hist-001',
    pattern: 'UGC testimonial opener',
    context: 'Skincare serum · Nữ 18–30 · TikTok · 30s',
    intervention: 'Mở đầu bằng creator testimonial thay vì text overlay',
    outcome: 'CTR mô phỏng +12,4% · Hold rate +8%',
    confidence: 72,
    tests: 2,
    status: 'Đã kiểm chứng',
    createdAt: '2026-07-15',
  },
  {
    id: 'learn-hist-002',
    pattern: 'Urgency CTA repetition',
    context: 'Sunscreen SPF50 · Nữ 25–40 · TikTok · 28s',
    intervention: 'Lặp lại CTA urgency ở giây 15 và 28',
    outcome: 'CVR mô phỏng +9,1% · CPA −11%',
    confidence: 68,
    tests: 1,
    status: 'Đang thử nghiệm',
    createdAt: '2026-07-28',
  },
];
