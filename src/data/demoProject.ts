import type { Project, CreativeMetadata } from '@/types/project';

export const demoProject: Project = {
  id: 'demo-lumina',
  name: 'Lumina Vitamin C Serum',
  brand: 'Lumina',
  market: 'Việt Nam',
  category: 'Skincare',
  status: 'Đang phân tích',
  createdAt: '2026-08-20',
};

export const demoCreativeMetadata: CreativeMetadata = {
  duration: 33,
  platform: 'TikTok',
  campaign: 'Da sáng khỏe sau 7 ngày',
  objective: 'Chuyển đổi / Mua hàng',
  product: 'Vitamin C Brightening Serum',
  format: '9:16 dọc',
  language: 'Tiếng Việt',
  uploadDate: '2026-08-20',
  status: 'Đã phân tích',
};

export const demoProjects: Project[] = [
  {
    id: 'demo-lumina',
    name: 'Lumina Vitamin C Serum',
    brand: 'Lumina',
    market: 'Việt Nam',
    category: 'Skincare',
    status: 'Đang phân tích',
    createdAt: '2026-08-20',
  },
  {
    id: 'demo-solara',
    name: 'Solara Daily UV Shield SPF50+',
    brand: 'Solara',
    market: 'Việt Nam',
    category: 'Skincare',
    status: 'Sẵn sàng tái tạo',
    createdAt: '2026-08-18',
  },
  {
    id: 'demo-nuvia',
    name: 'Nuvia Ceramide Barrier Cream',
    brand: 'Nuvia',
    market: 'Việt Nam',
    category: 'Skincare',
    status: 'Đang thử nghiệm',
    createdAt: '2026-08-15',
  },
];
