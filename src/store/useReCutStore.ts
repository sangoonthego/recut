import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PipelineStage } from '@/types/project';
import type { Project, CreativeMetadata } from '@/types/project';
import type { Scene, TimelineSegment } from '@/types/scene';
import type { PerformanceData, WeakRegion } from '@/types/performance';
import type { Hypothesis, Intervention, LockedVariable } from '@/types/hypothesis';
import type { Variant, RemakeSettings } from '@/types/remake';
import type { ExperimentConfig, ExperimentResult, ExperimentProgress } from '@/types/experiment';
import type { LearningRecord } from '@/types/memory';

import { demoProject, demoCreativeMetadata } from '@/data/demoProject';
import { demoScenes, demoTimelineSegments } from '@/data/demoScenes';
import { demoPerformanceData } from '@/data/demoPerformance';
import { demoLockedVariables } from '@/data/demoHypotheses';
import { demoVariants, demoRemakeSettings } from '@/data/demoVariants';
import { demoExperimentConfig, demoExperimentResults } from '@/data/demoExperiment';
import { demoLearningRecords } from '@/data/demoMemory';

/* ------------------------------------------------------------------ */
/*  Pipeline stage ordering for progression                           */
/* ------------------------------------------------------------------ */

const STAGE_ORDER: PipelineStage[] = [
  'EMPTY',
  'PROJECT_READY',
  'ANALYZING',
  'DECOMPOSED',
  'TIMELINE_READY',
  'ALIGNED',
  'HYPOTHESES_READY',
  'INTERVENTION_SELECTED',
  'VARIANTS_READY',
  'EXPERIMENT_READY',
  'EXPERIMENT_RUNNING',
  'EXPERIMENT_COMPLETED',
  'LEARNING_SAVED',
];

function stageIndex(stage: PipelineStage): number {
  return STAGE_ORDER.indexOf(stage);
}

/** Map pipeline stage → highest UI step (1-8) the user may visit */
export function getHighestUnlockedStep(stage: PipelineStage): number {
  switch (stage) {
    case 'EMPTY':
      return 1;
    case 'PROJECT_READY':
    case 'ANALYZING':
      return 1;
    case 'DECOMPOSED':
      return 2;
    case 'TIMELINE_READY':
      return 3;
    case 'ALIGNED':
    case 'HYPOTHESES_READY':
      return 5;
    case 'INTERVENTION_SELECTED':
      return 5;
    case 'VARIANTS_READY':
    case 'EXPERIMENT_READY':
      return 6;
    case 'EXPERIMENT_RUNNING':
    case 'EXPERIMENT_COMPLETED':
      return 7;
    case 'LEARNING_SAVED':
      return 8;
    default:
      return 1;
  }
}

/** Map pipeline stage → completed step boundary */
export function getCompletedStep(stage: PipelineStage): number {
  switch (stage) {
    case 'EMPTY':
    case 'PROJECT_READY':
    case 'ANALYZING':
      return 0;
    case 'DECOMPOSED':
      return 2;
    case 'TIMELINE_READY':
      return 3;
    case 'ALIGNED':
      return 4;
    case 'HYPOTHESES_READY':
      return 4;
    case 'INTERVENTION_SELECTED':
      return 5;
    case 'VARIANTS_READY':
      return 6;
    case 'EXPERIMENT_READY':
      return 6;
    case 'EXPERIMENT_RUNNING':
      return 7;
    case 'EXPERIMENT_COMPLETED':
      return 7;
    case 'LEARNING_SAVED':
      return 8;
    default:
      return 0;
  }
}

import {
  defaultCreativeSettings,
  type CreativeSettings,
  type DemoProductDraft,
  type ExtractedProductInfo,
  demoNuviaProductAnalysis,
  createEmptyManualForm,
} from '@/data/demoGeneration';

/* ------------------------------------------------------------------ */
/*  State interface                                                    */
/* ------------------------------------------------------------------ */

interface ReCutState {
  demoMode: boolean;
  pipelineStage: PipelineStage;
  currentStep: number;
  uploadedVideo: File | null;
  project: Project | null;
  creativeMetadata: CreativeMetadata | null;
  productProfile: ExtractedProductInfo | null;
  setProductProfile: (profile: ExtractedProductInfo | null) => void;
  demoProductDraft: DemoProductDraft;
  setDemoProductDraft: (
    updater: DemoProductDraft | ((prev: DemoProductDraft) => DemoProductDraft),
  ) => void;
  resetDemoProductDraft: () => void;
  scenes: Scene[];
  functionalTimeline: TimelineSegment[];
  performanceData: PerformanceData | null;
  weakRegions: WeakRegion[];
  hypotheses: Hypothesis[];
  selectedHypothesis: Hypothesis | null;
  interventions: Intervention[];
  selectedIntervention: Intervention | null;
  lockedVariables: LockedVariable[];
  remakeSettings: RemakeSettings | null;
  variants: Variant[];
  selectedVariant: Variant | null;
  experimentConfig: ExperimentConfig | null;
  experimentProgress: ExperimentProgress | null;
  experimentResults: ExperimentResult[];
  winner: ExperimentResult | null;
  learningRecord: LearningRecord | null;
  confidenceMemory: LearningRecord[];
  creativeSettings: CreativeSettings;
  setCreativeSettings: (settings: Partial<CreativeSettings>) => void;
  selectedContentAngle: string | null;
  setSelectedContentAngle: (angleId: string | null) => void;
  selectedScriptId: string | null;
  setSelectedScriptId: (scriptId: string | null) => void;
  approvedScriptId: string | null;
  approvedScriptVersion: number;
  setApprovedScript: (scriptId: string, version?: number) => void;
  selectedTestVariantIds: string[];
  setSelectedTestVariantIds: (variantIds: string[]) => void;
  toggleTestVariantId: (variantId: string) => void;

  // Actions
  loadDemo: () => void;
  resetDemo: () => void;
  setUploadedVideo: (file: File | null) => void;
  setProject: (project: Project) => void;
  setCreativeMetadata: (metadata: CreativeMetadata) => void;
  startAnalysis: () => void;
  completeAnalysis: () => void;
  advanceToTimeline: () => void;
  advanceToAlignment: () => void;
  setScenes: (scenes: Scene[]) => void;
  setFunctionalTimeline: (timeline: TimelineSegment[]) => void;
  setPerformanceData: (data: PerformanceData) => void;
  setWeakRegions: (regions: WeakRegion[]) => void;
  setHypotheses: (hypotheses: Hypothesis[]) => void;
  selectHypothesis: (hypothesis: Hypothesis) => void;
  setInterventions: (interventions: Intervention[]) => void;
  selectIntervention: (intervention: Intervention) => void;
  setLockedVariables: (variables: LockedVariable[]) => void;
  setRemakeSettings: (settings: RemakeSettings) => void;
  generateVariants: () => void;
  selectVariant: (variant: Variant) => void;
  setExperimentConfig: (config: ExperimentConfig) => void;
  startExperiment: () => void;
  fastForwardExperiment: () => void;
  completeExperiment: () => void;
  saveLearning: () => void;
  setPipelineStage: (stage: PipelineStage) => void;
  setCurrentStep: (step: number) => void;
  addConfidenceMemory: (record: LearningRecord) => void;
  projectMode: 'Generation' | 'Optimizer';
  setProjectMode: (mode: 'Generation' | 'Optimizer') => void;
}

const initialState = {
  demoMode: false,
  projectMode: 'Generation' as 'Generation' | 'Optimizer',
  pipelineStage: 'EMPTY' as PipelineStage,
  currentStep: 1,
  uploadedVideo: null,
  project: null,
  creativeMetadata: null,
  productProfile: demoNuviaProductAnalysis,
  demoProductDraft: createEmptyManualForm(true),
  scenes: [],
  functionalTimeline: [],
  performanceData: null,
  weakRegions: [] as WeakRegion[],
  hypotheses: [],
  selectedHypothesis: null,
  interventions: [],
  selectedIntervention: null,
  lockedVariables: [],
  remakeSettings: null,
  variants: [],
  selectedVariant: null,
  experimentConfig: null,
  experimentProgress: null,
  experimentResults: [],
  winner: null,
  learningRecord: null,
  confidenceMemory: [] as LearningRecord[],
  creativeSettings: defaultCreativeSettings,
  selectedContentAngle: 'angle-1',
  selectedScriptId: 'script-1',
  approvedScriptId: 'script-1',
  approvedScriptVersion: 1,
  selectedTestVariantIds: ['var-a', 'var-b'],
};

export const useReCutStore = create<ReCutState>()(
  persist(
    (set, get) => ({
      ...initialState,
      confidenceMemory: demoLearningRecords,

      setProjectMode: (mode) => set({ projectMode: mode }),
      setProductProfile: (profile) => set({ productProfile: profile }),
      setDemoProductDraft: (updater) =>
        set((state) => ({
          demoProductDraft:
            typeof updater === 'function' ? updater(state.demoProductDraft) : updater,
        })),
      resetDemoProductDraft: () => set({ demoProductDraft: createEmptyManualForm(true) }),
      setCreativeSettings: (settings) =>
        set((state) => ({
          creativeSettings: { ...state.creativeSettings, ...settings },
        })),
      setSelectedContentAngle: (angleId) => set({ selectedContentAngle: angleId }),
      setSelectedScriptId: (scriptId) => set({ selectedScriptId: scriptId }),
      setApprovedScript: (scriptId, version = 1) =>
        set({ approvedScriptId: scriptId, approvedScriptVersion: version }),
      setSelectedTestVariantIds: (variantIds) => set({ selectedTestVariantIds: variantIds }),
      toggleTestVariantId: (variantId) =>
        set((state) => {
          const exists = state.selectedTestVariantIds.includes(variantId);
          if (exists) {
            // Keep at least 1 selected
            if (state.selectedTestVariantIds.length <= 1) return state;
            return {
              selectedTestVariantIds: state.selectedTestVariantIds.filter((id) => id !== variantId),
            };
          }
          return {
            selectedTestVariantIds: [...state.selectedTestVariantIds, variantId],
          };
        }),

      loadDemo: () => {
        set({
          demoMode: true,
          pipelineStage: 'PROJECT_READY',
          currentStep: 1,
          project: demoProject,
          creativeMetadata: demoCreativeMetadata,
          productProfile: demoNuviaProductAnalysis,
          demoProductDraft: createEmptyManualForm(true),
          scenes: [],
          functionalTimeline: [],
          performanceData: null,
          weakRegions: [],
          hypotheses: [],
          interventions: [],
          lockedVariables: [],
          remakeSettings: null,
          variants: [],
          selectedVariant: null,
          selectedHypothesis: null,
          selectedIntervention: null,
          experimentConfig: null,
          experimentResults: [],
          experimentProgress: null,
          winner: null,
          learningRecord: null,
        });
      },

      resetDemo: () => {
        set({
          ...initialState,
          confidenceMemory: demoLearningRecords,
        });
      },

      setUploadedVideo: (file) => set({ uploadedVideo: file }),

      setProject: (project) =>
        set({
          project,
          pipelineStage: 'PROJECT_READY',
        }),

      setCreativeMetadata: (metadata) => set({ creativeMetadata: metadata }),

      startAnalysis: () => set({ pipelineStage: 'ANALYZING' }),

      completeAnalysis: () =>
        set({
          pipelineStage: 'DECOMPOSED',
          currentStep: 2,
          scenes: demoScenes,
          functionalTimeline: demoTimelineSegments,
          performanceData: demoPerformanceData,
          weakRegions: demoPerformanceData.weakRegions,
        }),

      advanceToTimeline: () => {
        const current = get().pipelineStage;
        if (stageIndex(current) < stageIndex('TIMELINE_READY')) {
          set({ pipelineStage: 'TIMELINE_READY', currentStep: 3 });
        }
      },

      advanceToAlignment: () => {
        const current = get().pipelineStage;
        if (stageIndex(current) < stageIndex('ALIGNED')) {
          set({ pipelineStage: 'ALIGNED', currentStep: 4 });
        }
      },

      setScenes: (scenes) => set({ scenes }),
      setFunctionalTimeline: (timeline) => set({ functionalTimeline: timeline }),
      setPerformanceData: (data) => set({ performanceData: data }),
      setWeakRegions: (regions) => set({ weakRegions: regions }),

      setHypotheses: (hypotheses) => {
        const current = get().pipelineStage;
        if (stageIndex(current) < stageIndex('HYPOTHESES_READY')) {
          set({ hypotheses, pipelineStage: 'HYPOTHESES_READY' });
        } else {
          set({ hypotheses });
        }
      },

      selectHypothesis: (hypothesis) => set({ selectedHypothesis: hypothesis }),

      setInterventions: (interventions) => set({ interventions }),

      selectIntervention: (intervention) => {
        set({
          selectedIntervention: intervention,
          pipelineStage: 'INTERVENTION_SELECTED',
          currentStep: 5,
          lockedVariables: demoLockedVariables,
          remakeSettings: demoRemakeSettings,
        });
      },

      setLockedVariables: (variables) => set({ lockedVariables: variables }),

      setRemakeSettings: (settings) => set({ remakeSettings: settings }),

      generateVariants: () => {
        set({
          variants: demoVariants,
          pipelineStage: 'VARIANTS_READY',
          currentStep: 6,
        });
      },

      selectVariant: (variant) => set({ selectedVariant: variant }),

      setExperimentConfig: (config) =>
        set({ experimentConfig: config, pipelineStage: 'EXPERIMENT_READY' }),

      startExperiment: () => {
        set({
          pipelineStage: 'EXPERIMENT_RUNNING',
          currentStep: 7,
          experimentConfig: demoExperimentConfig,
          experimentProgress: {
            steps: [
              { label: 'Khởi tạo', status: 'completed' },
              { label: 'Phân phối traffic', status: 'active' },
              { label: 'Thu thập kết quả', status: 'pending' },
              { label: 'Tổng hợp', status: 'pending' },
            ],
            currentStep: 1,
            isRunning: true,
            isCompleted: false,
          },
        });
      },

      fastForwardExperiment: () => {
        const winner = demoExperimentResults.find((r) => r.isWinner) || null;
        set({
          pipelineStage: 'EXPERIMENT_COMPLETED',
          experimentResults: demoExperimentResults,
          winner,
          experimentProgress: {
            steps: [
              { label: 'Khởi tạo', status: 'completed' },
              { label: 'Phân phối traffic', status: 'completed' },
              { label: 'Thu thập kết quả', status: 'completed' },
              { label: 'Tổng hợp', status: 'completed' },
            ],
            currentStep: 4,
            isRunning: false,
            isCompleted: true,
          },
        });
      },

      completeExperiment: () => {
        const winner = demoExperimentResults.find((r) => r.isWinner) || null;
        set({
          pipelineStage: 'EXPERIMENT_COMPLETED',
          experimentResults: demoExperimentResults,
          winner,
          experimentProgress: {
            steps: [
              { label: 'Khởi tạo', status: 'completed' },
              { label: 'Phân phối traffic', status: 'completed' },
              { label: 'Thu thập kết quả', status: 'completed' },
              { label: 'Tổng hợp', status: 'completed' },
            ],
            currentStep: 4,
            isRunning: false,
            isCompleted: true,
          },
        });
      },

      saveLearning: () => {
        const { winner, selectedHypothesis, selectedIntervention, confidenceMemory } = get();
        if (!winner) return;

        // Derive learning from canonical hypothesis, intervention, and outcome
        const control = demoExperimentResults.find((r) => r.variantId === 'control');
        const cpaChange = control
          ? (((winner.cpa - control.cpa) / control.cpa) * 100).toFixed(1)
          : '—';

        const newRecord: LearningRecord = {
          id: 'learn-' + Date.now(),
          pattern: selectedHypothesis?.title || 'Proof preview during Demo',
          context: 'Lumina serum · TikTok · Nữ 20–35 · 33s',
          intervention: selectedIntervention?.label || 'Proof preview timing in Demo region',
          outcome: `CTR mô phỏng ${control?.ctr.toFixed(2).replace('.', ',')}% → ${winner.ctr.toFixed(2).replace('.', ',')}% (+${winner.ctrUplift.toFixed(1).replace('.', ',')}%); CPA ${cpaChange}%`,
          confidence: winner.confidence,
          tests: 1,
          status: 'Đã kiểm chứng',
          createdAt: new Date().toISOString().split('T')[0],
        };

        // Idempotent — don't save if already saved for same experiment
        const alreadySaved = confidenceMemory.some(
          (r) => r.pattern === newRecord.pattern && r.intervention === newRecord.intervention
        );
        if (alreadySaved) return;

        set({
          learningRecord: newRecord,
          confidenceMemory: [newRecord, ...confidenceMemory],
          pipelineStage: 'LEARNING_SAVED',
          currentStep: 8,
        });
      },

      setPipelineStage: (stage) => set({ pipelineStage: stage }),
      setCurrentStep: (step) => set({ currentStep: step }),

      addConfidenceMemory: (record) =>
        set((state) => ({
          confidenceMemory: [record, ...state.confidenceMemory],
        })),
    }),
    {
      name: 'recut-store',
      partialize: (state) => ({
        projectMode: state.projectMode,
        demoMode: state.demoMode,
        pipelineStage: state.pipelineStage,
        currentStep: state.currentStep,
        project: state.project,
        creativeMetadata: state.creativeMetadata,
        productProfile: state.productProfile,
        demoProductDraft: {
          ...state.demoProductDraft,
          customImageUrl: state.demoProductDraft.customImageUrl.startsWith('blob:')
            ? ''
            : state.demoProductDraft.customImageUrl,
          selectedImage: state.demoProductDraft.selectedImage.startsWith('blob:')
            ? createEmptyManualForm(true).selectedImage
            : state.demoProductDraft.selectedImage,
        },
        scenes: state.scenes,
        functionalTimeline: state.functionalTimeline,
        performanceData: state.performanceData,
        weakRegions: state.weakRegions,
        hypotheses: state.hypotheses,
        selectedHypothesis: state.selectedHypothesis,
        interventions: state.interventions,
        selectedIntervention: state.selectedIntervention,
        lockedVariables: state.lockedVariables,
        remakeSettings: state.remakeSettings,
        variants: state.variants,
        selectedVariant: state.selectedVariant,
        experimentConfig: state.experimentConfig,
        experimentResults: state.experimentResults,
        winner: state.winner,
        learningRecord: state.learningRecord,
        confidenceMemory: state.confidenceMemory,
        creativeSettings: state.creativeSettings,
        selectedContentAngle: state.selectedContentAngle,
      }),
    }
  )
);
