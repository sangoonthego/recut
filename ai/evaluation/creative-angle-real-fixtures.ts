import type { CreativeAngleInput, CreativeAngleResult } from '../capabilities/creative-angle-real';

export type AngleFixtureProduct = 'serum' | 'sunscreen' | 'moisturizer' | 'cosmetics' | 'sparse';
type Candidate = CreativeAngleResult['candidates'][number];

/** Hand-authored mock model content for guard evaluation; not observed live model output. */
export function realAngleFixture(product: AngleFixtureProduct = 'serum', language: 'vi' | 'en' = 'vi') {
  const english = language === 'en';
  const identity = { serum: 'Mộc Serum', sunscreen: 'Mộc Sunscreen', moisturizer: 'Mộc Cream', cosmetics: 'Mộc Blush', sparse: 'Mộc Balm' };
  const benefit = product === 'serum' ? english ? 'Lightweight texture' : 'Kết cấu mỏng nhẹ'
    : product === 'moisturizer' ? english ? 'Supports hydration' : 'Hỗ trợ dưỡng ẩm'
      : product === 'cosmetics' ? english ? 'Easy to blend' : 'Dễ tán' : undefined;
  const ingredient = product === 'serum' ? 'Vitamin C' : product === 'moisturizer' ? 'Ceramide NP' : undefined;
  const input: CreativeAngleInput = { taskId: `angle_${product}_${language}`, projectId: 'project',
    profile: { id: 'profile', version: 1, facts: { name: identity[product], brand: 'Mộc',
      category: product === 'cosmetics' ? 'Cosmetics' : 'Skincare', summary: english ? 'User-supplied profile.' : 'Hồ sơ do người dùng cung cấp.',
      benefits: benefit ? [benefit] : [], ingredients: ingredient ? [ingredient] : [], claims: [], usps: [], useCases: [], evidence: [],
      missingFields: ['clinicalEvidence', ...(product === 'sunscreen' ? ['SPF'] : [])] } },
    setup: { id: 'setup', projectId: 'project', version: 1, status: 'approved', platform: english ? 'Meta Reels' : 'TikTok',
      objective: english ? 'Click' : 'Nhận biết', durationSeconds: english ? 30 : 15, aspectRatio: english ? '1:1' : '9:16',
      language, tone: english ? 'Calm' : 'Tự nhiên', cta: english ? 'Learn more' : 'Tìm hiểu sản phẩm',
      creativeConstraints: [english ? 'Product shots only' : 'Chỉ quay sản phẩm'],
      claimSafetyConstraints: [english ? 'Use supplied facts only' : 'Chỉ dùng thông tin cung cấp'],
      voiceConfig: { enabled: false }, createdAt: '2026-10-04T00:00:00.000Z', confirmedAt: '2026-10-04T00:00:00.000Z' } };
  const plans: Record<Candidate['angleType'], { title: string; problem: string; hook: string; proof: string; rationale: string }> = english ? {
    demo: { title: 'Look closely at the sample', problem: 'Understand how the supplied product looks before choosing.',
      hook: 'Open on a close-up of the product packaging and available sample.',
      proof: 'Show the supplied packaging or sample, without inferring results on skin.', rationale: 'an available product sample gives a concrete visual opening' },
    routine: { title: 'A place in the care routine', problem: 'Find information to consider a product within a personal routine.',
      hook: 'Arrange the product beside a simple daily-care setting, with no usage instruction.',
      proof: 'Use a still-life routine context and ask viewers to check supplied usage information.', rationale: 'a routine context supports consideration without an efficacy claim' },
    ingredient: { title: 'Read the ingredient declaration', problem: 'Know what ingredient is declared before considering the product.',
      hook: `Frame the declared ingredient ${ingredient ?? ''} beside the supplied product identity.`,
      proof: 'Compare the ingredient declaration with the supplied profile, without inferring a mechanism.', rationale: `the supplied ingredient ${ingredient ?? ''} supports an information-led strategy` },
    benefit: { title: 'Begin with the supplied benefit', problem: 'Understand the declared product benefit before choosing.',
      hook: `Present the supplied statement ${benefit ?? ''} as an information card beside the product.`,
      proof: 'Use the supplied statement as a profile assertion, without staging a result.', rationale: `the supplied benefit ${benefit ?? ''} gives the opening a specific topic` },
    'problem-solution': { title: 'Start with the choice question', problem: 'Need more product information before making a care or makeup choice.',
      hook: 'Display a question about choosing a product, then reveal its supplied identity.',
      proof: 'Answer with supplied identity facts and make missing evidence explicit.', rationale: 'a choice question gives sparse facts a useful conservative narrative' },
  } : {
    demo: { title: 'Quan sát mẫu sản phẩm', problem: 'Muốn hình dung sản phẩm trước khi cân nhắc lựa chọn.',
      hook: 'Mở bằng cận cảnh bao bì và mẫu sản phẩm nếu có sẵn.',
      proof: 'Quay bao bì hoặc mẫu được cung cấp, không suy diễn kết quả trên da.', rationale: 'mẫu sản phẩm tạo điểm mở đầu trực quan cụ thể' },
    routine: { title: 'Một vị trí trong routine', problem: 'Cần thông tin để cân nhắc sản phẩm trong thói quen chăm sóc.',
      hook: 'Đặt sản phẩm trong bố cục chăm sóc hằng ngày, không nêu cách dùng chưa có.',
      proof: 'Dùng bối cảnh tĩnh và mời đối chiếu thông tin sử dụng đã cung cấp.', rationale: 'bối cảnh routine hỗ trợ cân nhắc mà không hứa hẹn hiệu quả' },
    ingredient: { title: 'Đọc thông tin thành phần', problem: 'Muốn biết thành phần đã khai báo trước khi cân nhắc sản phẩm.',
      hook: `Đặt thành phần khai báo ${ingredient ?? ''} cạnh tên sản phẩm được cung cấp.`,
      proof: 'Đối chiếu thông tin thành phần trong hồ sơ, không suy diễn cơ chế.', rationale: `thành phần ${ingredient ?? ''} đã cung cấp tạo hướng giải thích thông tin` },
    benefit: { title: 'Mở bằng lợi ích đã khai báo', problem: 'Cần hiểu lợi ích được khai báo trước khi chọn sản phẩm.',
      hook: `Trình bày thông tin ${benefit ?? ''} thành một thẻ chữ bên cạnh sản phẩm.`,
      proof: 'Dùng thông tin hồ sơ như lời khai báo, không dựng kết quả sử dụng.', rationale: `lợi ích ${benefit ?? ''} đã khai báo tạo chủ đề cụ thể cho điểm mở đầu` },
    'problem-solution': { title: 'Từ câu hỏi chọn sản phẩm', problem: 'Cần thêm thông tin trước khi chọn sản phẩm chăm sóc hoặc trang điểm.',
      hook: 'Hiển thị câu hỏi chọn sản phẩm rồi mở tên và bao bì đã cung cấp.',
      proof: 'Trả lời bằng tên sản phẩm và nói rõ thông tin còn thiếu.', rationale: 'câu hỏi lựa chọn tạo hướng trình bày hữu ích khi hồ sơ ít dữ kiện' },
  };
  const types: Candidate['angleType'][] = product === 'serum' ? ['demo', 'ingredient', 'benefit']
    : product === 'moisturizer' ? ['routine', 'benefit', 'ingredient'] : ['problem-solution', 'demo', 'routine'];
  const candidates: Candidate[] = types.map(angleType => {
    const p = plans[angleType];
    return { angleType, title: p.title, targetProblem: p.problem,
      corePromise: english ? `Learn about ${input.profile.facts.name} using only supplied information.`
        : `Tìm hiểu ${input.profile.facts.name} theo thông tin đã cung cấp.`,
      productRole: english ? `Introduce ${input.profile.facts.name} as an option to investigate.`
        : `Giới thiệu ${input.profile.facts.name} như một lựa chọn để tìm hiểu.`,
      reasonToBelieve: english ? 'The user-supplied profile records these assertions; no independent results are inferred.'
        : 'Hồ sơ người dùng cung cấp ghi nhận các thông tin này; không suy diễn kết quả độc lập.',
      hookDirection: p.hook, proofDirection: p.proof,
      emotionalDriver: english ? 'Curiosity and confidence through clear product information.' : 'Tò mò và chủ động nhờ thông tin sản phẩm rõ ràng.',
      whyFits: english ? `${input.profile.facts.name} fits this ${input.setup.platform} ${input.setup.durationSeconds}s concept because ${p.rationale}; the ${input.setup.tone} visual approach supports the ${input.setup.objective} objective within ${input.setup.aspectRatio}.`
        : `${input.profile.facts.name} phù hợp ${input.setup.platform} ${input.setup.durationSeconds} giây vì ${p.rationale}; giọng ${input.setup.tone} hỗ trợ mục tiêu ${input.setup.objective} trong khung ${input.setup.aspectRatio}.`,
      grounding: [{ source: 'product-profile', field: 'name', value: input.profile.facts.name },
        { source: 'creative-setup', field: 'platform', value: input.setup.platform },
        { source: 'creative-setup', field: 'objective', value: input.setup.objective },
        { source: 'creative-setup', field: 'tone', value: input.setup.tone },
        ...(angleType === 'ingredient' && ingredient ? [{ source: 'product-profile' as const, field: 'ingredients' as const, value: ingredient }] : []),
        ...(angleType === 'benefit' && benefit ? [{ source: 'product-profile' as const, field: 'benefits' as const, value: benefit }] : [])] };
  });
  return { input, response: { candidates } };
}
