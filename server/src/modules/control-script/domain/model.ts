/** Module-owned structural records matching the frozen Control Script IO. */
export type ScriptJson = null | boolean | number | string | ScriptJson[] | { [key: string]: ScriptJson };

export interface ScriptProvenance {
  provider: string;
  modelVersion: string;
  promptVersion: string;
  configurationVersion: string;
  inputDigest: string;
  simulated: boolean;
  createdAt: string;
}

export interface ScriptScene {
  id: string;
  order: number;
  startSeconds: number;
  endSeconds: number;
  functionalRole: 'HOOK' | 'PROBLEM' | 'SOLUTION' | 'PRODUCT_REVEAL' | 'DEMO'
    | 'PROOF' | 'TESTIMONIAL' | 'OFFER' | 'CTA';
  voiceOver: string;
  onScreenText: string;
  visualDirection: string;
  cameraDirection?: string;
  productDirection: { visible: boolean; action: string };
  isCTA: boolean;
  evidence: { source: 'product-profile' | 'creative-setup' | 'creative-angle'; field: string; value: string }[];
}

export interface ScriptContent {
  title: string;
  language: string;
  durationSeconds: number;
  cta: string;
  scenes: ScriptScene[];
}

export interface ScriptSetupSnapshot {
  id: string;
  projectId: string;
  version: number;
  status: 'approved';
  platform: 'TikTok' | 'Meta Reels' | 'YouTube Shorts';
  objective: 'Chuyển đổi' | 'Nhận biết' | 'Click';
  durationSeconds: number;
  aspectRatio: '9:16' | '1:1' | '16:9';
  language: string;
  tone: string;
  cta?: string;
  creativeConstraints?: string[];
  claimSafetyConstraints?: string[];
  notes?: string;
  voiceConfig?: Record<string, unknown>;
  confirmedAt: string;
  createdAt: string;
}

export interface ScriptSources {
  profile: {
    id: string; projectId: string; productId: string; version: number;
    status: 'approved'; confirmedAt: string; provenance: ScriptProvenance;
    facts: {
      name: string; brand: string; category: 'Skincare' | 'Cosmetics'; summary: string;
      productType?: string; targetAudience?: string;
      benefits: string[]; usps: string[]; ingredients: string[]; claims: string[];
      useCases: string[]; missingFields: string[];
      evidence: { field: string; value: string; source: 'product-input' | 'user-claim' | 'source-url' }[];
    };
  };
  setup: ScriptSetupSnapshot;
  angle: {
    id: string; projectId: string; profileId: string; setupId: string; generationId: string;
    batch: number; position: number; status: 'selected'; confirmedAt: string;
    provenance: ScriptProvenance;
    candidate: {
      angleType: 'problem-solution' | 'demo' | 'ingredient' | 'routine' | 'benefit';
      title: string; targetProblem: string; corePromise: string; productRole: string;
      reasonToBelieve: string; hookDirection: string; proofDirection: string;
      emotionalDriver: string; whyFits: string;
      grounding: {
        source: 'product-profile' | 'creative-setup';
        field: 'name' | 'benefits' | 'ingredients' | 'targetAudience' | 'category' | 'objective' | 'tone' | 'platform';
        value: string;
      }[];
    };
  };
}

export interface ScriptInput extends ScriptSources {
  schemaVersion: 'control-script-v1';
  taskId: string;
  projectId: string;
}

export interface ScriptContext {
  profileId: string; profileVersion: number; setupId: string; setupVersion: number;
  angleId: string; angleBatch: number; angleGenerationId: string; contextDigest: string;
}

export interface ScriptResult {
  schemaVersion: 'control-script-v1';
  taskId: string;
  content: ScriptContent;
  provenance: ScriptProvenance;
}

export interface ScriptRecord {
  id: string;
  projectId: string;
  version: number;
  revision: number;
  status: 'draft' | 'approved' | 'superseded';
  parentScriptId?: string;
  context: ScriptContext;
  content: ScriptContent;
  jobId: string;
  userEdited: boolean;
}
