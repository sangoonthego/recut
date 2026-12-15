import { useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  deriveCampaignTitle,
  deriveGenerationProgress,
  planSemanticAssets,
  validateProductStep,
} from '../model/planner';
import { getCreativeThemeById } from '../model/theme-registry';
import type { DesignStep } from '../model/types';
import { getExportableAssets } from '../services/export-service';
import { useDesignGenerationStore } from '../store/useDesignGenerationStore';
import { ArtDirectionStep } from '../ui/ArtDirectionStep';
import { CampaignProductionStep } from '../ui/CampaignProductionStep';
import { DesignWorkspaceShell } from '../ui/DesignWorkspaceShell';
import { ProductReferenceStep } from '../ui/ProductReferenceStep';

const VALID_STEPS: readonly DesignStep[] = ['product', 'direction', 'campaign'];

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

  const confirmProductProfile = useDesignGenerationStore(
    (s) => s.confirmProductProfile,
  );
  const startCampaignGeneration = useDesignGenerationStore(
    (s) => s.startCampaignGeneration,
  );

  const [showProductValidation, setShowProductValidation] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);

  const productValidation = useMemo(
    () => validateProductStep(product, references),
    [product, references],
  );

  const activeDraftTheme = useMemo(
    () => getCreativeThemeById(selectedThemeId),
    [selectedThemeId],
  );

  const planned = useMemo(
    () => planSemanticAssets(spec, references),
    [spec, references],
  );

  const canAccessDirection = productValidation.canContinue;
  const hasCampaign = Boolean(snapshot && assets.length > 0);
  const canAccessCampaign = canAccessDirection && hasCampaign;

  const progress = useMemo(() => deriveGenerationProgress(assets), [assets]);
  const exportableAssets = useMemo(() => getExportableAssets(assets), [assets]);

  const isGenerating =
    progress.status === 'generating' || progress.status === 'queued';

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
        to={
          canAccessDirection
            ? '/app/design-generation/direction'
            : '/app/design-generation/product'
        }
        replace
      />
    );
  }

  const activeStep: DesignStep = step;

  // Step 01 & 02 reflect live draft title & selected theme;
  // Step 03 strictly preserves the immutable snapshot title & theme captured at generation start.
  const displayCampaignName =
    activeStep === 'campaign' && snapshot
      ? snapshot.campaignName
      : deriveCampaignTitle(product, activeDraftTheme, customCampaignTitle);

  const handleNavigateStep = (target: DesignStep) => {
    if (target === 'direction' && !canAccessDirection) {
      setShowProductValidation(true);
      toast.error(
        'Vui lòng hoàn thiện thông tin sản phẩm và giữ ít nhất một hình ảnh sản phẩm trước khi tiếp tục.',
      );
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
    confirmProductProfile();
    navigate('/app/design-generation/direction');
  };

  const handlePrimaryAction = () => {
    if (activeStep === 'product') {
      handleContinueFromProduct();
      return;
    }

    if (activeStep === 'direction') {
      if (isGenerating) return;
      const started = startCampaignGeneration();
      if (!started) {
        toast.error('Không thể bắt đầu tạo ảnh. Vui lòng kiểm tra lại thông tin sản phẩm.');
        return;
      }
      navigate('/app/design-generation/campaign');
      return;
    }

    setExportDialogOpen(true);
  };

  const plannedCount = planned.plannedAssets.length;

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
      ? !canAccessDirection || isGenerating
      : activeStep === 'campaign'
        ? exportableAssets.length === 0 && !spec.includeMarketingContent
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
        />
      )}
      {activeStep === 'direction' && (
        <ArtDirectionStep
          onBackToProduct={() => navigate('/app/design-generation/product')}
        />
      )}
      {activeStep === 'campaign' && (
        <CampaignProductionStep
          exportDialogOpen={exportDialogOpen}
          onExportDialogOpenChange={setExportDialogOpen}
          onBackToDirection={() => navigate('/app/design-generation/direction')}
        />
      )}
    </DesignWorkspaceShell>
  );
}
