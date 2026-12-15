import { useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  deriveGenerationProgress,
  validateProductStep,
} from '../model/planner';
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

  const campaignName = useDesignGenerationStore((s) => s.campaignName);
  const product = useDesignGenerationStore((s) => s.product);
  const references = useDesignGenerationStore((s) => s.references);
  const snapshot = useDesignGenerationStore((s) => s.snapshot);
  const assets = useDesignGenerationStore((s) => s.assets);
  const spec = useDesignGenerationStore((s) => s.spec);

  const confirmProductProfile = useDesignGenerationStore(
    (s) => s.confirmProductProfile,
  );
  const startCampaignGeneration = useDesignGenerationStore(
    (s) => s.startCampaignGeneration,
  );
  const resetCampaign = useDesignGenerationStore((s) => s.resetCampaign);

  const [showProductValidation, setShowProductValidation] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);

  const productValidation = useMemo(
    () => validateProductStep(product, references),
    [product, references],
  );

  const canAccessDirection = productValidation.canContinue;
  const hasCampaign = Boolean(snapshot && assets.length > 0);
  const canAccessCampaign = canAccessDirection && hasCampaign;

  const progress = useMemo(() => deriveGenerationProgress(assets), [assets]);
  const exportableAssets = useMemo(() => getExportableAssets(assets), [assets]);

  const isGenerating =
    progress.status === 'generating' || progress.status === 'queued';

  // Clear inline validation banner once product inputs become valid
  useEffect(() => {
    if (productValidation.canContinue && showProductValidation) {
      setShowProductValidation(false);
    }
  }, [productValidation.canContinue, showProductValidation]);

  // Normalize missing or invalid step paths
  if (!step) {
    return <Navigate to="/app/design-generation/product" replace />;
  }
  if (!isValidStep(step)) {
    return <Navigate to="/app/design-generation/product" replace />;
  }

  // Enforce workflow prerequisites for direct URL entry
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

  const draftStatusLabel =
    progress.status === 'generating' || progress.status === 'queued'
      ? `Generating ${progress.completed}/${progress.total}`
      : progress.status === 'completed'
        ? 'Campaign Ready'
        : progress.status === 'partial'
          ? 'Partial Result'
          : product.confirmed
            ? 'Profile Confirmed'
            : 'Draft';

  const handleNavigateStep = (target: DesignStep) => {
    if (target === 'direction' && !canAccessDirection) {
      setShowProductValidation(true);
      toast.error('Complete required product fields and add at least one reference image first.');
      return;
    }
    if (target === 'campaign' && !canAccessCampaign) {
      toast('Generate a campaign from Art Direction Studio first.');
      return;
    }
    navigate(`/app/design-generation/${target}`);
  };

  const handlePrimaryAction = () => {
    if (activeStep === 'product') {
      if (!productValidation.canContinue) {
        setShowProductValidation(true);
        toast.error('Please fill in required product details and keep at least one reference image.');
        return;
      }
      confirmProductProfile();
      navigate('/app/design-generation/direction');
      return;
    }

    if (activeStep === 'direction') {
      if (isGenerating) return;
      const started = startCampaignGeneration();
      if (!started) {
        toast.error('Unable to start campaign generation. Check product inputs.');
        return;
      }
      navigate('/app/design-generation/campaign');
      return;
    }

    // Step 03: Open export modal
    setExportDialogOpen(true);
  };

  const handleReset = () => {
    resetCampaign();
    setShowProductValidation(false);
    setExportDialogOpen(false);
    toast('Campaign reset to Good Molecules demonstration draft.');
    navigate('/app/design-generation/product');
  };

  const primaryActionLabel =
    activeStep === 'product'
      ? 'Continue to Direction'
      : activeStep === 'direction'
        ? isGenerating
          ? 'Generating…'
          : 'Generate Campaign'
        : exportableAssets.length > 0
          ? `Export Campaign (${exportableAssets.length})`
          : 'Export Campaign';

  const primaryActionDisabled =
    activeStep === 'direction'
      ? !canAccessDirection || isGenerating
      : activeStep === 'campaign'
        ? exportableAssets.length === 0 && !spec.includeMarketingContent
        : false;

  return (
    <DesignWorkspaceShell
      activeStep={activeStep}
      campaignName={campaignName}
      draftStatusLabel={draftStatusLabel}
      canAccessDirection={canAccessDirection}
      canAccessCampaign={canAccessCampaign}
      productCompleted={product.confirmed && canAccessDirection}
      directionCompleted={hasCampaign}
      campaignCompleted={progress.status === 'completed'}
      primaryActionLabel={primaryActionLabel}
      primaryActionDisabled={primaryActionDisabled}
      primaryActionLoading={activeStep === 'direction' && isGenerating}
      onPrimaryAction={handlePrimaryAction}
      onNavigateStep={handleNavigateStep}
      onResetCampaign={handleReset}
    >
      {activeStep === 'product' && (
        <ProductReferenceStep showValidationErrors={showProductValidation} />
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
