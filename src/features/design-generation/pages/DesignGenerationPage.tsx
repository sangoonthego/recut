import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  deriveCampaignTitle,
  deriveGenerationProgress,
  planSemanticAssets,
  validateProductStep,
} from '../model/planner';
import { getCreativeThemeById } from '../model/theme-registry';
import type { DesignStep } from '../model/types';
import { useDesignLiveController } from '../hooks/use-design-live-controller';
import { getExportableAssets } from '../services/export-service';
import { normalizeRequestedWireRoles, type RequestedWireRole } from '../services/live/workflow-actions';
import { useAuth } from '@/app/providers/AppProviders';
import { StudioContext, useStudio as useDesignGenerationStore } from '../store/studio-context';
import { createLiveStudio } from '../store/useDesignGenerationStore';
import { clearPersistedLiveDesignIds, isCampaignWorkspaceEnabled, isDesignBackendMode, isSafeServerId } from '../services/live/mode-config';
import { isRunning } from '../hooks/use-design-generation-job';
import { LiveFactReview } from '../ui/LiveFactReview';
import { Button } from '@/components/ui/button';
import { ArtDirectionStep } from '../ui/ArtDirectionStep';
import { AdaptiveCampaignExecutionView } from '../ui/AdaptiveCampaignExecutionView';
import { CampaignProductionStep } from '../ui/CampaignProductionStep';
import { DesignWorkspaceShell } from '../ui/DesignWorkspaceShell';
import {
  LiveDeliveryStatusBar,
} from '../ui/LiveBackendBanners';
import { ProductReferenceStep } from '../ui/ProductReferenceStep';
import { DedicatedAnalysisView } from '../ui/scanner/DedicatedAnalysisView';
import { CampaignWorkspacePage } from './CampaignWorkspacePage';

const VALID_STEPS: readonly DesignStep[] = ['product', 'direction', 'campaign'];

function isValidStep(value: string | undefined): value is DesignStep {
  return Boolean(value && VALID_STEPS.includes(value as DesignStep));
}

export function DesignGenerationPage() {
  const { subject } = useAuth();
  const [params] = useSearchParams();
  const [session, setSession] = useState(0);
  const navigate = useNavigate();
  const { step } = useParams<{ step?: string }>();
  if (isCampaignWorkspaceEnabled() && !step) return <CampaignWorkspacePage />;
  if (!isDesignBackendMode()) return <Studio subject="demo" projectId={null} generationId={null} />;
  const projectId = params.get('projectId');
  const generationId = params.get('generationId');
  if (!subject) return null;
  if ((projectId !== null && !isSafeServerId(projectId)) ||
      (generationId !== null && (!projectId || !isSafeServerId(generationId)))) {
    return <p role="alert">Liên kết chiến dịch không hợp lệ.</p>;
  }
  const startNew = () => {
    if (isCampaignWorkspaceEnabled()) {
      navigate('/app/design-generation');
      return;
    }
    clearPersistedLiveDesignIds(subject);
    setSession(n => n + 1);
    navigate('/app/design-generation/product', { replace: true });
  };
  return <LiveWorkspace key={JSON.stringify([subject, projectId, generationId, session])} startNew={startNew}
    subject={subject} projectId={projectId} generationId={generationId} />;
}

type StudioProps = { startNew?: () => void; subject: string; projectId: string | null; generationId: string | null };

function LiveWorkspace(props: StudioProps) {
  const [store] = useState(createLiveStudio);
  return <StudioContext.Provider value={store}><Studio {...props} /></StudioContext.Provider>;
}

function Studio({ startNew, subject, projectId, generationId }: StudioProps) {
  const navigate = useNavigate();
  const { step } = useParams<{ step?: string }>();

  const customCampaignTitle = useDesignGenerationStore((s) => s.customCampaignTitle);
  const product = useDesignGenerationStore((s) => s.product);
  const references = useDesignGenerationStore((s) => s.references);
  const selectedThemeId = useDesignGenerationStore((s) => s.selectedThemeId);
  const snapshot = useDesignGenerationStore((s) => s.snapshot);
  const assets = useDesignGenerationStore((s) => s.assets);
  const spec = useDesignGenerationStore((s) => s.spec);

  const confirmProductProfile = useDesignGenerationStore((s) => s.confirmProductProfile);
  const startCampaignGeneration = useDesignGenerationStore((s) => s.startCampaignGeneration);

  const [showProductValidation, setShowProductValidation] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [planDialogOpen, setPlanDialogOpen] = useState(false);
  const [dismissedFailedJobId, setDismissedFailedJobId] = useState<string | null>(null);
  const [syncAnalysisFailure, setSyncAnalysisFailure] = useState<string | null>(null);
  const lastFocusedAnalysisId = useRef<string | null>(null);

  const planned = useMemo(() => planSemanticAssets(spec, references), [spec, references]);
  const requestedWireRoles: RequestedWireRole[] = useMemo(() => {
    const raw = planned.plannedAssets.map((item) =>
      item.roleId === 'alternate-hero' ? 'packaging' : item.roleId,
    );
    return normalizeRequestedWireRoles(raw);
  }, [planned.plannedAssets]);

  const live = useDesignLiveController({
    product,
    selectedThemeId,
    imageCount: spec.imageCount,
    aspectRatio: spec.aspectRatio,
    humanPresence: spec.humanPresence,
    creativeBrief: spec.creativeBrief,
    requestedRoles: requestedWireRoles,
    customTitle: customCampaignTitle,
    subject, projectId, generationId, step, includeContent: spec.includeMarketingContent,
  });

  const productValidation = useMemo(() => {
    const base = validateProductStep(product, references);
    if (live.isBackendMode && references.length === 0 && live.pendingUploads.length > 0) {
      const { references: _removed, ...restErrors } = base.errors;
      void _removed;
      return { canContinue: Object.keys(restErrors).length === 0, errors: restErrors };
    }
    return base;
  }, [product, references, live.isBackendMode, live.pendingUploads.length]);
  const activeDraftTheme = useMemo(() => getCreativeThemeById(selectedThemeId), [selectedThemeId]);

  const canAccessDirection = live.isBackendMode
    ? live.ready
    : productValidation.canContinue;

  const adaptivePlan = live.adaptivePlan;
  const hasAdaptivePlan = Boolean(
    adaptivePlan
    && adaptivePlan.status !== 'NOT_PLANNED'
    && adaptivePlan.status !== 'PLAN_FAILED'
    && adaptivePlan.imagePlans.length > 0,
  );
  const isAdaptivePlanStale = Boolean(
    hasAdaptivePlan && (adaptivePlan?.compatibilityStatus === 'STALE' || live.adaptiveDirty),
  );
  const isAdaptivePlanReview = Boolean(
    hasAdaptivePlan && adaptivePlan?.status === 'PLAN_REVIEW' && !isAdaptivePlanStale,
  );
  const isAdaptivePlanConfirmed = Boolean(
    hasAdaptivePlan && adaptivePlan?.status === 'PLAN_CONFIRMED' && !isAdaptivePlanStale,
  );

  const activeSnapshot = live.isBackendMode ? live.liveSnapshot : snapshot;
  const hasCampaign = live.isBackendMode
    ? Boolean(live.ids.activeGenerationId || live.campaign?.generation)
    : Boolean(snapshot && assets.length > 0);
  const canAccessCampaign = live.isBackendMode
    ? live.isHydrating || hasCampaign || isAdaptivePlanConfirmed || Boolean(live.adaptiveExecution)
    : canAccessDirection && hasCampaign;

  const mockProgress = useMemo(() => deriveGenerationProgress(assets), [assets]);
  const progress = live.isBackendMode ? live.liveProgress : mockProgress;
  const exportableAssets = useMemo(
    () => (live.isBackendMode ? [] : getExportableAssets(assets)),
    [assets, live.isBackendMode],
  );

  const isGenerating = live.isBackendMode
    ? live.active || live.busy || live.syncing
    : progress.status === 'generating' || progress.status === 'queued';

  useEffect(() => {
    if (productValidation.canContinue && showProductValidation) {
      setShowProductValidation(false);
    }
  }, [productValidation.canContinue, showProductValidation]);

  // Smoothly scroll and focus review when a fresh Product Understanding result arrives (STATE B -> STATE C).
  useEffect(() => {
    const analysisId = live.analysis?.id ?? null;
    if (!live.isBackendMode || !analysisId || live.ready || lastFocusedAnalysisId.current === analysisId) {
      return;
    }
    lastFocusedAnalysisId.current = analysisId;
    setDismissedFailedJobId(null);
    setSyncAnalysisFailure(null);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    const reviewEl = typeof document !== 'undefined'
      ? document.querySelector<HTMLElement>('[data-testid="design-fact-review"]')
      : null;
    if (reviewEl && typeof reviewEl.scrollIntoView === 'function') {
      reviewEl.scrollIntoView({ block: 'start', behavior: 'auto' });
    }
  }, [live.isBackendMode, live.analysis?.id, live.ready]);

  if (live.isBackendMode && live.isHydrating && !live.campaign) {
    return <p className="p-6" role="status">Đang tải chiến dịch…</p>;
  }
  if (live.isBackendMode && live.approvedProfileLoading) {
    return <p className="p-6" role="status">Đang tải hồ sơ đã xác nhận…</p>;
  }
  if (live.isBackendMode && live.approvedProfileUnavailable) {
    return <div className="space-y-3 p-6" role="alert">
      <p>Không thể tải hồ sơ đã xác nhận.</p>
      <Button onClick={() => void live.reload()}>Tải lại</Button>
    </div>;
  }
  if (live.isBackendMode && live.ids.projectId && !live.campaign && live.liveError) {
    return <div className="space-y-3 p-6" role="alert">{live.liveError}
      <Button onClick={() => void live.reload()}>Tải lại</Button>
      <Button variant="outline" onClick={startNew}>Bắt đầu chiến dịch khác</Button></div>;
  }
  if (!step || !isValidStep(step)) {
    return <Navigate to={live.link('product')} replace />;
  }
  if (step === 'direction' && !canAccessDirection) {
    return <Navigate to={live.link('product')} replace />;
  }
  if (step === 'campaign' && !canAccessCampaign) {
    return (
      <Navigate
        to={live.link(canAccessDirection ? 'direction' : 'product')}
        replace
      />
    );
  }

  const activeStep: DesignStep = step;
  const displayCampaignName =
    activeStep === 'campaign' && activeSnapshot
      ? activeSnapshot.campaignName
      : deriveCampaignTitle(product, activeDraftTheme, customCampaignTitle);

  const handleNavigateStep = (target: DesignStep) => {
    if (live.isBackendMode && live.busy) return;
    if (target === 'direction' && !canAccessDirection) {
      setShowProductValidation(true);
      toast.error('Vui lòng hoàn thiện thông tin sản phẩm và giữ ít nhất một hình ảnh sản phẩm trước khi tiếp tục.');
      return;
    }
    if (target === 'campaign' && !canAccessCampaign) {
      toast('Hãy tạo bộ ảnh quảng cáo từ bước Phong cách trước.');
      return;
    }
    navigate(live.link(target));
  };

  const retryableAnalysis = live.analysisJob?.state === 'FAILED_RETRYABLE'
    && live.analysisJob.id === live.campaign?.analysisJobId
    && live.analysisJob.error?.retryable !== false && !live.onHold && live.canRetrySavedAnalysis
    && !live.analysis && !live.ready ? live.analysisJob : null;
  const runProductAnalysis = () => {
    if (live.isAnalysisJobLoading || isRunning(live.analysisJob)) return;
    setDismissedFailedJobId(null);
    setSyncAnalysisFailure(null);
    if (retryableAnalysis) {
      void live.changeJob(retryableAnalysis, true);
    } else {
      void live.analyze().then((outcome) => {
        if (outcome === undefined) {
          setSyncAnalysisFailure('Chưa thể gửi yêu cầu phân tích sản phẩm lúc này.');
        }
      });
    }
  };

  const handleContinueFromProduct = () => {
    if (!productValidation.canContinue) {
      setShowProductValidation(true);
      toast.error('Vui lòng hoàn thiện thông tin sản phẩm trước khi tiếp tục.');
      return;
    }
    if (!live.isBackendMode) {
      confirmProductProfile();
      navigate('/app/design-generation/direction');
      return;
    }
    if (live.ready) navigate(live.link('direction'));
    else if (!live.analysis) runProductAnalysis();
    else void live.confirm().then(ok => { if (ok) navigate(live.link('direction')); });
  };

  const handlePrimaryAction = () => {
    if (activeStep === 'product') {
      handleContinueFromProduct();
      return;
    }
    if (activeStep === 'direction') {
      if (isGenerating || live.adaptivePlanning) return;
      if (live.isBackendMode) {
        if (isAdaptivePlanConfirmed) {
          navigate(live.link('campaign'));
          return;
        }
        if (isAdaptivePlanReview) {
          setPlanDialogOpen(true);
          return;
        }
        void live.runAdaptivePlanning().then((planned) => {
          if (planned) {
            toast.success(`Đã lập kế hoạch cho ${planned.imagePlans.length} ảnh quảng cáo.`);
          }
        });
        return;
      }
      const started = startCampaignGeneration();
      if (!started) {
        toast.error('Không thể bắt đầu tạo ảnh. Vui lòng kiểm tra lại thông tin sản phẩm.');
        return;
      }
      navigate('/app/design-generation/campaign');
      return;
    }
    live.delivery?.clearManifest();
    setExportDialogOpen(true);
  };

  const plannedCount = planned.plannedAssets.length;
  const primaryActionLabel =
    activeStep === 'product'
      ? 'Tiếp tục chọn phong cách'
      : activeStep === 'direction'
        ? live.isBackendMode
          ? live.adaptivePlanning
            ? 'Đang lập kế hoạch...'
            : live.adaptiveSaving
              ? 'Đang lưu cấu hình...'
              : isAdaptivePlanConfirmed
                ? 'Tiếp tục tạo ảnh'
                : isAdaptivePlanReview
                  ? 'Xem và xác nhận kế hoạch'
                  : isAdaptivePlanStale
                    ? 'Tạo lại kế hoạch'
                    : `Tạo kế hoạch cho ${spec.imageCount} ảnh`
          : isGenerating
            ? 'Đang tạo ảnh…'
            : `Tạo ${plannedCount} ảnh quảng cáo`
        : exportableAssets.length > 0
          ? `Xuất chiến dịch (${exportableAssets.length})`
          : 'Xuất chiến dịch';

  const primaryActionDisabled =
    activeStep === 'direction'
      ? live.isBackendMode
        ? isAdaptivePlanConfirmed
          ? false
          : isAdaptivePlanReview
            ? false
            : !live.canSaveAdaptiveConfiguration || live.adaptiveSaving || live.adaptivePlanning
        : !canAccessDirection || isGenerating
      : activeStep === 'campaign'
        ? live.isBackendMode ? !live.delivery?.canExport || live.busy : exportableAssets.length === 0 && !spec.includeMarketingContent
        : false;

  const isAnalysisActive = live.isBackendMode && (live.submittingAnalysis || isRunning(live.analysisJob));
  const failedAnalysisJob =
    live.isBackendMode
    && !isAnalysisActive
    && !live.analysis
    && !live.ready
    && live.analysisJob
    && (live.analysisJob.state === 'FAILED_RETRYABLE' || live.analysisJob.state === 'FAILED_FINAL')
    && live.analysisJob.id !== dismissedFailedJobId
      ? live.analysisJob
      : null;
  const showDedicatedAnalysisView =
    activeStep === 'product'
    && live.isBackendMode
    && (isAnalysisActive || Boolean(failedAnalysisJob) || (Boolean(syncAnalysisFailure) && !live.analysis && !live.ready));

  return (
    <DesignWorkspaceShell
      activeStep={activeStep}
      campaignName={displayCampaignName}
      backToWorkspaceHref={live.isBackendMode && isCampaignWorkspaceEnabled() ? '/app/design-generation' : null}
      onBackToWorkspace={live.isBackendMode && !isCampaignWorkspaceEnabled() ? startNew : undefined}
      backToWorkspaceLabel={isCampaignWorkspaceEnabled() ? 'Về danh sách chiến dịch' : 'Khởi tạo chiến dịch mới'}
      canAccessDirection={canAccessDirection}
      canAccessCampaign={canAccessCampaign}
      productCompleted={live.isBackendMode ? live.ready : product.confirmed && canAccessDirection}
      directionCompleted={hasCampaign}
      campaignCompleted={live.isBackendMode ? live.delivery?.delivery.outcome === 'COMPLETED' : progress.status === 'completed'}
      showHeaderPrimaryAction={
        activeStep === 'direction'
        || (activeStep === 'campaign' && (!live.isBackendMode || (!live.adaptiveExecution && !isAdaptivePlanConfirmed)))
      }
      primaryActionLabel={primaryActionLabel}
      primaryActionDisabled={primaryActionDisabled}
      primaryActionLoading={activeStep === 'direction' && (isGenerating || live.adaptivePlanning)}
      onPrimaryAction={handlePrimaryAction}
      onNavigateStep={handleNavigateStep}
    >
      {live.isBackendMode && live.onHold && <div role="alert" className="border-b border-border p-3 text-sm">
        Chưa xác minh được kết quả. Vui lòng liên hệ người vận hành trước khi tạo lại.
      </div>}
      {live.isBackendMode && live.isPollingError && <div role="status" className="p-3 text-sm">
        Chưa thể cập nhật tiến độ. <Button size="sm" variant="outline" onClick={() => void live.reload()}>Kiểm tra lại</Button>
      </div>}
      {live.isBackendMode && (live.conflict || live.liveError || Object.values(live.states).some(image => image.error)) && (
        <div className="sticky top-0 z-30 flex flex-wrap items-center gap-2 border-b border-destructive/40 bg-card/95 p-3 text-sm text-destructive backdrop-blur" role="alert">
          {live.liveError ?? 'Có ảnh chưa tải được.'}
          <Button variant="outline" size="sm" onClick={() => { void live.reload(); live.dismiss(); }}>
            {live.conflict ? 'Tiếp tục với lựa chọn của tôi' : 'Tải lại'}
          </Button>
        </div>
      )}
      {activeStep === 'product' && showDedicatedAnalysisView && (
        <DedicatedAnalysisView
          mode={isAnalysisActive ? 'active' : 'failed'}
          productName={product.name}
          productBrand={product.brand}
          references={references}
          job={isAnalysisActive ? live.analysisJob : failedAnalysisJob}
          isPollingError={live.isPollingError}
          busy={live.busy}
          errorMessage={live.liveError ?? syncAnalysisFailure}
          showWorkspaceLink={false}
          onCancel={
            isAnalysisActive && live.analysisJob && (live.analysisJob.state === 'QUEUED' || live.analysisJob.state === 'RUNNING')
              ? () => void live.changeJob(live.analysisJob!, false)
              : undefined
          }
          onRetry={runProductAnalysis}
          onEditInput={() => {
            if (failedAnalysisJob) setDismissedFailedJobId(failedAnalysisJob.id);
            setSyncAnalysisFailure(null);
            live.dismiss();
          }}
        />
      )}
      {activeStep === 'product' && !showDedicatedAnalysisView && (
        <ProductReferenceStep
          showValidationErrors={showProductValidation}
          onContinueToDirection={handleContinueFromProduct}
          liveMode={
            live.isBackendMode
              ? {
                  isBackendMode: true,
                  busy: live.busy || isRunning(live.analysisJob) || live.onHold || live.isAnalysisJobLoading,
                  onAnalyze: runProductAnalysis,
                  analyzeLabel: retryableAnalysis ? 'Thử lại phân tích' : undefined,
                  onReviseProfile: live.reviseProfile,
                  onApplyChangesAndReanalyze: live.applyChangesAndReanalyze,
                  onDismissReanalysisRequirement: live.clearReanalysisRequirement,
                  onDismissRevisionSuccess: live.clearRevisionSuccessMessage,
                  revisionSuccessMessage: live.revisionSuccessMessage,
                  reanalysisRequirement: live.reanalysisRequirement,
                  onEdit: live.markEdited,
                  changeReference: live.changeReference,
                  needsReview: Boolean(live.analysis),
                  reviewIncomplete: !!live.analysis && (live.decisions.length !== live.analysis.facts.length
                    || live.decisions.some(d => d.action === 'CORRECT' && !d.value.trim())),
                  confirmed: live.ready,
                  confirmedProfileMeta: live.confirmedProfileMeta,
                  hasError: Boolean(
                    live.liveError
                    || live.analysisJob?.state === 'FAILED_RETRYABLE'
                    || live.analysisJob?.state === 'FAILED_FINAL',
                  ),
                  editedSinceConfirm: Boolean(live.edited && live.campaign?.draft.profile),
                  actionLabel: live.ready ? 'Tiếp tục chọn phong cách' : live.analysis ? 'Xác nhận và tiếp tục'
                    : retryableAnalysis ? 'Thử lại phân tích' : 'Phân tích sản phẩm',
                  review: <>
                    {live.analysisJob && <JobActions live={live} analysis />}
                    {live.analysis && live.campaign && <LiveFactReview analysis={live.analysis}
                      intelligence={live.productIntelligence} busy={live.busy}
                      decisions={live.decisions} change={live.setDecisions} references={live.campaign.references}
                      mediaStates={live.states} userProduct={product} />}
                  </>,
                  onUploadFiles: live.uploadFiles,
                  uploadingCount: live.uploadingCount,
                  uploadErrors: live.uploadErrors,
                  pendingUploads: live.pendingUploads,
                  onRemovePendingUpload: live.removePendingUpload,
                  onRetryPendingUpload: live.retryPendingUpload,
                  queuedUploads: isCampaignWorkspaceEnabled(),
                }
              : undefined
          }
        />
      )}
      {activeStep === 'direction' && (
        <ArtDirectionStep
          onBackToProduct={() => navigate(live.link('product'))}
          liveMode={
            live.isBackendMode
              ? {
                  isBackendMode: true,
                  adaptiveConfig: live.adaptiveConfig,
                  adaptiveLoading: live.adaptiveLoading,
                  adaptiveSaving: live.adaptiveSaving,
                  adaptiveDirty: live.adaptiveDirty,
                  canSaveAdaptiveConfiguration: live.canSaveAdaptiveConfiguration,
                  approvedProfileVersion: live.campaign?.draft.profile?.version ?? null,
                  hasApprovedProfile: Boolean(
                    live.campaign?.draft.state === 'READY' && live.campaign.draft.profile?.id,
                  ),
                  activeJobRunning: live.active,
                  onSaveConfiguration: () => {
                    void live.saveAdaptiveConfiguration(false).then((saved) => {
                      if (saved) toast.success('Đã lưu cấu hình chiến dịch.');
                    });
                  },
                  onCreateCampaignPlan: () => {
                    void live.runAdaptivePlanning().then((planned) => {
                      if (planned) {
                        toast.success(`Đã lập kế hoạch cho ${planned.imagePlans.length} ảnh quảng cáo.`);
                      }
                    });
                  },
                  adaptivePlan: live.adaptivePlan,
                  adaptivePlanning: live.adaptivePlanning,
                  adaptivePlanConfirming: live.adaptivePlanConfirming,
                  planDialogOpen,
                  onPlanDialogOpenChange: setPlanDialogOpen,
                  onRunAdaptivePlanner: () => {
                    void live.runAdaptivePlanning().then((planned) => {
                      if (planned) {
                        toast.success(`Đã lập kế hoạch cho ${planned.imagePlans.length} ảnh quảng cáo.`);
                      }
                    });
                  },
                  onConfirmAdaptivePlan: () => {
                    void live.confirmAdaptivePlan().then((confirmed) => {
                      if (confirmed) {
                        toast.success('Đã xác nhận kế hoạch chiến dịch cho Bước 3.');
                      }
                    });
                  },
                }
              : undefined
          }
        />
      )}
      {activeStep === 'campaign' && live.isBackendMode && (Boolean(live.adaptiveExecution) || isAdaptivePlanConfirmed) && (
        <AdaptiveCampaignExecutionView
          campaignTitle={displayCampaignName}
          product={product}
          plan={live.adaptivePlan}
          execution={live.adaptiveExecution}
          artifactStates={live.states}
          submitting={live.adaptiveGenerating}
          busy={live.busy || live.active || live.onHold}
          cancelling={live.busy || live.job?.state === 'CANCEL_PENDING'}
          error={live.liveError}
          onGenerate={() => {
            void live.startAdaptiveGeneration().then((accepted) => {
              if (accepted) {
                if (accepted.generationId) {
                  navigate(live.link('campaign', accepted.generationId), { replace: true });
                }
                toast.success('Đã gửi yêu cầu tạo bộ ảnh quảng cáo.');
              }
            });
          }}
          onRetryItem={(slotId) => {
            void live.retryAdaptiveImage(slotId).then((accepted) => {
              if (accepted) {
                toast.success('Đang thử lại ảnh vừa chọn.');
              }
            });
          }}
          onRefineItem={(slotId, payload) =>
            live.refineAdaptiveImage(slotId, payload).then((accepted) => {
              if (accepted) {
                toast.success('Đã gửi yêu cầu tạo phiên bản mới cho ảnh này.');
              }
              return Boolean(accepted);
            })
          }
          onSelectVersion={(slotId, assetVersionId, decision) =>
            live.selectAdaptiveImageVersion(slotId, assetVersionId, decision).then((updated) => {
              if (updated) {
                toast.success(
                  decision === 'USE_VERSION'
                    ? 'Đã chọn sử dụng phiên bản mới.'
                    : 'Đã giữ lại ảnh hiện tại.',
                );
              }
              return Boolean(updated);
            })
          }
          onCancelJob={() => void live.cancelActiveJob()}
          onBackToDirection={() => navigate(live.link('direction'))}
          contentHistory={live.contentHistory}
          contentGenerating={live.contentGenerating}
          contentSaving={live.contentSaving}
          contentError={live.contentError}
          approvingSlotId={live.approvingSlotId}
          exportingKey={live.exportingKey}
          onGenerateContent={(rewriteIntent, instruction) =>
            live.generateAdaptiveContent(rewriteIntent, instruction).then((ok) => {
              if (ok) {
                toast.success('Đã gửi yêu cầu tạo nội dung bài đăng bằng AI.');
              }
              return ok;
            })
          }
          onSaveContent={(fields) =>
            live.saveAdaptiveContent(fields).then((ok) => {
              if (ok) {
                toast.success('Đã lưu phiên bản nội dung mới.');
              }
              return ok;
            })
          }
          onSelectContentVersion={(contentVersionId) =>
            live.selectAdaptiveContentVersion(contentVersionId).then((ok) => {
              if (ok) {
                toast.success('Đã khôi phục phiên bản nội dung đã chọn.');
              }
              return ok;
            })
          }
          onApproveImage={(slotId, assetVersionId) =>
            live.approveAdaptiveAssetVersion(slotId, assetVersionId).then((ok) => {
              if (ok) {
                toast.success('Đã duyệt ảnh để sẵn sàng xuất.');
              }
              return ok;
            })
          }
          onExportImage={(assetVersionId, artifact) =>
            live.exportAdaptiveImage(assetVersionId, artifact).then((ok) => {
              if (ok) {
                toast.success('Đã xác minh và tải xuống tệp ảnh.');
              }
              return ok;
            })
          }
          onExportAllApprovedImages={(entries) =>
            live.exportAllApprovedAdaptiveImages(entries).then((ok) => {
              if (ok) {
                toast.success(`Đã xác minh và tải xuống ${entries.length} ảnh đã duyệt.`);
              }
              return ok;
            })
          }
          onExportContentTxt={(contentVersionId) =>
            live.exportAdaptiveContentTxt(contentVersionId).then((ok) => {
              if (ok) {
                toast.success('Đã xuất tệp nội dung quảng cáo (.txt).');
              }
              return ok;
            })
          }
        />
      )}
      {activeStep === 'campaign' && (!live.isBackendMode || (!live.adaptiveExecution && !isAdaptivePlanConfirmed)) && (
        <CampaignProductionStep
          key={activeSnapshot?.snapshotId}
          exportDialogOpen={exportDialogOpen}
          onExportDialogOpenChange={setExportDialogOpen}
          onBackToDirection={() => navigate(live.link('direction'))}
          liveMode={
            live.isBackendMode
              ? {
                  isBackendMode: true,
                  liveAssets: live.liveAssets,
                  actions: live.delivery,
                  states: live.states,
                  busy: live.busy || live.active || live.onHold,
                  error: live.liveError,
                  liveSnapshot: live.liveSnapshot,
                  liveProgress: live.liveProgress,
                  cancelling: live.busy || live.job?.state === 'CANCEL_PENDING',
                  onCancelLiveJob: () => void live.cancelActiveJob(),
                  liveBanner: (
                    <><JobActions live={live} /><LiveDeliveryStatusBar
                      outcome={live.campaign?.generation?.outcome}
                      job={live.job}
                      progress={live.liveProgress}
                      isSimulated={live.job?.simulated ?? false}
                      isPollingError={live.isPollingError}
                      cancelling={live.busy}
                      liveError={null}
                      onCancel={() => void live.cancelActiveJob()}
                    /></>
                  ),
                }
              : undefined
          }
        />
      )}
    </DesignWorkspaceShell>
  );
}

function JobActions({ live, analysis = false }: { live: ReturnType<typeof useDesignLiveController>; analysis?: boolean }) {
  const job = analysis ? live.analysisJob : live.job;
  if (!job) return null;
  // Active analysis lifecycle (status, elapsed time, cancel, simulated notice) is rendered by VisualIntelligenceScanner.
  if (analysis && isRunning(job)) return null;
  const hold = job.error?.code === 'DESIGN_WORKER_OUTCOME_UNKNOWN';
  const failed = job.state === 'FAILED_RETRYABLE' || job.state === 'FAILED_FINAL';
  const showSimulatedNotice = analysis && job.simulated;
  if (!failed && !showSimulatedNotice) return null;
  return <div className="space-y-2 rounded-lg border border-border/80 bg-card/80 p-3 text-sm" role="status">
    {showSimulatedNotice && <p className="text-xs text-muted-foreground">Đang dùng chế độ phân tích mô phỏng.</p>}
    {failed && (
      <p className="text-xs text-destructive">
        {hold
          ? 'Chưa xác định được kết quả xử lý. Dữ liệu dự án vẫn an toàn — hãy liên hệ người vận hành kiểm tra trước khi tạo lại.'
          : analysis
            ? job.state === 'FAILED_RETRYABLE'
              ? 'Phân tích chưa hoàn tất. Ảnh và thông tin sản phẩm đã lưu vẫn được giữ.'
              : 'Phân tích không hoàn tất và tác vụ này đã kết thúc. Hãy kiểm tra thông tin và ảnh trước khi phân tích lại.'
            : 'Quá trình tạo bộ ảnh chưa hoàn tất. Thông tin sản phẩm và cài đặt phong cách vẫn được lưu.'}
      </p>
    )}
    {!analysis && job.state === 'FAILED_RETRYABLE' && !hold && job.error?.retryable !== false && (
      <Button size="sm" variant="outline" disabled={live.busy} onClick={() => void live.changeJob(job, true)}>Thử lại tác vụ</Button>
    )}
  </div>;
}
