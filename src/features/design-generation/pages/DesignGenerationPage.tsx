import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  deriveCampaignTitle,
  deriveGenerationProgress,
  planSemanticAssets,
  validateProductStep,
} from '../model/planner';
import { getCreativeThemeById } from '../model/theme-registry';
import type { DesignStep, SemanticAssetRoleId } from '../model/types';
import { useDesignLiveController } from '../hooks/use-design-live-controller';
import { getExportableAssets } from '../services/export-service';
import { normalizeRequestedWireRoles, type RequestedWireRole } from '../services/live/workflow-actions';
import { useDesignGenerationStore } from '../store/useDesignGenerationStore';
import { ArtDirectionStep } from '../ui/ArtDirectionStep';
import { CampaignProductionStep } from '../ui/CampaignProductionStep';
import { DesignWorkspaceShell } from '../ui/DesignWorkspaceShell';
import {
  LiveDeliveryStatusBar,
  LiveDirectionEligibilityPanel,
  LiveProductStatusBar,
} from '../ui/LiveBackendBanners';
import { ProductReferenceStep } from '../ui/ProductReferenceStep';

const VALID_STEPS: readonly DesignStep[] = ['product', 'direction', 'campaign'];
const ELIGIBLE_ONE_ROLE: SemanticAssetRoleId[] = ['hero'];
const ELIGIBLE_THREE_ROLES: SemanticAssetRoleId[] = ['hero', 'lifestyle', 'artistic'];
const ELIGIBLE_FOUR_ROLES: SemanticAssetRoleId[] = ['hero', 'packaging', 'lifestyle', 'artistic'];

function isValidStep(value: string | undefined): value is DesignStep {
  return Boolean(value && VALID_STEPS.includes(value as DesignStep));
}

export function DesignGenerationPage() {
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
  const replaceServerReferences = useDesignGenerationStore((s) => s.replaceServerReferences);
  const setCustomAssetRoles = useDesignGenerationStore((s) => s.setCustomAssetRoles);
  const setIncludeMarketingContent = useDesignGenerationStore((s) => s.setIncludeMarketingContent);

  const [showProductValidation, setShowProductValidation] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);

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
    requestedRoles: requestedWireRoles,
    customTitle: customCampaignTitle,
    onServerMediaSynced: replaceServerReferences,
  });

  // In backend mode, clear seeded demo-only references and disable deferred marketing copy on entry.
  const backendInitRef = useRef(false);
  useEffect(() => {
    if (!live.isBackendMode || backendInitRef.current) return;
    backendInitRef.current = true;
    if (references.length > 0 && references.every((r) => r.source === 'demo') && !live.ids.projectId) {
      replaceServerReferences([]);
    }
    if (spec.includeMarketingContent) {
      setIncludeMarketingContent(false);
    }
  }, [live.isBackendMode, live.ids.projectId, references, spec.includeMarketingContent, replaceServerReferences, setIncludeMarketingContent]);

  // Keep backend draft theme & requested roles synchronized while editing Step 02.
  const { syncDirection } = live;
  const lastSyncedDirRef = useRef<string | null>(null);
  useEffect(() => {
    if (!live.isBackendMode || step !== 'direction' || !live.campaign) return;
    const serverSig = `${live.campaign.draft.settings.themeId}:${live.campaign.draft.settings.requestedRoles.join(',')}`;
    const desiredSig = `${selectedThemeId}:${requestedWireRoles.join(',')}`;
    if (desiredSig === serverSig || desiredSig === lastSyncedDirRef.current) return;
    lastSyncedDirRef.current = desiredSig;
    void syncDirection(selectedThemeId, requestedWireRoles);
  }, [live.isBackendMode, step, live.campaign, selectedThemeId, requestedWireRoles, syncDirection]);

  const productValidation = useMemo(
    () => validateProductStep(product, references),
    [product, references],
  );
  const activeDraftTheme = useMemo(() => getCreativeThemeById(selectedThemeId), [selectedThemeId]);

  const hasUploadedRef = references.some((r) => r.source === 'upload');
  const canAccessDirection = live.isBackendMode
    ? live.isHydrating || Boolean(live.campaign?.draft.primaryMediaId) || (productValidation.canContinue && hasUploadedRef)
    : productValidation.canContinue;

  const activeSnapshot = live.isBackendMode ? live.liveSnapshot : snapshot;
  const activeAssets = live.isBackendMode ? live.liveAssets : assets;
  const hasCampaign = live.isBackendMode
    ? Boolean(live.ids.activeJobId || live.campaign?.generation || activeAssets.length > 0)
    : Boolean(snapshot && assets.length > 0);
  const canAccessCampaign = live.isBackendMode
    ? live.isHydrating || hasCampaign
    : canAccessDirection && hasCampaign;

  const mockProgress = useMemo(() => deriveGenerationProgress(assets), [assets]);
  const progress = live.isBackendMode ? live.liveProgress : mockProgress;
  const exportableAssets = useMemo(
    () => (live.isBackendMode ? [] : getExportableAssets(assets)),
    [assets, live.isBackendMode],
  );

  const isGenerating = live.isBackendMode
    ? live.submitting || progress.status === 'generating' || progress.status === 'queued'
    : progress.status === 'generating' || progress.status === 'queued';

  useEffect(() => {
    if (productValidation.canContinue && showProductValidation) {
      setShowProductValidation(false);
    }
  }, [productValidation.canContinue, showProductValidation]);

  if (!step || !isValidStep(step)) {
    return <Navigate to="/app/design-generation/product" replace />;
  }
  if (step === 'direction' && !canAccessDirection) {
    return <Navigate to="/app/design-generation/product" replace />;
  }
  if (step === 'campaign' && !canAccessCampaign) {
    return (
      <Navigate
        to={canAccessDirection ? '/app/design-generation/direction' : '/app/design-generation/product'}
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
    if (target === 'direction' && !canAccessDirection) {
      setShowProductValidation(true);
      toast.error('Vui lòng hoàn thiện thông tin sản phẩm và giữ ít nhất một hình ảnh sản phẩm trước khi tiếp tục.');
      return;
    }
    if (target === 'campaign' && !canAccessCampaign) {
      toast('Hãy tạo bộ ảnh quảng cáo từ bước Phong cách trước.');
      return;
    }
    navigate(`/app/design-generation/${target}`);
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
    void live.confirmProduct(references).then((ok) => {
      if (ok) {
        confirmProductProfile();
        navigate('/app/design-generation/direction');
      } else {
        toast.error('Không thể xác nhận thông tin sản phẩm trên máy chủ.');
      }
    });
  };

  const handlePrimaryAction = () => {
    if (activeStep === 'product') {
      handleContinueFromProduct();
      return;
    }
    if (activeStep === 'direction') {
      if (isGenerating) return;
      if (live.isBackendMode) {
        void live.generateCampaign().then((ok) => {
          if (ok) navigate('/app/design-generation/campaign');
          else toast.error('Chưa thể bắt đầu tạo ảnh. Vui lòng kiểm tra điều kiện hợp lệ ở trên.');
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
    if (!live.isBackendMode) {
      setExportDialogOpen(true);
    }
  };

  const plannedCount = live.isBackendMode ? requestedWireRoles.length : planned.plannedAssets.length;
  const primaryActionLabel =
    activeStep === 'product'
      ? 'Tiếp tục chọn phong cách'
      : activeStep === 'direction'
        ? isGenerating
          ? 'Đang tạo ảnh…'
          : `Tạo ${plannedCount} ảnh quảng cáo`
        : exportableAssets.length > 0
          ? `Xuất chiến dịch (${exportableAssets.length})`
          : 'Xuất chiến dịch';

  const primaryActionDisabled =
    activeStep === 'direction'
      ? live.isBackendMode
        ? !live.canGenerate || isGenerating
        : !canAccessDirection || isGenerating
      : activeStep === 'campaign'
        ? live.isBackendMode || (exportableAssets.length === 0 && !spec.includeMarketingContent)
        : false;

  return (
    <DesignWorkspaceShell
      activeStep={activeStep}
      campaignName={displayCampaignName}
      canAccessDirection={canAccessDirection}
      canAccessCampaign={canAccessCampaign}
      productCompleted={product.confirmed && canAccessDirection}
      directionCompleted={hasCampaign}
      campaignCompleted={progress.status === 'completed'}
      showHeaderPrimaryAction={activeStep !== 'product'}
      primaryActionLabel={primaryActionLabel}
      primaryActionDisabled={primaryActionDisabled}
      primaryActionLoading={activeStep === 'direction' && isGenerating}
      onPrimaryAction={handlePrimaryAction}
      onNavigateStep={handleNavigateStep}
    >
      {activeStep === 'product' && (
        <ProductReferenceStep
          showValidationErrors={showProductValidation}
          onContinueToDirection={handleContinueFromProduct}
          liveMode={
            live.isBackendMode
              ? {
                  isBackendMode: true,
                  busy: live.uploadingCount > 0 || live.confirming,
                  onUploadFiles: live.uploadFiles,
                  liveBanner: (
                    <LiveProductStatusBar
                      uploadingCount={live.uploadingCount}
                      uploadErrors={live.uploadErrors}
                      confirming={live.confirming}
                      confirmed={Boolean(live.campaign?.draft.primaryMediaId)}
                      uploadedCount={references.filter((r) => r.source === 'upload').length}
                      liveError={live.liveError}
                    />
                  ),
                }
              : undefined
          }
        />
      )}
      {activeStep === 'direction' && (
        <ArtDirectionStep
          onBackToProduct={() => navigate('/app/design-generation/product')}
          liveMode={
            live.isBackendMode
              ? {
                  isBackendMode: true,
                  eligibilityPanel: (
                    <LiveDirectionEligibilityPanel
                      campaign={live.campaign}
                      uploadedCount={references.filter((r) => r.source === 'upload').length}
                      packagingFallbackAccepted={live.packagingFallbackAccepted}
                      onPackagingFallbackChange={live.setPackagingFallbackAccepted}
                      onSelectEligibleOneRole={() => setCustomAssetRoles(ELIGIBLE_ONE_ROLE)}
                      onSelectEligibleThreeRoles={() => setCustomAssetRoles(ELIGIBLE_THREE_ROLES)}
                      onSelectEligibleFourRoles={() => setCustomAssetRoles(ELIGIBLE_FOUR_ROLES)}
                      liveError={live.liveError}
                    />
                  ),
                }
              : undefined
          }
        />
      )}
      {activeStep === 'campaign' && (
        <CampaignProductionStep
          exportDialogOpen={exportDialogOpen}
          onExportDialogOpenChange={setExportDialogOpen}
          onBackToDirection={() => navigate('/app/design-generation/direction')}
          liveMode={
            live.isBackendMode
              ? {
                  isBackendMode: true,
                  liveAssets: live.liveAssets,
                  liveSnapshot: live.liveSnapshot,
                  liveProgress: live.liveProgress,
                  onCancelLiveJob: () => void live.cancelActiveJob(),
                  liveBanner: (
                    <LiveDeliveryStatusBar
                      job={live.job}
                      progress={live.liveProgress}
                      isSimulated={live.isSimulatedRun}
                      isPollingError={live.isPollingError}
                      cancelling={live.cancelling}
                      liveError={live.liveError}
                      onCancel={() => void live.cancelActiveJob()}
                    />
                  ),
                }
              : undefined
          }
        />
      )}
    </DesignWorkspaceShell>
  );
}
