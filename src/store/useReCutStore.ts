import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PipelineStage } from '@/types/project';
import type { Project, CreativeMetadata } from '@/types/project';
import type { Scene, TimelineSegment } from '@/types/scene';
import type { PerformanceData } from '@/types/performance';
import type { Hypothesis, Intervention, LockedVariable } from '@/types/hypothesis';
import type { Variant, RemakeSettings } from '@/types/remake';
import type { ExperimentConfig, ExperimentResult, ExperimentProgress } from '@/types/experiment';
import type { LearningRecord } from '@/types/memory';

import { demoProject, demoCreativeMetadata } from '@/data/demoProject';
import { demoScenes, demoTimelineSegments } from '@/data/demoScenes';
import { demoPerformanceData } from '@/data/demoPerformance';
import { demoHypotheses, demoInterventions, demoLockedVariables } from '@/data/demoHypotheses';
import { demoVariants, demoRemakeSettings } from '@/data/demoVariants';
import { demoExperimentConfig, demoExperimentResults } from '@/data/demoExperiment';
import { demoLearningRecords } from '@/data/demoMemory';

interface ReCutState {
  demoMode: boolean;
  pipelineStage: PipelineStage;
  currentStep: number;
  uploadedVideo: File | null;
  project: Project | null;
  creativeMetadata: CreativeMetadata | null;
  scenes: Scene[];
  functionalTimeline: TimelineSegment[];
  performanceData: PerformanceData | null;
  weakRegions: PerformanceData['weakRegions'];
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

  loadDemo: () => void;
  resetDemo: () => void;
  setUploadedVideo: (file: File | null) => void;
  setProject: (project: Project) => void;
  setCreativeMetadata: (metadata: CreativeMetadata) => void;
  startAnalysis: () => void;
  completeAnalysis: () => void;
  setScenes: (scenes: Scene[]) => void;
  setFunctionalTimeline: (timeline: TimelineSegment[]) => void;
  setPerformanceData: (data: PerformanceData) => void;
  setWeakRegions: (regions: PerformanceData['weakRegions']) => void;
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
}

const initialState = {
  demoMode: false,
  pipelineStage: 'EMPTY' as PipelineStage,
  currentStep: 1,
  uploadedVideo: null,
  project: null,
  creativeMetadata: null,
  scenes: [],
  functionalTimeline: [],
  performanceData: null,
  weakRegions: [],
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
};

export const useReCutStore = create<ReCutState>()(
  persist(
    (set, get) => ({
      ...initialState,
      confidenceMemory: demoLearningRecords,

      loadDemo: () => {
        set({
          demoMode: true,
          pipelineStage: 'DECOMPOSED',
          currentStep: 2,
          project: demoProject,
          creativeMetadata: demoCreativeMetadata,
          scenes: demoScenes,
          functionalTimeline: demoTimelineSegments,
          performanceData: demoPerformanceData,
          weakRegions: demoPerformanceData.weakRegions,
          hypotheses: demoHypotheses,
          interventions: demoInterventions,
          lockedVariables: demoLockedVariables,
          remakeSettings: demoRemakeSettings,
          variants: [],
          selectedVariant: null,
          selectedHypothesis: null,
          selectedIntervention: null,
          experimentConfig: demoExperimentConfig,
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

      setScenes: (scenes) => set({ scenes }),
      setFunctionalTimeline: (timeline) => set({ functionalTimeline: timeline }),
      setPerformanceData: (data) => set({ performanceData: data }),
      setWeakRegions: (regions) => set({ weakRegions: regions }),

      setHypotheses: (hypotheses) => set({ hypotheses, pipelineStage: 'HYPOTHESES_READY' }),
      selectHypothesis: (hypothesis) => set({ selectedHypothesis: hypothesis }),

      setInterventions: (interventions) => set({ interventions }),
      selectIntervention: (intervention) =>
        set({
          selectedIntervention: intervention,
          pipelineStage: 'INTERVENTION_SELECTED',
        }),

      setLockedVariables: (variables) => set({ lockedVariables: variables }),

      setRemakeSettings: (settings) => set({ remakeSettings: settings }),

      generateVariants: () => {
        set({
          variants: demoVariants,
          pipelineStage: 'VARIANTS_READY',
        });
      },

      selectVariant: (variant) => set({ selectedVariant: variant }),

      setExperimentConfig: (config) => set({ experimentConfig: config, pipelineStage: 'EXPERIMENT_READY' }),

      startExperiment: () => {
        set({
          pipelineStage: 'EXPERIMENT_RUNNING',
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
        const winner = get().winner;
        if (!winner) return;
        const newRecord: LearningRecord = {
          id: 'learn-' + Date.now(),
          pattern: 'Benefit-first product hook',
          context: 'Skincare · Nữ 20–35 · TikTok',
          intervention: 'Đưa sản phẩm + lợi ích vào 3 giây đầu tiên',
          outcome: `CTR +${winner.ctrUplift.toFixed(1).replace('.', ',')}% · CPA giảm`,
          confidence: winner.confidence,
          tests: 1,
          status: 'Đã kiểm chứng',
          createdAt: new Date().toISOString().split('T')[0],
        };
        set((state) => ({
          learningRecord: newRecord,
          confidenceMemory: [newRecord, ...state.confidenceMemory],
          pipelineStage: 'LEARNING_SAVED',
        }));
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
        demoMode: state.demoMode,
        pipelineStage: state.pipelineStage,
        currentStep: state.currentStep,
        project: state.project,
        creativeMetadata: state.creativeMetadata,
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
      }),
    }
  )
);
