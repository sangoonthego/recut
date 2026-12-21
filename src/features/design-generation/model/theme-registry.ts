import type { CreativeTheme, CreativeThemeId } from './types';

/**
 * Static visual style reference registry for Design Generation Step 02.
 * Uses the verified static images placed in `public/theme/`.
 * Display fields are localized in natural Vietnamese while preserving internal
 * theme IDs, English subtitles, and technicalStyleSpec for future AI orchestration.
 */
export const CREATIVE_THEME_REGISTRY: readonly CreativeTheme[] = [
  {
    id: 'botanical-editorial',
    displayName: 'Cảm hứng thiên nhiên',
    englishName: 'Botanical Editorial',
    shortTagline: 'Ánh nắng tự nhiên và đường nét hữu cơ',
    thumbnailUrl: '/theme/botanical-editorial.jpg',
    imageDimensions: { width: 1024, height: 1280, orientation: 'portrait' },
    description:
      'Phong cách chụp ảnh tĩnh vật dưới ánh nắng dịu, kết hợp bóng lá tự nhiên, vải linen mộc mạc và điểm nhấn hoa cỏ tinh tế cho câu chuyện skincare gần gũi, nhẹ nhàng.',
    mood: 'Tự nhiên · Hữu cơ · Ánh sáng ban ngày',
    materialKeywords: ['Vải linen tự nhiên', 'Thủy tinh trong suốt', 'Hoa lá sấy nhẹ', 'Tường thạch cao ấm'],
    lightingKeywords: ['Nắng sớm xiên nhẹ', 'Bóng lá sắc nét', 'Ánh sáng khuếch tán mềm'],
    compositionKeywords: ['Khoảng thở tinh tế', 'Bố cục bất đối xứng', 'Nhịp điệu đứng tự nhiên'],
    illustrativePalette: [
      { name: 'Thạch cao nắng', hex: '#F4F0E6' },
      { name: 'Linen ấm', hex: '#E9DEC8' },
      { name: 'Hồng hoa dại', hex: '#B84A78' },
      { name: 'Xanh thảo mộc', hex: '#6E8149' },
      { name: 'Bóng nắng chiều', hex: '#8E8475' },
    ],
    technicalStyleSpec: {
      mood: 'Natural · Organic · Refined Daylight',
      materials: ['Natural linen', 'Clear apothecary glass', 'Pressed botanicals', 'Warm plaster'],
      lighting: ['Directional morning sun', 'Crisp botanical shadows', 'Soft diffused fill'],
      composition: ['Editorial negative space', 'Asymmetric still life', 'Organic vertical flow'],
    },
  },
  {
    id: 'sculptural-luxury',
    displayName: 'Sang trọng nghệ thuật',
    englishName: 'Sculptural Luxury',
    shortTagline: 'Lụa champagne mềm mại và tạo khối cao cấp',
    thumbnailUrl: '/theme/sculptural-luxury.jpg',
    imageDimensions: { width: 1920, height: 2527, orientation: 'portrait' },
    description:
      'Nhiếp ảnh cao cấp với nếp lụa satin uốn lượn, phông nền trung tính ấm áp và độ chuyển sáng tối điêu khắc giúp tôn vinh hình dáng sản phẩm chủ đạo.',
    mood: 'Thanh lịch · Cao cấp · Điêu khắc',
    materialKeywords: ['Lụa satin champagne', 'Đá khoáng nâu lì', 'Kim loại ánh champagne', 'Da lộn mềm'],
    lightingKeywords: ['Đèn studio định hướng', 'Điểm sáng trên nếp lụa', 'Độ đổ bóng mịn'],
    compositionKeywords: ['Khung hình trung tâm', 'Chuyển động vải mềm mại', 'Phông nền đơn sắc tinh gọn'],
    illustrativePalette: [
      { name: 'Lụa champagne', hex: '#F1DFC0' },
      { name: 'Vàng satin ấm', hex: '#C9A47B' },
      { name: 'Cát studio', hex: '#B69676' },
      { name: 'Nâu điêu khắc', hex: '#9E7F61' },
      { name: 'Đồng trầm', hex: '#6E543D' },
    ],
    technicalStyleSpec: {
      mood: 'Elegant · Premium · Sculptural',
      materials: ['Champagne silk satin', 'Matte mineral taupe', 'Brushed champagne metal', 'Soft suede'],
      lighting: ['Controlled studio key', 'Specularity on folds', 'Velvet shadow falloff'],
      composition: ['Centered monument framing', 'Sweeping fabric movement', 'Clean tonal backdrop'],
    },
  },
  {
    id: 'optical-art',
    displayName: 'Nghệ thuật quang học',
    englishName: 'Optical Art',
    shortTagline: 'Thấu kính khúc xạ và chiều sâu tương phản',
    thumbnailUrl: '/theme/optical-art.jpg',
    imageDimensions: { width: 2291, height: 1309, orientation: 'landscape' },
    description:
      'Các khối thấu kính thủy tinh kiến trúc cùng hiệu ứng khúc xạ sắc nét trên nền tối tương phản cao, nhấn mạnh độ tinh khiết của công thức và cảm giác hiện đại.',
    mood: 'Tinh gọn · Hình học · Khúc xạ ánh sáng',
    materialKeywords: ['Thấu kính lồi quang học', 'Viền chrome bóng', 'Acrylic đen sâu', 'Cạnh lăng kính'],
    lightingKeywords: ['Tán sắc quang phổ tinh tế', 'Ánh sáng viền tương phản cao', 'Sân khấu nền tối sâu'],
    compositionKeywords: ['Hình học đa lớp', 'Tâm điểm phóng đại', 'Đường chéo tạo điểm nhấn'],
    illustrativePalette: [
      { name: 'Đen sâu', hex: '#0A0B0E' },
      { name: 'Chrome quang học', hex: '#E6E8EC' },
      { name: 'Xám khúc xạ', hex: '#7C8A99' },
      { name: 'Xanh lăng kính', hex: '#3C6E9C' },
      { name: 'Hổ phách ánh sắc', hex: '#C48A62' },
    ],
    technicalStyleSpec: {
      mood: 'Clean · Geometric · Refractive',
      materials: ['Optical convex glass', 'Polished chrome rims', 'Obsidian acrylic', 'Prismatic edges'],
      lighting: ['Chromatic dispersion highlights', 'High-contrast rim lighting', 'Deep dark-field stage'],
      composition: ['Layered lens geometry', 'Focal magnification center', 'Crisp diagonal tension'],
    },
  },
  {
    id: 'abstract-liquid',
    displayName: 'Chất lỏng trừu tượng',
    englishName: 'Abstract Liquid',
    shortTagline: 'Sóng tinh chất bóng mượt và giọt sáng lơ lửng',
    thumbnailUrl: '/theme/abstract-liquid.jpg',
    imageDimensions: { width: 2121, height: 1414, orientation: 'landscape' },
    description:
      'Dải chất lỏng ánh vàng uyển chuyển kết hợp những giọt tinh chất lơ lửng dưới ánh đèn ngược rực rỡ, làm nổi bật độ ẩm mượt và khả năng thẩm thấu của serum.',
    mood: 'Mềm mại · Chuyển động · Bóng mượt',
    materialKeywords: ['Gel hổ phách trong mờ', 'Giọt serum lơ lửng', 'Dải chất lỏng bóng', 'Thủy tinh màu ngà'],
    lightingKeywords: ['Đèn ngược ánh vàng rực rỡ', 'Điểm sáng trên giọt chất lỏng', 'Hào quang xuyên thấu'],
    compositionKeywords: ['Dòng chảy ngang mềm mại', 'Chiều sâu cận cảnh', 'Năng lượng chất lỏng nhẹ tênh'],
    illustrativePalette: [
      { name: 'Ngà rạng rỡ', hex: '#FFF7DF' },
      { name: 'Ánh sáng lỏng', hex: '#FBE6A4' },
      { name: 'Mật ong vàng', hex: '#F4C96B' },
      { name: 'Serum hổ phách', hex: '#C98212' },
      { name: 'Nâu bóng sâu', hex: '#734206' },
    ],
    technicalStyleSpec: {
      mood: 'Fluid · Dynamic · Glossy',
      materials: ['Translucent amber gel', 'Suspended serum spheres', 'Glossy liquid ribbons', 'Warm ivory glass'],
      lighting: ['Luminous golden backlight', 'High-gloss specular beads', 'Translucent liquid glow'],
      composition: ['Sweeping horizontal current', 'Suspended macro depth', 'Weightless fluid energy'],
    },
  },
  {
    id: 'clinical-science',
    displayName: 'Khoa học hiện đại',
    englishName: 'Clinical Science',
    shortTagline: 'Thủy tinh phòng thí nghiệm và sự chuẩn xác',
    thumbnailUrl: '/theme/clinical-science.jpg',
    imageDimensions: { width: 2048, height: 2048, orientation: 'square' },
    description:
      'Dụng cụ thủy tinh phòng lab tinh giản, đường nét cân đối và bề mặt xanh cobalt phản chiếu gọn gàng, truyền tải sự minh bạch và độ tin cậy của công thức.',
    mood: 'Chuẩn xác · Tinh giản · Khoa học',
    materialKeywords: ['Thủy tinh borosilicate', 'Bề mặt acrylic phản chiếu', 'Vạch chia chuẩn xác', 'Nước tinh khiết'],
    lightingKeywords: ['Ánh sáng phòng lab trong trẻo', 'Phản chiếu mặt bàn gương', 'Điểm sáng viền thủy tinh'],
    compositionKeywords: ['Sắp đặt cân xứng', 'Đường chân trời chuẩn mực', 'Tập trung gọn gàng'],
    illustrativePalette: [
      { name: 'Trắng tinh khiết', hex: '#E2F1FF' },
      { name: 'Thủy tinh khúc xạ', hex: '#A8D4FA' },
      { name: 'Xanh phòng lab', hex: '#3D8CE5' },
      { name: 'Cobalt khoa học', hex: '#0E5EC9' },
      { name: 'Xanh phản chiếu sâu', hex: '#073A87' },
    ],
    technicalStyleSpec: {
      mood: 'Precise · Refined · Scientific',
      materials: ['Borosilicate lab glass', 'Reflective acrylic surface', 'Graduated markings', 'Pure water clarity'],
      lighting: ['Crisp clinical studio wash', 'Mirror-table reflection', 'Clean glass edge highlights'],
      composition: ['Balanced symmetrical array', 'Measured horizon line', 'Uncluttered clinical focus'],
    },
  },
  {
    id: 'modern-bold',
    displayName: 'Hiện đại phá cách',
    englishName: 'Modern Bold',
    shortTagline: 'Kiến trúc khối màu và độ tương phản mạnh',
    thumbnailUrl: '/theme/modern-bold.jpg',
    imageDimensions: { width: 2048, height: 2048, orientation: 'square' },
    description:
      'Khối vòm kiến trúc và bậc hình học rực rỡ được chiếu sáng bằng cặp màu tương phản nổi bật, tạo sức hút thị giác mạnh mẽ cho các chiến dịch mạng xã hội.',
    mood: 'Rực rỡ · Cá tính · Đồ họa',
    materialKeywords: ['Thạch cao sơn lì', 'Khối vòm hình học', 'Phông nền rực màu', 'Mảng bóng sắc nét'],
    lightingKeywords: ['Đèn màu san hô và hồng tím', 'Đường bóng đồ họa rõ nét', 'Ánh viền bão hòa cao'],
    compositionKeywords: ['Khung vòm kiến trúc', 'Khối bậc cá tính', 'Phối mảng màu tương phản mạnh'],
    illustrativePalette: [
      { name: 'Đỏ san hô', hex: '#FF4C39' },
      { name: 'Cam nổi bật', hex: '#FF7A3D' },
      { name: 'Hồng rực rỡ', hex: '#FF4E9B' },
      { name: 'Xanh ánh đèn', hex: '#8A9CE6' },
      { name: 'Tím đồ họa', hex: '#5C348F' },
    ],
    technicalStyleSpec: {
      mood: 'Vibrant · Expressive · Graphic',
      materials: ['Matte painted plaster', 'Stepped geometric arches', 'Saturated backdrop sweep', 'Hard shadow planes'],
      lighting: ['Split coral & magenta gels', 'Sharp graphic shadow lines', 'High-saturation edge glow'],
      composition: ['Architectural framing arches', 'Bold stepped silhouette', 'High-contrast color blocking'],
    },
  },
] as const;

export const DEFAULT_CREATIVE_THEME_ID: CreativeThemeId = 'botanical-editorial';

export function getCreativeThemeById(themeId: CreativeThemeId): CreativeTheme {
  return (
    CREATIVE_THEME_REGISTRY.find((theme) => theme.id === themeId) ??
    CREATIVE_THEME_REGISTRY[0]
  );
}
