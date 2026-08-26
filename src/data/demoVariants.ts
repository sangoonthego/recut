import type { Variant, RemakeSettings } from '@/types/remake';

export const demoRemakeSettings: RemakeSettings = {
  hookType: 'Benefit-first product shot',
  pacing: 'Nhanh (2–3s/cảnh)',
  proofPosition: 'Sớm — trước đoạn vấn đề',
  textOverlay: 'Da sáng khỏe sau 7 ngày',
  creatorAngle: 'UGC-style cận mặt',
  ctaTone: 'Khẩn cấp + giảm giá',
};

export const demoVariants: Variant[] = [
  {
    id: 'control',
    label: 'Bản gốc',
    description: 'Creative gốc chưa chỉnh sửa',
    isControl: true,
    isWinner: false,
    scenes: [
      { id: 'c-s1', name: 'Móc câu', startTime: 0, endTime: 3, function: 'hook', thumbnail: 'hook', locked: true },
      { id: 'c-s2', name: 'Vấn đề', startTime: 3, endTime: 7, function: 'problem', thumbnail: 'problem', locked: true },
      { id: 'c-s3', name: 'Giới thiệu', startTime: 7, endTime: 13, function: 'reveal', thumbnail: 'reveal', locked: true },
      { id: 'c-s4', name: 'Demo', startTime: 13, endTime: 21, function: 'demo', thumbnail: 'demo', locked: true },
      { id: 'c-s5', name: 'Bằng chứng', startTime: 21, endTime: 29, function: 'proof', thumbnail: 'proof', locked: true },
      { id: 'c-s6', name: 'CTA', startTime: 29, endTime: 33, function: 'cta', thumbnail: 'cta', locked: true },
    ],
  },
  {
    id: 'variant-A',
    label: 'Biến thể A',
    description: 'Sản phẩm xuất hiện trong giây đầu tiên. Copy lợi ích lớn: "Da sáng khỏe sau 7 ngày".',
    isControl: false,
    isWinner: false,
    scenes: [
      { id: 'a-s1', name: 'Móc câu (sản phẩm)', startTime: 0, endTime: 3, function: 'hook', thumbnail: 'hook', locked: true },
      { id: 'a-s2', name: 'Vấn đề', startTime: 3, endTime: 7, function: 'problem', thumbnail: 'problem', locked: true },
      { id: 'a-s3', name: 'Giới thiệu', startTime: 7, endTime: 13, function: 'reveal', thumbnail: 'reveal', locked: true },
      { id: 'a-s4', name: 'Demo', startTime: 13, endTime: 21, function: 'demo', thumbnail: 'demo', locked: true },
      { id: 'a-s5', name: 'Bằng chứng', startTime: 21, endTime: 29, function: 'proof', thumbnail: 'proof', locked: true },
      { id: 'a-s6', name: 'CTA', startTime: 29, endTime: 33, function: 'cta', thumbnail: 'cta', locked: true },
    ],
  },
  {
    id: 'variant-B',
    label: 'Biến thể B',
    description: 'Lợi ích ngay lập tức + cận cảnh sản phẩm. Bằng chứng đưa lên trước đoạn vấn đề. Creator reaction trong 3 giây đầu.',
    isControl: false,
    isWinner: true,
    scenes: [
      { id: 'b-s1', name: 'Móc câu (benefit + creator)', startTime: 0, endTime: 3, function: 'hook', thumbnail: 'hook', locked: true },
      { id: 'b-s2', name: 'Bằng chứng sớm', startTime: 3, endTime: 7, function: 'proof', thumbnail: 'proof', locked: true },
      { id: 'b-s3', name: 'Giới thiệu', startTime: 7, endTime: 13, function: 'reveal', thumbnail: 'reveal', locked: true },
      { id: 'b-s4', name: 'Demo', startTime: 13, endTime: 21, function: 'demo', thumbnail: 'demo', locked: true },
      { id: 'b-s5', name: 'Vấn đề', startTime: 21, endTime: 29, function: 'problem', thumbnail: 'problem', locked: true },
      { id: 'b-s6', name: 'CTA', startTime: 29, endTime: 33, function: 'cta', thumbnail: 'cta', locked: true },
    ],
  },
  {
    id: 'variant-C',
    label: 'Biến thể C',
    description: 'Mở đầu UGC-first. Creator testimonial. Giảm nhấn mạnh vào sản phẩm.',
    isControl: false,
    isWinner: false,
    scenes: [
      { id: 'c-s1', name: 'Móc câu (UGC testimonial)', startTime: 0, endTime: 3, function: 'hook', thumbnail: 'hook', locked: true },
      { id: 'c-s2', name: 'Vấn đề', startTime: 3, endTime: 7, function: 'problem', thumbnail: 'problem', locked: true },
      { id: 'c-s3', name: 'Giới thiệu', startTime: 7, endTime: 13, function: 'reveal', thumbnail: 'reveal', locked: true },
      { id: 'c-s4', name: 'Demo', startTime: 13, endTime: 21, function: 'demo', thumbnail: 'demo', locked: true },
      { id: 'c-s5', name: 'Bằng chứng', startTime: 21, endTime: 29, function: 'proof', thumbnail: 'proof', locked: true },
      { id: 'c-s6', name: 'CTA', startTime: 29, endTime: 33, function: 'cta', thumbnail: 'cta', locked: true },
    ],
  },
];
