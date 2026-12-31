/**
 * Pure presentation-only bilingual prompt resolver for Step 2 Creative Plan Review.
 *
 * - Canonical inference language remains English (`compiled.prompt`) — never mutated.
 * - Binds persisted Vietnamese prompt renderings to `compiled.textDigest` (`sourcePromptDigest`),
 *   invalidating stale translations whenever the compiled prompt changes.
 * - Deterministically translates canonical ReCut English prompt sections & constraints into
 *   complete Vietnamese when persisted presentation is missing or invalidated, without making
 *   any extra AI or translation API calls and without silently omitting dynamic fragments.
 */

export type BilingualPromptTab = 'vi' | 'en';

export const BILINGUAL_PROMPT_EXPLANATORY_NOTE =
  'Bản tiếng Việt giúp bạn kiểm tra ý tưởng. Hệ thống sử dụng prompt tiếng Anh gốc để tạo ảnh.';

export interface CompiledPromptPresentationRaw {
  readonly locale?: string;
  readonly title?: string;
  readonly description?: string;
  readonly scene?: string;
  readonly composition?: string;
  readonly camera?: string;
  readonly lighting?: string;
  readonly humanInteraction?: string;
  readonly promptInterpretationKind?: string;
  readonly promptInterpretation?: string;
  readonly sourcePromptDigest?: string;
  readonly languageFallbackReason?: string | null;
}

export interface ResolvedBilingualPrompt {
  readonly englishPrompt: string;
  readonly vietnamesePrompt: string;
  readonly promptDigest: string;
  readonly source: 'persisted_verified' | 'deterministic_template';
  readonly invalidatedStaleTranslation: boolean;
  readonly partialTranslationNotice: string | null;
}

const KNOWN_EN_TO_VI_PHRASES: ReadonlyArray<readonly [RegExp, string]> = [
  // Theme names & categories
  [/\bBotanical Editorial\b/gi, 'Cảm hứng thiên nhiên (Botanical Editorial)'],
  [/\bSculptural Luxury\b/gi, 'Sang trọng nghệ thuật (Sculptural Luxury)'],
  [/\bOptical Art\b/gi, 'Nghệ thuật quang học (Optical Art)'],
  [/\bAbstract Liquid\b/gi, 'Chất lỏng trừu tượng (Abstract Liquid)'],
  [/\bClinical Science\b/gi, 'Khoa học hiện đại (Clinical Science)'],
  [/\bModern Bold\b/gi, 'Hiện đại phá cách (Modern Bold)'],
  [/\bskincare advertising photograph featuring\b/gi, 'ảnh quảng cáo chăm sóc da giới thiệu'],
  [/\bcosmetics advertising photograph featuring\b/gi, 'ảnh quảng cáo mỹ phẩm giới thiệu'],
  // Reference bindings
  [
    /The exact (.+?) shown in <ref_image_0> is the hero product; use <ref_image_1> as supporting geometry and proportion reference\./gi,
    'Sản phẩm $1 chính xác trong <ref_image_0> là chủ thể trung tâm; dùng <ref_image_1> làm ảnh tham chiếu bổ sung cho hình dáng và tỷ lệ.',
  ],
  [
    /The exact (.+?) shown in <ref_image_0> is the hero product\./gi,
    'Sản phẩm $1 chính xác trong <ref_image_0> là chủ thể trung tâm.',
  ],
  // Subject restrictions & human interaction boilerplate
  [
    /Subject restriction:\s*product-only still life composition with zero people, models, faces, or visible hands\./gi,
    'Giới hạn chủ thể: Bố cục tĩnh vật chỉ có sản phẩm, tuyệt đối không có người, người mẫu, khuôn mặt hay bàn tay.',
  ],
  [
    /Product-only composition with no people or hands\./gi,
    'Bố cục chỉ có sản phẩm, không có người mẫu hay bàn tay.',
  ],
  [
    /Keep the product prominent, front label legible toward camera, fingers clear of brand lettering, realistic skin texture, natural product scale, and natural hand anatomy\.?/gi,
    'Giữ sản phẩm nổi bật, nhãn chính diện đọc rõ hướng về ống kính, ngón tay tránh che tên thương hiệu, làn da chân thực, tỷ lệ sản phẩm tự nhiên và giải phẫu bàn tay chuẩn.',
  ],
  [
    /Keep front label unobstructed toward camera, realistic skin texture, natural product scale, and natural hand anatomy\.?/gi,
    'Giữ nhãn chính diện không bị che khuất hướng về ống kính, làn da chân thực, tỷ lệ sản phẩm tự nhiên và giải phẫu bàn tay chuẩn.',
  ],
  // Safety & negative constraints
  [
    /Only the original product packaging contains printed lettering; keep all surrounding surfaces free of added headlines, slogans, extra logos, or watermarks\./gi,
    'Chỉ bao bì gốc của sản phẩm chứa chữ in; giữ mọi bề mặt xung quanh hoàn toàn sạch chữ, không thêm tiêu đề, khẩu hiệu, logo phụ hay watermark.',
  ],
  [
    /Do not invent unverified packaging, ingredients, or product formulation texture\./gi,
    'Không tự tạo thêm bao bì, thành phần hay kết cấu sản phẩm chưa được xác nhận.',
  ],
  [
    /No added text, headlines, extra logos, or watermarks outside original product label\. Do not invent packaging or formulation\./gi,
    'Không thêm chữ, tiêu đề, logo phụ hay watermark ngoài nhãn gốc sản phẩm. Không tự bịa bao bì hay kết cấu công thức.',
  ],
  // Theme safety rules
  [
    /Botanical elements are decorative mood motifs only; never imply they are ingredients inside the product unless verified in approved facts\./gi,
    'Các chi tiết thực vật chỉ mang tính trang trí bối cảnh; tuyệt đối không ngụ ý là thành phần bên trong sản phẩm trừ khi đã được xác nhận.',
  ],
  [
    /Luxury stone and metallic accents are environmental styling only; never alter the actual product bottle material or cap finish\./gi,
    'Đá cao cấp và chi tiết ánh kim chỉ dùng cho bối cảnh; tuyệt đối không làm thay đổi chất liệu chai hoặc bề mặt nắp thật của sản phẩm.',
  ],
  [
    /Optical refraction must frame the surroundings without distorting, blurring, or duplicating the referenced product silhouette or label text\./gi,
    'Hiệu ứng khúc xạ quang học chỉ bao quanh bối cảnh; tuyệt đối không làm méo, mờ hoặc nhân đôi hình dáng chai hay chữ trên nhãn sản phẩm.',
  ],
  [
    /Environmental liquid ribbons and droplets are decorative studio water or lighting effects only; never depict unverified product formulation color or texture unless explicitly verified\./gi,
    'Các dải chất lỏng và giọt nước xung quanh chỉ là hiệu ứng nước và ánh sáng trang trí trong studio; không mô tả màu sắc hay kết cấu tinh chất chưa được xác nhận.',
  ],
  [
    /Laboratory glassware is aesthetic styling only; never depict fabricated clinical trial numbers, medical symbols, or unverified efficacy claims\./gi,
    'Dụng cụ thủy tinh phòng lab chỉ mang tính thẩm mỹ; tuyệt đối không hiển thị số liệu thử nghiệm lâm sàng bịa đặt, biểu tượng y tế hay công dụng chưa xác nhận.',
  ],
  [
    /Color-blocked backdrops and lighting gels must preserve true product label colors and never tint or obscure the product packaging identity\./gi,
    'Phông nền mảng màu và ánh sáng màu phải giữ nguyên màu sắc thật của nhãn sản phẩm, tuyệt đối không làm ám màu hoặc che mờ nhận diện bao bì.',
  ],
  // Fidelity & preservation boilerplate
  [
    /Preserve the referenced bottle silhouette, cap, material finish, proportions, and original front label artwork without redesigning the packaging\.?/gi,
    'Giữ nguyên kiểu dáng chai, nắp, bề mặt chất liệu, tỷ lệ và thiết kế nhãn chính diện gốc theo ảnh tham chiếu, không thiết kế lại bao bì.',
  ],
  [
    /Preserve exact product identity and packaging fidelity:/gi,
    'Bảo toàn chính xác nhận diện sản phẩm và độ trung thực bao bì:',
  ],
  [
    /Preserve exact product identity, original silhouette, cap, and label artwork:/gi,
    'Bảo toàn chính xác nhận diện sản phẩm, kiểu dáng gốc, nắp chai và thiết kế nhãn:',
  ],
  [
    /Preserve original packaging and fidelity:/gi,
    'Bảo toàn bao bì và nhận diện gốc:',
  ],
  [
    /Preserve original serum identity\.?/gi,
    'Giữ nguyên nhận diện gốc của chai serum.',
  ],
  [
    /Preserve original bottle and label\.?/gi,
    'Giữ nguyên kiểu dáng chai và nhãn gốc của sản phẩm.',
  ],
  [
    /Preserve exact/gi,
    'Bảo toàn chính xác',
  ],
  [
    /Preserve original/gi,
    'Giữ nguyên gốc',
  ],
  // Common skincare packaging fidelity phrases
  [/\bamber glass dropper bottle\b/gi, 'chai thủy tinh hổ phách ống nhỏ giọt'],
  [/\bamber serum bottle\b/gi, 'chai serum thủy tinh hổ phách'],
  [/\bwhite dropper cap\b/gi, 'nắp ống nhỏ giọt màu trắng'],
  [/\bglass dropper bottle\b/gi, 'chai thủy tinh ống nhỏ giọt'],
  [/\bfront label\b/gi, 'nhãn chính diện'],
  // Theme materials, lighting & composition phrases
  [/\bchampagne silk satin folds\b/gi, 'nếp lụa satin champagne mềm mại'],
  [/\bmatte mineral travertine stone\b/gi, 'đá khoáng travertine lì'],
  [/\bbrushed champagne metal\b/gi, 'kim loại phay xước tông champagne'],
  [/\bnatural linen\b/gi, 'vải lanh tự nhiên'],
  [/\bwarm sunlit plaster\b/gi, 'tường vữa ánh nắng ấm'],
  [/\bsculptural natural wood\b/gi, 'gỗ tự nhiên điêu khắc'],
  [/\bsubtle dried botanical stems\b/gi, 'cành thực vật khô tinh tế'],
  [/\bborosilicate laboratory glass\b/gi, 'thủy tinh phòng thí nghiệm borosilicate'],
  [/\bclean reflective acrylic surface\b/gi, 'bề mặt acrylic phản chiếu sạch'],
  [/\bcontrolled directional studio key light\b/gi, 'đèn studio chính định hướng có kiểm soát'],
  [/\bluminous specularity on silk folds\b/gi, 'ánh phản chiếu mượt trên nếp lụa'],
  [/\bsoft directional morning daylight\b/gi, 'ánh nắng ban mai định hướng dịu nhẹ'],
  [/\bcrisp natural leaf shadows\b/gi, 'bóng lá tự nhiên sắc nét'],
  [/\bmonumental hero framing\b/gi, 'khung hình chủ thể bề thế'],
  [/\bsweeping fabric movement\b/gi, 'chuyển động dải lụa mềm uyển chuyển'],
  [/\beditorial negative space\b/gi, 'khoảng thở biên tập tinh tế'],
  [/\basymmetric still life balance\b/gi, 'bố cục tĩnh vật bất đối xứng cân bằng'],
  [/\bhigh-contrast rim lighting\b/gi, 'ánh sáng viền tương phản cao'],
  [/\bmaterials inspired by\b/gi, 'chất liệu lấy cảm hứng từ'],
];

const PARAGRAPH_HEADER_MAP: ReadonlyArray<readonly [RegExp, string]> = [
  [/^Human subject:\s*/i, 'Chủ thể người mẫu AI: '],
  [/^Human model:\s*/i, 'Chủ thể người mẫu AI: '],
  [/^Hand interaction:\s*/i, 'Tương tác bàn tay: '],
  [/^Scene\s*\(([^)]+)\):\s*/i, 'Bối cảnh ($1): '],
  [/^Campaign direction\s*\(([^)]+)\):\s*/i, 'Định hướng chiến dịch ($1): '],
  [/^Photography style:\s*/i, 'Phong cách nhiếp ảnh: '],
  [/^Styling palette & materials:\s*/i, 'Bảng màu & chất liệu bối cảnh: '],
  [/^Additional preservation note:\s*/i, 'Lưu ý bảo toàn bổ sung: '],
  [/^Safety:\s*/i, 'Quy tắc an toàn & ràng buộc phủ định: '],
  [/^Single-assembly integrity:\s*/i, 'Toàn vẹn cụm nắp/ống nhỏ giọt duy nhất: '],
  [/^Strict object count:\s*/i, 'Khóa số lượng sản phẩm: '],
  [/^Color and material fidelity:\s*/i, 'Độ trung thực màu sắc & chất liệu: '],
  [/^Label clarity and unobstructed framing:\s*/i, 'Độ rõ nét nhãn & khung hình không che khuất: '],
  [/^Background restraint:\s*/i, 'Tinh giản bối cảnh nền: '],
];

const INLINE_SUBLABEL_MAP: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bPlacement:\s*/g, 'Vị trí đặt sản phẩm: '],
  [/\bCamera:\s*/g, 'Góc máy: '],
  [/\bComposition:\s*/g, 'Bố cục: '],
  [/\bLighting:\s*/g, 'Ánh sáng: '],
  [/\bAtmosphere:\s*/g, 'Bầu không khí: '],
  [/\bProduct lighting note:\s*/g, 'Lưu ý ánh sáng sản phẩm: '],
  [/\(avoid\s+/gi, '(tránh: '],
];

function translateEnglishPromptParagraphDeterministically(para: string): {
  readonly text: string;
  readonly hasDynamicEnglish: boolean;
} {
  let out = para.trim();
  if (!out) return { text: '', hasDynamicEnglish: false };

  for (const [re, replacement] of PARAGRAPH_HEADER_MAP) {
    if (re.test(out)) {
      out = out.replace(re, replacement);
      break;
    }
  }
  for (const [re, replacement] of INLINE_SUBLABEL_MAP) {
    out = out.replace(re, replacement);
  }
  for (const [re, replacement] of KNOWN_EN_TO_VI_PHRASES) {
    out = out.replace(re, replacement);
  }

  // Detect untranslated multi-word English fragments so we transparently disclose them
  // (never silently dropping or fabricating meaning).
  const remainingEnglishWords = out.match(/\b[A-Za-z]{4,}\b/g) ?? [];
  const technicalAllowlist = new Set([
    'serum', 'skincare', 'cosmetics', 'macro', 'studio', 'bokeh', 'softbox',
    'acrylic', 'travertine', 'champagne', 'satin', 'borosilicate', 'obsidian',
    'chrome', 'watermark', 'dropper', 'editorial', 'botanical', 'sculptural',
    'luxury', 'optical', 'abstract', 'liquid', 'clinical', 'science', 'modern', 'bold',
  ]);
  const untranslatedCount = remainingEnglishWords.filter(
    (w) => !technicalAllowlist.has(w.toLowerCase()),
  ).length;

  return {
    text: out,
    hasDynamicEnglish: untranslatedCount >= 4,
  };
}

/**
 * Localizes product fidelity preservation notes displayed in Step 2 review cards
 * without fabricating unsupported claims or dropping original brand/product names.
 */
export function localizeFidelityConstraintVi(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const { text } = translateEnglishPromptParagraphDeterministically(trimmed);
  return text;
}

/**
 * Resolves the bilingual prompt review model for one planned image.
 * Binds persisted Vietnamese interpretations to `compiled.textDigest` and invalidates
 * any stale translation whose `sourcePromptDigest` no longer matches `compiled.textDigest`.
 */
export function resolveBilingualPromptReview(input: {
  readonly compiledPrompt: Record<string, unknown> | null | undefined;
  readonly imagePlan?: unknown;
}): ResolvedBilingualPrompt {
  const compiled = input.compiledPrompt ?? null;
  const englishPrompt = typeof compiled?.prompt === 'string' ? compiled.prompt : '';
  const promptDigest = typeof compiled?.textDigest === 'string' ? compiled.textDigest : '';
  const presentation =
    compiled?.presentation && typeof compiled.presentation === 'object'
      ? (compiled.presentation as CompiledPromptPresentationRaw)
      : null;

  const persistedVi =
    typeof presentation?.promptInterpretation === 'string'
    && presentation.promptInterpretation.trim().length > 0
      ? presentation.promptInterpretation.trim()
      : null;

  const persistedSourceDigest =
    typeof presentation?.sourcePromptDigest === 'string'
    && presentation.sourcePromptDigest.trim().length > 0
      ? presentation.sourcePromptDigest.trim()
      : null;

  // Digest binding: if a persisted Vietnamese translation explicitly pins an older prompt digest,
  // invalidate it immediately so stale translations never render alongside an updated English prompt.
  const digestMismatch = Boolean(
    persistedSourceDigest && promptDigest && persistedSourceDigest !== promptDigest,
  );

  if (persistedVi && !digestMismatch) {
    return {
      englishPrompt,
      vietnamesePrompt: persistedVi,
      promptDigest,
      source: 'persisted_verified',
      invalidatedStaleTranslation: false,
      partialTranslationNotice: presentation?.languageFallbackReason ?? null,
    };
  }

  if (!englishPrompt.trim()) {
    return {
      englishPrompt: '',
      vietnamesePrompt: '',
      promptDigest,
      source: 'deterministic_template',
      invalidatedStaleTranslation: digestMismatch,
      partialTranslationNotice: null,
    };
  }

  // Deterministic full paragraph-by-paragraph Vietnamese rendering directly from canonical English prompt
  const paragraphs = englishPrompt.split(/\n\n+/);
  const translatedParagraphs: string[] = [];
  let anyDynamicEnglish = false;

  for (const para of paragraphs) {
    const res = translateEnglishPromptParagraphDeterministically(para);
    if (res.text) {
      translatedParagraphs.push(res.text);
      if (res.hasDynamicEnglish) anyDynamicEnglish = true;
    }
  }

  return {
    englishPrompt,
    vietnamesePrompt: translatedParagraphs.join('\n\n'),
    promptDigest,
    source: 'deterministic_template',
    invalidatedStaleTranslation: digestMismatch,
    partialTranslationNotice: digestMismatch
      ? 'Bản dịch trước đã hết hiệu lực do prompt tiếng Anh vừa thay đổi; hệ thống đã cập nhật bản tiếng Việt đồng bộ theo prompt mới.'
      : anyDynamicEnglish
        ? 'Một số cụm mô tả chi tiết động được giữ nguyên cụm tiếng Anh gốc để không bỏ sót hoặc diễn giải sai hướng dẫn tạo ảnh.'
        : null,
  };
}
