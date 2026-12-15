import type {
  CampaignSpec,
  CreativeThemeId,
  DesignCampaignDraft,
  DesignProductProfile,
  MarketingContent,
  ProductReference,
  SemanticAssetRoleId,
} from './types';
import { DEFAULT_CREATIVE_THEME_ID } from './theme-registry';

/**
 * Centralized deterministic demonstration fixtures for Design Generation.
 * Uses existing local repository assets (never `public/theme/*` as campaign outputs).
 * All placeholder outputs are explicitly disclosed as local simulation fixtures.
 */

export const DEMO_CAMPAIGN_NAME = 'Good Molecules — Botanical Editorial';

export const DEMO_PRODUCT_PROFILE: DesignProductProfile = {
  name: 'Discoloration Correcting Serum',
  brand: 'Good Molecules',
  category: 'Serum',
  description:
    'Lightweight daily skincare serum designed to support a more even-looking, luminous complexion. Housed in an amber glass dropper bottle for effortless morning and evening routines.',
  benefits: [
    'Helps improve the look of uneven skin tone',
    'Lightweight, fast-absorbing daily serum texture',
    'Suitable for morning and evening skincare routines',
    'Supports a brighter, smoother-looking complexion',
  ],
  visualAttributes: [
    'Amber glass bottle',
    'White dropper',
    'Yellow multicolored label',
  ],
  colorPalette: [
    { name: 'Amber Glass', hex: '#9A5416' },
    { name: 'Dropper White', hex: '#F6F4EF' },
    { name: 'Label Sunbeam', hex: '#F3CA4D' },
    { name: 'Coral Accent', hex: '#E36B5B' },
    { name: 'Serum Clear', hex: '#E9DFCE' },
  ],
  confirmed: false,
  analysisSource: 'demo-fixture',
};

export const DEMO_PRODUCT_REFERENCES: ProductReference[] = [
  {
    id: 'ref-gm-front',
    name: 'Front Bottle Study (Demo)',
    role: 'front',
    imageUrl: '/mock-media/auth/skincare-variants.jpg',
    isPrimary: true,
    source: 'demo',
    fileName: 'good-molecules-serum-front-demo.jpg',
    mimeType: 'image/jpeg',
    addedAt: '2026-12-15T06:00:00.000Z',
  },
  {
    id: 'ref-gm-alternate',
    name: 'Amber Bottle Angle (Demo)',
    role: 'alternate',
    imageUrl: '/images/inspiration/botanical-set.jpg',
    isPrimary: false,
    source: 'demo',
    fileName: 'good-molecules-serum-angle-demo.jpg',
    mimeType: 'image/jpeg',
    addedAt: '2026-12-15T06:01:00.000Z',
  },
  {
    id: 'ref-gm-packaging',
    name: 'Carton & Packaging Study (Demo)',
    role: 'packaging',
    imageUrl: '/images/inspiration/purple-routine.jpg',
    isPrimary: false,
    source: 'demo',
    fileName: 'good-molecules-packaging-demo.jpg',
    mimeType: 'image/jpeg',
    addedAt: '2026-12-15T06:02:00.000Z',
  },
  {
    id: 'ref-gm-texture',
    name: 'Serum Dropper & Texture (Demo)',
    role: 'texture',
    imageUrl: '/images/inspiration/serum-application.jpg',
    isPrimary: false,
    source: 'demo',
    fileName: 'good-molecules-texture-demo.jpg',
    mimeType: 'image/jpeg',
    addedAt: '2026-12-15T06:03:00.000Z',
  },
  {
    id: 'ref-gm-human',
    name: 'On-Skin Dropper Scale (Demo)',
    role: 'human-scale',
    imageUrl: '/mock-media/projects/lumina-serum-creator.jpg',
    isPrimary: false,
    source: 'demo',
    fileName: 'good-molecules-human-scale-demo.jpg',
    mimeType: 'image/jpeg',
    addedAt: '2026-12-15T06:04:00.000Z',
  },
];

export const DEFAULT_CAMPAIGN_SPEC: CampaignSpec = {
  collectionSize: 5,
  aspectRatio: '1:1',
  dimensions: {
    width: 1024,
    height: 1024,
  },
  includeMarketingContent: true,
  customRoleIds: null,
};

export interface MockAssetFixtureSpec {
  imageUrl: string;
  placeholderNote: string;
  format: 'JPEG' | 'PNG';
}

/**
 * Distinct local demonstration placeholders per semantic asset role.
 * Strictly avoids reusing `public/theme/*.jpg` thumbnails as campaign outputs.
 */
export const MOCK_CAMPAIGN_ASSET_FIXTURES: Record<
  SemanticAssetRoleId,
  MockAssetFixtureSpec
> = {
  hero: {
    imageUrl: '/mock-media/auth/skincare-variants.jpg',
    placeholderNote:
      'Local demonstration placeholder for Product Hero (1024×1024 mock layout — not FLUX-rendered).',
    format: 'JPEG',
  },
  packaging: {
    imageUrl: '/images/inspiration/botanical-set.jpg',
    placeholderNote:
      'Local demonstration placeholder for Product & Packaging (1024×1024 mock layout — not FLUX-rendered).',
    format: 'JPEG',
  },
  lifestyle: {
    imageUrl: '/images/hero/hero-skincare-model.jpg',
    placeholderNote:
      'Local demonstration placeholder for Human Cameo / Lifestyle (1024×1024 mock layout — not FLUX-rendered).',
    format: 'JPEG',
  },
  artistic: {
    imageUrl: '/images/inspiration/serum-application.jpg',
    placeholderNote:
      'Local demonstration placeholder for Artistic Shot (1024×1024 mock layout — not FLUX-rendered).',
    format: 'JPEG',
  },
  texture: {
    imageUrl: '/mock-media/auth/skincare-ad-poster.jpg',
    placeholderNote:
      'Local demonstration placeholder for Product & Texture (1024×1024 mock layout — not FLUX-rendered).',
    format: 'JPEG',
  },
  'alternate-hero': {
    imageUrl: '/mock-media/projects/lumina-serum-creator.jpg',
    placeholderNote:
      'Local demonstration placeholder for Alternate Product View fallback (no packaging reference supplied).',
    format: 'JPEG',
  },
};

export const DEMO_MARKETING_CONTENT: MarketingContent = {
  headline: 'Everyday clarity, framed in warm daylight.',
  caption:
    'Meet Good Molecules Discoloration Correcting Serum — a lightweight daily serum crafted to help improve the look of uneven skin tone and support a brighter, smoother-looking complexion in your morning and evening routine.',
  cta: 'Explore Discoloration Correcting Serum',
  hashtags: [
    '#GoodMolecules',
    '#DiscolorationCorrectingSerum',
    '#DailySkincareRoutine',
    '#BotanicalEditorial',
    '#SkincareCampaign',
  ],
  version: 1,
  isMockDefault: true,
};

export const THEME_COPY_OPENERS: Record<CreativeThemeId, readonly string[]> = {
  'botanical-editorial': [
    'Everyday clarity, framed in warm daylight.',
    'Calm morning light meets a focused daily serum.',
    'Refined botanical simplicity for your everyday routine.',
  ],
  'sculptural-luxury': [
    'Sculpted poise for a luminous daily ritual.',
    'Understated elegance in every single drop.',
    'Elevated skincare framing with warm studio stillness.',
  ],
  'optical-art': [
    'Clarity in focus — precision daily skincare.',
    'Refracted light, refined daily formula.',
    'Sharp visual geometry for modern skincare storytelling.',
  ],
  'abstract-liquid': [
    'Weightless texture designed to absorb effortlessly.',
    'Fluid radiance for morning and evening routines.',
    'Luminous serum movement captured in still form.',
  ],
  'clinical-science': [
    'Thoughtful daily formulation with transparent simplicity.',
    'Precision skincare built for consistent routines.',
    'Clean, focused care for even-looking skin.',
  ],
  'modern-bold': [
    'Bright color, clear daily skincare focus.',
    'Standout visual energy for your daily serum staple.',
    'Bold editorial framing built to stop the scroll.',
  ],
};

export function createInitialDesignDraft(): DesignCampaignDraft {
  return {
    campaignName: DEMO_CAMPAIGN_NAME,
    product: {
      ...DEMO_PRODUCT_PROFILE,
      benefits: [...DEMO_PRODUCT_PROFILE.benefits],
      visualAttributes: [...DEMO_PRODUCT_PROFILE.visualAttributes],
      colorPalette: DEMO_PRODUCT_PROFILE.colorPalette.map((item) => ({ ...item })),
    },
    references: DEMO_PRODUCT_REFERENCES.map((ref) => ({ ...ref })),
    selectedThemeId: DEFAULT_CREATIVE_THEME_ID,
    spec: {
      ...DEFAULT_CAMPAIGN_SPEC,
      dimensions: { ...DEFAULT_CAMPAIGN_SPEC.dimensions },
    },
    snapshot: null,
    generationStatus: 'idle',
    assets: [],
    marketingContent: {
      ...DEMO_MARKETING_CONTENT,
      hashtags: [...DEMO_MARKETING_CONTENT.hashtags],
    },
    simulatedFailureRole: null,
  };
}
