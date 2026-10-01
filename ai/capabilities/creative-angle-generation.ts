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

export async function generateCreativeAngles(input: Input): Promise<Output> {
  validateContract('CreativeAngleGenerationInput', input);
  const facts = input.profile.facts;
  const benefit = angleBenefit(input);
  const ingredient = facts.ingredients.find(value => !riskyAngleClaim.test(value) && value.length <= 200);
  // Evidence chooses families: no ingredient story if no ingredient was supplied.
  const types: Candidate['angleType'][] = [
    benefit ? 'benefit' : 'routine',
    'demo',
    ingredient ? 'ingredient' : benefit ? 'routine' : 'problem-solution',
  ];
  const directions: Record<Candidate['angleType'], { title: string; hook: string; proof: string; emotion: string; problem: string }> = {
    benefit: { title: 'Lợi ích làm điểm mở đầu', hook: 'Mở bằng câu hỏi về nhu cầu chăm sóc, rồi giới thiệu lợi ích như một hướng tìm hiểu.', proof: 'Dùng thông tin lợi ích đã cung cấp; không dựng kết quả sử dụng.', emotion: 'Sự rõ ràng khi tìm hiểu sản phẩm', problem: 'Khó chọn sản phẩm phù hợp với nhu cầu chăm sóc cá nhân.' },
    demo: { title: 'Trải nghiệm sản phẩm trực quan', hook: 'Mở bằng bao bì hoặc thao tác với sản phẩm; ưu tiên hình ảnh cụ thể.', proof: 'Quay bao bì và thao tác nếu có tài sản phù hợp; không suy diễn hiệu quả trên da.', emotion: 'Tò mò và cảm giác gần gũi', problem: 'Thiếu hình dung cụ thể về sản phẩm trước khi cân nhắc.' },
    ingredient: { title: 'Hiểu thành phần trước khi chọn', hook: 'Mở bằng một thành phần đã khai báo, giải thích có gì trong sản phẩm, không suy diễn cơ chế.', proof: 'Đối chiếu nhãn thành phần đã cung cấp; không thay bằng chứng bằng lời hứa.', emotion: 'An tâm nhờ thông tin minh bạch', problem: 'Muốn biết thành phần có trong sản phẩm trước khi chọn.' },
    routine: { title: 'Một lựa chọn trong routine', hook: 'Mở bằng bối cảnh chăm sóc cá nhân và mời tìm hiểu sản phẩm trong routine.', proof: 'Minh họa bối cảnh chăm sóc; cần bổ sung hướng dẫn sử dụng trước khi nêu cách dùng.', emotion: 'Thói quen và sự chủ động', problem: 'Cần thêm thông tin để cân nhắc sản phẩm trong routine.' },
    'problem-solution': { title: 'Từ câu hỏi đến lựa chọn', hook: 'Mở bằng câu hỏi chọn sản phẩm và giới thiệu những thông tin cần kiểm tra.', proof: 'Chỉ dùng thông tin sản phẩm đã cung cấp, không diễn dựng kết quả.', emotion: 'Được hỗ trợ khi cân nhắc', problem: 'Chưa có đủ thông tin về nhu cầu và lợi ích để chọn sản phẩm.' },
  };
  const candidates: Candidate[] = types.map(angleType => {
    const direction = directions[angleType];
    return {
      angleType, title: direction.title, targetProblem: direction.problem,
      corePromise: benefit ? `Hướng tìm hiểu: ${benefit}` : 'Tìm hiểu sản phẩm trước khi quyết định; chưa đủ bằng chứng để hứa hẹn hiệu quả.',
      productRole: `Sản phẩm được giới thiệu: ${facts.name}`,
      reasonToBelieve: 'Dựa trên hồ sơ đã xác nhận do người dùng cung cấp, không phải bằng chứng lâm sàng độc lập.',
      hookDirection: direction.hook, proofDirection: direction.proof, emotionalDriver: direction.emotion,
      whyFits: `Hướng ${direction.title.toLowerCase()} trình bày thông tin ngắn gọn trong ${input.setup.durationSeconds}s. Tôn trọng thiết lập và các giới hạn tuyên bố; không dự báo hiệu suất.`,
      grounding: [
        { source: 'product-profile', field: 'name', value: facts.name },
        { source: 'creative-setup', field: 'platform', value: input.setup.platform },
        { source: 'creative-setup', field: 'objective', value: input.setup.objective },
        ...(benefit ? [{ source: 'product-profile' as const, field: 'benefits' as const, value: benefit }] : []),
        ...(angleType === 'ingredient' && ingredient
          ? [{ source: 'product-profile' as const, field: 'ingredients' as const, value: ingredient }] : []),
      ],
    };
  });
  const result: Output = { taskId: input.taskId, candidates,
    provenance: { ...provenance(input), modelVersion: '1', configurationVersion: 'creative-angle-v1' } };
  validateContract('CreativeAngleGenerationResult', result);
  return result;
}
