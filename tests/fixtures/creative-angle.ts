import type { components } from '../../contracts/generated/public';
import type { components as Ai } from '../../contracts/generated/internal-ai';

export const setup: components['schemas']['CreativeSetup'] = {
  id: 'setup-1', projectId: 'project-1', version: 1, status: 'approved', platform: 'TikTok',
  objective: 'Chuyển đổi', durationSeconds: 15, aspectRatio: '9:16', language: 'vi', tone: 'Tự nhiên',
  cta: 'Tìm hiểu sản phẩm', claimSafetyConstraints: ['Chỉ dùng thông tin đã cung cấp'],
  createdAt: '2026-10-01T00:00:00.000Z',
};
export const facts: components['schemas']['ProductProfile']['facts'] = {
  name: 'Nuvia Cream', brand: 'Nuvia', category: 'Skincare', summary: 'Hồ sơ được cung cấp',
  benefits: ['Hỗ trợ dưỡng ẩm'], ingredients: ['Ceramide NP'], claims: [], usps: [], useCases: [],
  evidence: [], missingFields: [],
};
export const angleInput: Ai['schemas']['CreativeAngleGenerationInput'] = {
  taskId: 'job-1', projectId: 'project-1', profile: { id: 'profile-1', version: 1, facts }, setup,
};
