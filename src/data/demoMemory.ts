import type { LearningRecord } from '@/types/memory';

export const demoLearningRecords: LearningRecord[] = [
  {
    id: 'learn-001',
    pattern: 'Benefit-first product hook',
    context: 'Skincare · Nữ 20–35 · TikTok',
    intervention: 'Đưa sản phẩm + lợi ích vào 3 giây đầu',
    outcome: 'CTR +38.7% · CPA giảm 27%',
    confidence: 94,
    tests: 3,
    status: 'Đã kiểm chứng',
    createdAt: '2026-08-10',
  },
  {
    id: 'learn-002',
    pattern: 'Early social proof',
    context: 'Skincare · Nữ 25–40 · TikTok',
    intervention: 'Đưa bằng chứng trước đoạn vấn đề',
    outcome: 'Hold rate +12% · CTR +15%',
    confidence: 81,
    tests: 2,
    status: 'Đã kiểm chứng',
    createdAt: '2026-08-05',
  },
  {
    id: 'learn-003',
    pattern: 'UGC testimonial opener',
    context: 'Skincare · Nữ 18–30 · TikTok',
    intervention: 'Mở đầu bằng creator testimonial',
    outcome: 'CTR +10.6% · Hold rate +0.4%',
    confidence: 61,
    tests: 1,
    status: 'Đang thử nghiệm',
    createdAt: '2026-08-15',
  },
];
