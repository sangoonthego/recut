import type { ControlScriptInput } from '../capabilities/control-script-generation';

const timestamp = '2026-10-04T00:00:00.000Z';
const provenance = { provider: 'deterministic-local', modelVersion: '1', promptVersion: 'fixture',
  configurationVersion: 'fixture', inputDigest: 'fixture', simulated: true, createdAt: timestamp };

/** Small authoritative-context examples, never evidence of real product efficacy. */
export function controlScriptFixture(product: 'serum' | 'sunscreen' | 'moisturizer' = 'serum'): ControlScriptInput {
  const names = { serum: 'Serum Mộc', sunscreen: 'Kem chống nắng Mộc', moisturizer: 'Kem dưỡng Mộc' };
  const types = { serum: 'demo', sunscreen: 'problem-solution', moisturizer: 'routine' } as const;
  const directions = {
    serum: { title: 'Texture Demo', targetProblem: 'Muốn hình dung kết cấu sản phẩm.',
      corePromise: 'Tìm hiểu thông tin sản phẩm và quan sát kết cấu.', productRole: 'Serum được giới thiệu qua bao bì và kết cấu.',
      hookDirection: 'Mở bằng cận cảnh sản phẩm; quan sát kết cấu nếu có mẫu.',
      proofDirection: 'Quay bao bì và mẫu sản phẩm; không suy diễn hiệu quả trên da.' },
    sunscreen: { title: 'Tìm hiểu lựa chọn chống nắng', targetProblem: 'Cần thông tin để chọn sản phẩm chống nắng.',
      corePromise: 'Tìm hiểu sản phẩm theo thông tin được cung cấp.', productRole: 'Một sản phẩm chống nắng để cân nhắc.',
      hookDirection: 'Mở bằng câu hỏi chọn sản phẩm chống nắng.',
      proofDirection: 'Đối chiếu nhãn; không thêm chỉ số chống nắng chưa cung cấp.' },
    moisturizer: { title: 'Một lựa chọn trong routine', targetProblem: 'Cân nhắc sản phẩm dưỡng ẩm trong routine.',
      corePromise: 'Tìm hiểu một lựa chọn dưỡng ẩm.', productRole: 'Kem dưỡng được giới thiệu trong bối cảnh chăm sóc.',
      hookDirection: 'Mở bằng bối cảnh routine chăm sóc da.',
      proofDirection: 'Minh họa bối cảnh; cần hướng dẫn trước khi nêu cách dùng.' },
  };
  return { schemaVersion: 'control-script-v1', taskId: `script_${product}`, projectId: 'project',
    profile: { id: 'profile', projectId: 'project', productId: 'product', version: 1,
      status: 'approved', confirmedAt: timestamp, provenance,
      facts: { name: names[product], brand: 'Mộc', category: 'Skincare', summary: 'Thông tin do người dùng cung cấp.',
        benefits: product === 'moisturizer' ? ['Hỗ trợ dưỡng ẩm'] : [], usps: [], ingredients: [], claims: [], useCases: [],
        evidence: [], missingFields: ['ingredients', 'claims'] } },
    setup: { id: 'setup', projectId: 'project', version: 1, status: 'approved', confirmedAt: timestamp,
      createdAt: timestamp, platform: 'TikTok', objective: 'Nhận biết', durationSeconds: 15,
      aspectRatio: '9:16', language: 'vi', tone: 'Tự nhiên', cta: 'Tìm hiểu sản phẩm',
      creativeConstraints: ['Chỉ quay sản phẩm'], claimSafetyConstraints: ['Không dựng kết quả sử dụng'] },
    angle: { id: 'angle', projectId: 'project', profileId: 'profile', setupId: 'setup',
      generationId: 'generation', batch: 1, position: 1, status: 'selected', confirmedAt: timestamp, provenance,
      candidate: { angleType: types[product], ...directions[product],
        reasonToBelieve: 'Thông tin do người dùng cung cấp.', emotionalDriver: 'Chủ động tìm hiểu', whyFits: 'Phù hợp brief ngắn.',
        grounding: [{ source: 'product-profile', field: 'name', value: names[product] },
          ...(product === 'moisturizer' ? [{ source: 'product-profile' as const, field: 'benefits' as const, value: 'Hỗ trợ dưỡng ẩm' }] : [])] } } };
}
