export interface SceneAnalysisCopy {
  sceneId: string;
  visualSummary: string;
  commercialMeaning: string;
  aiInsight: string;
  visualTags: string[];
}

export const demoSceneAnalysis: SceneAnalysisCopy[] = [
  {
    sceneId: 'scene-01',
    visualSummary: 'Thông điệp lợi ích “Da sáng khỏe sau 7 ngày” xuất hiện cỡ lớn trên nền tối.',
    commercialMeaning: 'Mở creative bằng một lời hứa kết quả rõ ràng để chặn thao tác lướt.',
    aiInsight: 'Hook đi thẳng vào lợi ích và mốc thời gian; đây là diễn giải cấu trúc, chưa phải bằng chứng hiệu suất.',
    visualTags: ['Chữ lớn', 'Lời hứa', 'Hook 3 giây'],
  },
  {
    sceneId: 'scene-02',
    visualSummary: 'Vấn đề da xỉn màu, nám và tàn nhang được nêu trực tiếp qua lời thoại.',
    commercialMeaning: 'Đặt điểm đau của người xem trước khi giới thiệu giải pháp skincare.',
    aiInsight: 'Problem statement ngắn và liền mạch với hook, giúp xác lập nhu cầu trước product reveal.',
    visualTags: ['Điểm đau', 'ASR', 'Vấn đề'],
  },
  {
    sceneId: 'scene-03',
    visualSummary: 'Lumina Vitamin C Brightening Serum được giới thiệu cùng lợi ích làm sáng cốt lõi.',
    commercialMeaning: 'Kết nối vấn đề đã nêu với sản phẩm và giải pháp thương mại cụ thể.',
    aiInsight: 'Product reveal bắt đầu tại 00:07, sau khi hook và problem đã thiết lập ngữ cảnh.',
    visualTags: ['Sản phẩm', 'Product reveal', 'Vitamin C'],
  },
  {
    sceneId: 'scene-04',
    visualSummary: 'Chuỗi thao tác dùng hai giọt serum vào buổi sáng và thoa đều lên da.',
    commercialMeaning: 'Giảm rào cản sử dụng bằng cách minh họa routine đơn giản trong tám giây.',
    aiInsight: 'Đây là mô tả cấu trúc Demo 13–21s; kết luận hiệu suất chỉ được xác lập ở Stage Căn chỉnh.',
    visualTags: ['Demo', 'Tay người dùng', 'Chuyển động'],
  },
  {
    sceneId: 'scene-05',
    visualSummary: 'Khối before/after trình bày kết quả sau bảy ngày sử dụng.',
    commercialMeaning: 'Cung cấp proof sau phần hướng dẫn sử dụng để củng cố lời hứa ban đầu.',
    aiInsight: 'Bằng chứng được đặt sau Demo theo đúng cấu trúc creative hiện tại.',
    visualTags: ['Bằng chứng', 'Before/After', 'OCR'],
  },
  {
    sceneId: 'scene-06',
    visualSummary: 'CTA “Mua ngay”, ưu đãi 30% và mã LUMINA30 kết thúc creative.',
    commercialMeaning: 'Chuyển từ thuyết phục sang hành động mua hàng bằng offer và mã giảm giá.',
    aiInsight: 'CTA chiếm bốn giây cuối và đồng nhất với mục tiêu Chuyển đổi / Mua hàng.',
    visualTags: ['CTA', 'Ưu đãi 30%', 'LUMINA30'],
  },
];

export const decompositionSignals = [
  {
    id: 'asr',
    label: 'ASR',
    value: 'Phát hiện tại Vấn đề và Demo',
    detail: 'Lời thoại chính được đồng bộ với 2 phân cảnh.',
  },
  {
    id: 'ocr',
    label: 'OCR',
    value: '4 / 6 phân cảnh',
    detail: 'Hook, product reveal, proof và CTA có chữ trên màn hình.',
  },
  {
    id: 'product',
    label: 'Nhận diện sản phẩm',
    value: 'Từ 00:07',
    detail: 'Product reveal bắt đầu ở phân đoạn Giới thiệu.',
  },
  {
    id: 'creator',
    label: 'Hiện diện creator',
    value: 'Tay người dùng',
    detail: 'Xuất hiện trong Demo; không xác định khuôn mặt.',
  },
  {
    id: 'motion',
    label: 'Chuyển động',
    value: 'Ứng dụng sản phẩm',
    detail: 'Chuỗi thoa serum nằm trong vùng 13–21s.',
  },
  {
    id: 'cta',
    label: 'CTA',
    value: '00:29–00:33',
    detail: 'Mua ngay · giảm 30% · mã LUMINA30.',
  },
  {
    id: 'commerce',
    label: 'Ý định thương mại',
    value: 'Chuyển đổi / Mua hàng',
    detail: 'Được suy ra từ objective và CTA của creative.',
  },
] as const;
