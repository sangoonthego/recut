import type { components } from '../../contracts/generated/internal-ai';
import { validateContract } from '../../contracts/runtime';
import { provenance } from '../providers/deterministic';

type Input = components['schemas']['CreativeAngleGenerationInput'];
type Output = components['schemas']['CreativeAngleGenerationResult'];
type Candidate = Output['candidates'][number];

// Fail closed for clinical/outcome/performance framing, including supplied unverified claims.
export const riskyAngleClaim = /[%％]|\d+\s*(ngày|tuần|days?|weeks?)|clinical|lâm sàng|bác sĩ|dermatolog|điều trị|chữa|trị mụn|guarantee|cam kết|đảm bảo|before.?after|trước.?sau|CTR|CVR|ROAS|viral|hiệu quả nhất|tốt nhất|highest.perform|winner/i;

export function angleBenefit(input: Input): string | undefined {
  return input.profile.facts.benefits.find(value => !riskyAngleClaim.test(value) && value.length <= 500);
}

const directions: Record<Candidate['angleType'], { title: string; hook: string; proof: string; emotion: string; problem: string }> = {
  benefit: { title: 'Lợi ích làm điểm mở đầu', hook: 'Mở bằng câu hỏi về nhu cầu chăm sóc, rồi giới thiệu lợi ích như một hướng tìm hiểu.', proof: 'Dùng thông tin lợi ích đã cung cấp; không dựng kết quả sử dụng.', emotion: 'Sự rõ ràng khi tìm hiểu sản phẩm', problem: 'Khó chọn sản phẩm phù hợp với nhu cầu chăm sóc cá nhân.' },
  demo: { title: 'Trải nghiệm sản phẩm trực quan', hook: 'Mở bằng bao bì hoặc thao tác với sản phẩm; ưu tiên hình ảnh cụ thể.', proof: 'Quay bao bì và thao tác nếu có tài sản phù hợp; không suy diễn hiệu quả trên da.', emotion: 'Tò mò và cảm giác gần gũi', problem: 'Thiếu hình dung cụ thể về sản phẩm trước khi cân nhắc.' },
  ingredient: { title: 'Hiểu thành phần trước khi chọn', hook: 'Mở bằng một thành phần đã khai báo, giải thích có gì trong sản phẩm, không suy diễn cơ chế.', proof: 'Đối chiếu nhãn thành phần đã cung cấp; không thay bằng chứng bằng lời hứa.', emotion: 'An tâm nhờ thông tin minh bạch', problem: 'Muốn biết thành phần có trong sản phẩm trước khi chọn.' },
  routine: { title: 'Một lựa chọn trong routine', hook: 'Mở bằng bối cảnh chăm sóc cá nhân và mời tìm hiểu sản phẩm trong routine.', proof: 'Minh họa bối cảnh chăm sóc; cần bổ sung hướng dẫn sử dụng trước khi nêu cách dùng.', emotion: 'Thói quen và sự chủ động', problem: 'Cần thêm thông tin để cân nhắc sản phẩm trong routine.' },
  'problem-solution': { title: 'Từ câu hỏi đến lựa chọn', hook: 'Mở bằng câu hỏi chọn sản phẩm và giới thiệu những thông tin cần kiểm tra.', proof: 'Chỉ dùng thông tin sản phẩm đã cung cấp, không diễn dựng kết quả.', emotion: 'Được hỗ trợ khi cân nhắc', problem: 'Chưa có đủ thông tin về nhu cầu và lợi ích để chọn sản phẩm.' },
};

const englishDirections: typeof directions = {
  benefit: { title: 'Lead with a stated benefit', hook: 'Open with a question about a skincare need, then present the supplied benefit as something to explore.', proof: 'Show the benefit stated in the product brief without staging a usage outcome.', emotion: 'Clarity while learning about the product', problem: 'Choosing a product for a personal skincare need can require more information.' },
  demo: { title: 'Show the product', hook: 'Open with the packaging or a simple product shot, using concrete visuals.', proof: 'Show packaging and handling when suitable assets exist; do not infer effects on skin.', emotion: 'Curiosity and familiarity', problem: 'The viewer lacks a concrete picture of the product before considering it.' },
  ingredient: { title: 'Explore a listed ingredient', hook: 'Open with a declared ingredient and show where it appears in the product information.', proof: 'Compare the supplied ingredient list; do not turn its presence into a performance promise.', emotion: 'Confidence from clear information', problem: 'The viewer wants to know what the product contains before choosing.' },
  routine: { title: 'A place in the routine', hook: 'Open with an everyday skincare setting and invite the viewer to learn about the product.', proof: 'Illustrate the setting; require supplied usage directions before describing application.', emotion: 'A sense of agency in the routine', problem: 'The viewer needs more information before considering this product in a routine.' },
  'problem-solution': { title: 'From question to consideration', hook: 'Open with a product choice question and show the information worth checking.', proof: 'Use only supplied product information; do not stage a result.', emotion: 'Support while considering choices', problem: 'There is not enough information yet to choose based on benefits.' },
};

function safeBenefits(input: Input): string[] {
  return input.profile.facts.benefits.filter(value => !riskyAngleClaim.test(value) && value.length <= 500);
}

function safeIngredients(input: Input): string[] {
  return input.profile.facts.ingredients.filter(value => !riskyAngleClaim.test(value) && value.length <= 200);
}

function safeIngredient(input: Input): string | undefined {
  return safeIngredients(input)[0];
}

export function eligibleAngleTypes(input: Input): Candidate['angleType'][] {
  validateContract('CreativeAngleGenerationInput', input);
  return ['demo', 'routine', 'problem-solution',
    ...(angleBenefit(input) ? ['benefit' as const] : []),
    ...(safeIngredient(input) ? ['ingredient' as const] : [])];
}

function templateCandidate(input: Input, angleType: Candidate['angleType'], qwen: boolean): Candidate {
  const facts = input.profile.facts;
  const benefit = angleBenefit(input);
  const benefits = qwen ? safeBenefits(input).slice(0, 4) : (benefit ? [benefit] : []);
  const ingredients = qwen ? safeIngredients(input).slice(0, 6) : (safeIngredient(input) ? [safeIngredient(input)!] : []);
  const english = qwen && /^en(?:[-_]|$)/i.test(input.setup.language);
  const direction = (english ? englishDirections : directions)[angleType];
  return {
    angleType, title: direction.title, targetProblem: direction.problem,
    corePromise: english
      ? benefit ? `Explore the stated benefit: ${benefit}` : 'Explore the product before deciding; there is not enough evidence for an efficacy promise.'
      : benefit ? `Hướng tìm hiểu: ${benefit}` : 'Tìm hiểu sản phẩm trước khi quyết định; chưa đủ bằng chứng để hứa hẹn hiệu quả.',
    productRole: english ? `Product introduced: ${facts.name}` : `Sản phẩm được giới thiệu: ${facts.name}`,
    reasonToBelieve: qwen
      ? english
        ? 'Based on the confirmed user-supplied profile; no independent observed result is available.'
        : 'Dựa trên hồ sơ đã xác nhận do người dùng cung cấp; chưa có kết quả quan sát độc lập.'
      : 'Dựa trên hồ sơ đã xác nhận do người dùng cung cấp, không phải bằng chứng lâm sàng độc lập.',
    hookDirection: direction.hook, proofDirection: direction.proof, emotionalDriver: direction.emotion,
    whyFits: qwen
      ? english
        ? `The ${direction.title.toLowerCase()} direction fits ${facts.name} on ${input.setup.platform} in ${input.setup.durationSeconds}s because it uses confirmed product information without predicting performance.`
        : `Hướng ${direction.title.toLowerCase()} phù hợp với ${facts.name} trên ${input.setup.platform} trong ${input.setup.durationSeconds}s vì chỉ trình bày thông tin đã xác nhận và không dự báo hiệu suất.`
      : `Hướng ${direction.title.toLowerCase()} trình bày thông tin ngắn gọn trong ${input.setup.durationSeconds}s. Tôn trọng thiết lập và các giới hạn tuyên bố; không dự báo hiệu suất.`,
    grounding: [
      { source: 'product-profile', field: 'name', value: facts.name },
      { source: 'creative-setup', field: 'platform', value: input.setup.platform },
      { source: 'creative-setup', field: 'objective', value: input.setup.objective },
      ...benefits.map(value => ({ source: 'product-profile' as const, field: 'benefits' as const, value })),
      ...(angleType === 'ingredient'
        ? ingredients.map(value => ({ source: 'product-profile' as const, field: 'ingredients' as const, value })) : []),
    ],
  };
}

/** Model output selects identities only; text and evidence come from approved templates. */
export function qwenAngleTemplate(input: Input, angleType: Candidate['angleType']): Candidate {
  if (!eligibleAngleTypes(input).includes(angleType)) throw new Error('Angle template is not eligible.');
  return templateCandidate(input, angleType, true);
}

export async function generateCreativeAngles(input: Input): Promise<Output> {
  validateContract('CreativeAngleGenerationInput', input);
  const benefit = angleBenefit(input);
  const ingredient = safeIngredient(input);
  // Evidence chooses families: no ingredient story if no ingredient was supplied.
  const types: Candidate['angleType'][] = [
    benefit ? 'benefit' : 'routine',
    'demo',
    ingredient ? 'ingredient' : benefit ? 'routine' : 'problem-solution',
  ];
  const candidates: Candidate[] = types.map(angleType => templateCandidate(input, angleType, false));
  const result: Output = { taskId: input.taskId, candidates,
    provenance: { ...provenance(input), modelVersion: '1', configurationVersion: 'creative-angle-v1' } };
  validateContract('CreativeAngleGenerationResult', result);
  return result;
}
