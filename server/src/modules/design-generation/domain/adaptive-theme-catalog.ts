/**
 * Authoritative server-side internal creative theme metadata for S2-P02 Adaptive Campaign Planning
 * and Per-Image Prompt Compilation.
 *
 * Mirrors the six verified creative themes while keeping technical photography metadata
 * (scene materials, lighting, composition, and theme-specific safety rules) available to
 * the backend planner and compiler even when hidden from the user-facing Step 2 UI.
 *
 * Pure domain module: no framework, persistence, contract-generated, or provider imports.
 */

import type { DesignThemeId } from './model';

export interface AdaptiveThemePaletteSwatch {
  readonly name: string;
  readonly hex: string;
}

export interface AdaptiveThemeMetadata {
  readonly themeId: DesignThemeId;
  readonly themeRevision: number;
  readonly englishName: string;
  readonly displayName: string;
  readonly aestheticDirection: string;
  readonly mood: string;
  readonly palette: readonly AdaptiveThemePaletteSwatch[];
  readonly sceneMaterials: readonly string[];
  readonly lightingCharacteristics: readonly string[];
  readonly compositionGuidance: readonly string[];
  readonly safetyRules: readonly string[];
  readonly viSceneMaterials?: readonly string[];
  readonly viLightingCharacteristics?: readonly string[];
  readonly viCompositionGuidance?: readonly string[];
  readonly viSafetyRules?: readonly string[];
}

export const ADAPTIVE_THEME_CATALOG: Readonly<Record<DesignThemeId, AdaptiveThemeMetadata>> = {
  'botanical-editorial': {
    themeId: 'botanical-editorial',
    themeRevision: 2,
    englishName: 'Botanical Editorial',
    displayName: 'Cảm hứng thiên nhiên',
    aestheticDirection:
      'Refined organic skincare editorial photography with warm natural daylight, dappled foliage shadows, tactile linen, and restrained botanical motifs.',
    mood: 'Natural, organic, refined daylight',
    palette: [
      { name: 'Sunlit Plaster', hex: '#F4F0E6' },
      { name: 'Warm Linen', hex: '#E9DEC8' },
      { name: 'Wild Blossom', hex: '#B84A78' },
      { name: 'Muted Botanical Olive', hex: '#6E8149' },
      { name: 'Afternoon Shadow', hex: '#8E8475' },
    ],
    sceneMaterials: ['natural linen', 'warm sunlit plaster', 'sculptural natural wood', 'subtle dried botanical stems'],
    lightingCharacteristics: ['soft directional morning daylight', 'crisp natural leaf shadows', 'gentle warm fill'],
    compositionGuidance: ['editorial negative space', 'asymmetric still life balance', 'organic vertical rhythm'],
    safetyRules: [
      'Botanical elements are decorative mood motifs only; never imply they are ingredients inside the product unless verified in approved facts.',
    ],
    viSceneMaterials: ['vải lanh tự nhiên', 'tường vữa ánh nắng ấm', 'gỗ tự nhiên điêu khắc', 'cành thực vật khô tinh tế'],
    viLightingCharacteristics: ['ánh nắng ban mai định hướng dịu nhẹ', 'bóng lá tự nhiên sắc nét', 'ánh sáng phụ ấm mềm'],
    viCompositionGuidance: ['khoảng thở biên tập tinh tế', 'bố cục tĩnh vật bất đối xứng cân bằng', 'nhịp điệu dọc tự nhiên'],
    viSafetyRules: [
      'Các chi tiết thực vật chỉ mang tính trang trí bối cảnh; tuyệt đối không ngụ ý là thành phần bên trong sản phẩm trừ khi đã được xác nhận.',
    ],
  },
  'sculptural-luxury': {
    themeId: 'sculptural-luxury',
    themeRevision: 2,
    englishName: 'Sculptural Luxury',
    displayName: 'Sang trọng nghệ thuật',
    aestheticDirection:
      'High-fashion sculptural luxury campaign photography with flowing champagne silk, matte mineral stone, and sculpted studio shadow transitions.',
    mood: 'Elegant, premium, sculptural',
    palette: [
      { name: 'Champagne Silk', hex: '#F1DFC0' },
      { name: 'Warm Satin Gold', hex: '#C9A47B' },
      { name: 'Studio Sand', hex: '#B69676' },
      { name: 'Sculptural Taupe', hex: '#9E7F61' },
      { name: 'Deep Bronze', hex: '#6E543D' },
    ],
    sceneMaterials: ['champagne silk satin folds', 'matte mineral travertine stone', 'brushed champagne metal', 'soft suede'],
    lightingCharacteristics: ['controlled directional studio key light', 'luminous specularity on silk folds', 'velvet shadow falloff'],
    compositionGuidance: ['monumental hero framing', 'sweeping fabric movement', 'clean tonal luxury backdrop'],
    safetyRules: [
      'Luxury stone and metallic accents are environmental styling only; never alter the actual product bottle material or cap finish.',
    ],
    viSceneMaterials: ['nếp lụa satin champagne mềm mại', 'đá khoáng travertine lì', 'kim loại phay xước tông champagne', 'da lộn mềm'],
    viLightingCharacteristics: ['đèn studio chính định hướng có kiểm soát', 'ánh phản chiếu mượt trên nếp lụa', 'độ chuyển bóng đổ mịn như nhung'],
    viCompositionGuidance: ['khung hình chủ thể bề thế', 'chuyển động dải lụa mềm uyển chuyển', 'phông nền cao cấp đồng điệu sắc độ'],
    viSafetyRules: [
      'Đá cao cấp và chi tiết ánh kim chỉ dùng cho bối cảnh; tuyệt đối không làm thay đổi chất liệu chai hoặc bề mặt nắp thật của sản phẩm.',
    ],
  },
  'optical-art': {
    themeId: 'optical-art',
    themeRevision: 2,
    englishName: 'Optical Art',
    displayName: 'Nghệ thuật quang học',
    aestheticDirection:
      'Architectural dark-field optical studio photography with convex lenses, prismatic refraction, and crisp high-contrast rim illumination.',
    mood: 'Clean, geometric, refractive',
    palette: [
      { name: 'Deep Obsidian', hex: '#0A0B0E' },
      { name: 'Optical Chrome', hex: '#E6E8EC' },
      { name: 'Refractive Slate', hex: '#7C8A99' },
      { name: 'Prism Blue', hex: '#3C6E9C' },
      { name: 'Warm Amber Accent', hex: '#C48A62' },
    ],
    sceneMaterials: ['optical convex glass', 'polished chrome rims', 'obsidian acrylic stage', 'prismatic glass edges'],
    lightingCharacteristics: ['high-contrast rim lighting', 'subtle chromatic dispersion highlights', 'deep dark-field studio control'],
    compositionGuidance: ['layered geometric depth', 'crisp diagonal tension', 'clear focal highlight on product label'],
    safetyRules: [
      'Optical refraction must frame the surroundings without distorting, blurring, or duplicating the referenced product silhouette or label text.',
    ],
    viSceneMaterials: ['thấu kính thủy tinh lồi quang học', 'viền crôm bóng', 'bục acrylic đen obsidian', 'cạnh thủy tinh lăng kính'],
    viLightingCharacteristics: ['ánh sáng viền tương phản cao', 'điểm nhấn tán sắc ánh sáng tinh tế', 'kiểm soát ánh sáng nền tối chuyên sâu'],
    viCompositionGuidance: ['chiều sâu hình học nhiều lớp', 'đường chéo tạo lực hút sắc nét', 'điểm hội tụ làm rõ nhãn sản phẩm'],
    viSafetyRules: [
      'Hiệu ứng khúc xạ quang học chỉ bao quanh bối cảnh; tuyệt đối không làm méo, mờ hoặc nhân đôi hình dáng chai hay chữ trên nhãn sản phẩm.',
    ],
  },
  'abstract-liquid': {
    themeId: 'abstract-liquid',
    themeRevision: 2,
    englishName: 'Abstract Liquid',
    displayName: 'Chất lỏng trừu tượng',
    aestheticDirection:
      'Luminous fluid beauty photography with translucent glossy liquid ribbons, suspended droplets, and radiant backlit clarity.',
    mood: 'Fluid, dynamic, glossy',
    palette: [
      { name: 'Radiant Ivory', hex: '#FFF7DF' },
      { name: 'Liquid Light', hex: '#FBE6A4' },
      { name: 'Golden Honey', hex: '#F4C96B' },
      { name: 'Amber Glow', hex: '#C98212' },
      { name: 'Deep Shadow Amber', hex: '#734206' },
    ],
    sceneMaterials: ['glossy decorative water ribbons', 'translucent glass ripple surface', 'suspended clear droplets', 'warm ivory glass'],
    lightingCharacteristics: ['luminous golden backlight', 'high-gloss specular highlights', 'translucent fluid glow'],
    compositionGuidance: ['sweeping horizontal fluid motion', 'layered macro depth', 'weightless energetic framing'],
    safetyRules: [
      'Environmental liquid ribbons and droplets are decorative studio water or lighting effects only; never depict unverified product formulation color or texture unless explicitly verified.',
    ],
    viSceneMaterials: ['dải nước trang trí bóng mượt', 'bề mặt gợn sóng thủy tinh trong mờ', 'giọt nước trong suốt lơ lửng', 'thủy tinh màu ngà ấm'],
    viLightingCharacteristics: ['ánh sáng ngược tông vàng rực rỡ', 'điểm sáng phản chiếu độ bóng cao', 'ánh phát sáng chất lỏng trong mờ'],
    viCompositionGuidance: ['chuyển động chất lỏng ngang mềm mại', 'chiều sâu cận cảnh nhiều lớp', 'khung hình nhẹ nhàng giàu năng lượng'],
    viSafetyRules: [
      'Các dải chất lỏng và giọt nước xung quanh chỉ là hiệu ứng nước và ánh sáng trang trí trong studio; không mô tả màu sắc hay kết cấu tinh chất chưa được xác nhận.',
    ],
  },
  'clinical-science': {
    themeId: 'clinical-science',
    themeRevision: 2,
    englishName: 'Clinical Science',
    displayName: 'Khoa học hiện đại',
    aestheticDirection:
      'Precision dermatological editorial photography with borosilicate lab glassware, clean mirror-acrylic reflections, and crisp studio clarity.',
    mood: 'Precise, refined, scientific',
    palette: [
      { name: 'Pure Lab White', hex: '#E2F1FF' },
      { name: 'Refractive Glass', hex: '#A8D4FA' },
      { name: 'Clinical Blue', hex: '#3D8CE5' },
      { name: 'Science Cobalt', hex: '#0E5EC9' },
      { name: 'Deep Reflection Blue', hex: '#073A87' },
    ],
    sceneMaterials: ['borosilicate laboratory glass', 'clean reflective acrylic surface', 'minimal clear water prism', 'matte white lab plinth'],
    lightingCharacteristics: ['crisp even clinical daylight', 'clean specular glass edge highlights', 'controlled mirror-table reflection'],
    compositionGuidance: ['balanced symmetrical geometry', 'measured horizon line', 'uncluttered clinical focus on product'],
    safetyRules: [
      'Laboratory glassware is aesthetic styling only; never depict fabricated clinical trial numbers, medical symbols, or unverified efficacy claims.',
    ],
    viSceneMaterials: ['thủy tinh phòng thí nghiệm borosilicate', 'bề mặt acrylic phản chiếu sạch', 'lăng kính nước trong tối giản', 'bục trắng lì phong cách phòng lab'],
    viLightingCharacteristics: ['ánh sáng ban ngày đồng đều sắc nét', 'viền sáng phản chiếu rõ trên cạnh thủy tinh', 'phản chiếu mặt gương được kiểm soát'],
    viCompositionGuidance: ['hình học đối xứng cân bằng', 'đường chân trời gọn gàng chuẩn xác', 'tập trung tối đa vào sản phẩm không rối nền'],
    viSafetyRules: [
      'Dụng cụ thủy tinh phòng lab chỉ mang tính thẩm mỹ; tuyệt đối không hiển thị số liệu thử nghiệm lâm sàng bịa đặt, biểu tượng y tế hay công dụng chưa xác nhận.',
    ],
  },
  'modern-bold': {
    themeId: 'modern-bold',
    themeRevision: 2,
    englishName: 'Modern Bold',
    displayName: 'Hiện đại phá cách',
    aestheticDirection:
      'Expressive graphic color-block campaign photography with architectural stepped arches, matte painted plaster, and bold directional shadow planes.',
    mood: 'Vibrant, expressive, graphic',
    palette: [
      { name: 'Coral Red', hex: '#FF4C39' },
      { name: 'Vibrant Orange', hex: '#FF7A3D' },
      { name: 'Graphic Magenta', hex: '#FF4E9B' },
      { name: 'Cool Light Blue', hex: '#8A9CE6' },
      { name: 'Graphic Plum', hex: '#5C348F' },
    ],
    sceneMaterials: ['matte painted architectural plaster', 'stepped geometric arches', 'clean color-blocked studio backdrop'],
    lightingCharacteristics: ['bold directional studio softbox', 'sharp graphic shadow lines', 'vibrant rim accent'],
    compositionGuidance: ['architectural framing arches', 'dynamic stepped geometry', 'high-contrast color blocking keeping product legible'],
    safetyRules: [
      'Color-blocked backdrops and lighting gels must preserve true product label colors and never tint or obscure the product packaging identity.',
    ],
    viSceneMaterials: ['vữa kiến trúc sơn lì', 'vòm hình học giật cấp', 'phông nền studio chia mảng màu gọn gàng'],
    viLightingCharacteristics: ['đèn softbox studio định hướng nổi khối', 'đường bóng đổ đồ họa sắc nét', 'viền sáng nổi bật rực rỡ'],
    viCompositionGuidance: ['khung vòm kiến trúc tôn chủ thể', 'hình học giật cấp năng động', 'mảng màu tương phản cao nhưng vẫn giữ chữ nhãn rõ ràng'],
    viSafetyRules: [
      'Phông nền mảng màu và ánh sáng màu phải giữ nguyên màu sắc thật của nhãn sản phẩm, tuyệt đối không làm ám màu hoặc che mờ nhận diện bao bì.',
    ],
  },
};

export function getAdaptiveThemeMetadata(themeId: DesignThemeId): AdaptiveThemeMetadata {
  return ADAPTIVE_THEME_CATALOG[themeId];
}
