import type { Hypothesis, Intervention, LockedVariable } from '@/types/hypothesis';

export const demoHypotheses: Hypothesis[] = [
  {
    id: 'hyp-1',
    rank: 1,
    title: 'Móc câu mở đầu yếu',
    confidence: 87,
    estimatedUplift: '+18% → +28%',
    evidence: [
      { label: 'Giảm giữ chân 0–3s', value: '-32%' },
      { label: 'CTR đoạn móc câu', value: '0,82%' },
      { label: 'Tỷ lệ tương tác', value: '1,10%' },
    ],
    reasoning:
      'Phần mở đầu chưa tạo được pattern interrupt rõ ràng. Sản phẩm và lợi ích chính xuất hiện quá muộn, khiến người xem rời đi trước khi nhận được giá trị cốt lõi.',
  },
  {
    id: 'hyp-2',
    rank: 2,
    title: 'Bằng chứng xuất hiện quá muộn',
    confidence: 76,
    estimatedUplift: '+12% → +20%',
    evidence: [
      { label: 'Bằng chứng ở giây', value: '21s' },
      { label: 'Giữ chân tại 21s', value: '29%' },
      { label: 'Tỷ lệ xem hết', value: '21%' },
    ],
    reasoning:
      'Bằng chứng social proof xuất hiện ở giây thứ 21, khi phần lớn người xem đã rời đi. Đưa bằng chứng lên sớm hơn có thể giữ chân người xem lâu hơn.',
  },
  {
    id: 'hyp-3',
    rank: 3,
    title: 'Nhịp dựng chậm',
    confidence: 61,
    estimatedUplift: '+8% → +15%',
    evidence: [
      { label: 'Số cảnh/30s', value: '6' },
      { label: 'Trung bình mỗi cảnh', value: '5.5s' },
      { label: 'Chuyển cảnh', value: 'Chậm' },
    ],
    reasoning:
      'Nhịp dựng trung bình 5.5 giây mỗi cảnh, chậm hơn chuẩn TikTok (2–3s). Người xem có thể cảm thấy thiếu kịch tính.',
  },
  {
    id: 'hyp-4',
    rank: 4,
    title: 'CTA chưa đủ rõ',
    confidence: 48,
    estimatedUplift: '+5% → +10%',
    evidence: [
      { label: 'Thời lượng CTA', value: '4s' },
      { label: 'Vị trí CTA', value: 'Cuối video' },
      { label: 'Lặp lại CTA', value: 'Không' },
    ],
    reasoning:
      'CTA chỉ xuất hiện ở 4 giây cuối cùng. Không có lặp lại CTA giữa video. Có thể bổ sung CTA giữa chừng để tăng chuyển đổi.',
  },
];

export const demoInterventions: Intervention[] = [
  {
    id: 'int-A',
    label: 'Tăng lực móc câu hình ảnh',
    description: 'Đưa sản phẩm và lợi ích chính vào giây đầu tiên, tạo pattern interrupt mạnh hơn.',
    thumbnail: 'hook',
    confidence: 87,
    estimatedUplift: '+18% → +28%',
  },
  {
    id: 'int-B',
    label: 'Đưa bằng chứng lên sớm hơn',
    description: 'Di chuyển bằng chứng social proof lên trước đoạn vấn đề để giữ chân người xem.',
    thumbnail: 'proof',
    confidence: 76,
    estimatedUplift: '+12% → +20%',
  },
  {
    id: 'int-C',
    label: 'Rút gọn chuyển cảnh',
    description: 'Tăng nhịp dựng, rút ngắn mỗi cảnh xuống 2–3 giây để tạo kịch tính.',
    thumbnail: 'demo',
    confidence: 61,
    estimatedUplift: '+8% → +15%',
  },
  {
    id: 'int-D',
    label: 'CTA rõ hơn',
    description: 'Thêm CTA giữa video và làm nổi bật mã giảm giá hơn.',
    thumbnail: 'cta',
    confidence: 48,
    estimatedUplift: '+5% → +10%',
  },
];

export const demoLockedVariables: LockedVariable[] = [
  { label: 'Sản phẩm', value: 'Vitamin C Brightening Serum' },
  { label: 'Ưu đãi', value: 'Giảm 30% — mã LUMINA30' },
  { label: 'Khán giả', value: 'Nữ 20–35 tuổi' },
  { label: 'URL đích', value: 'lumina.vn/mua' },
  { label: 'Thời lượng', value: '30–33 giây' },
];
