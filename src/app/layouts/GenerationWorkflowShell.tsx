import { useEffect, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, LogOut } from 'lucide-react';
import { GenerationStepper } from '@/components/projects/GenerationStepper';
import { generationStages } from '@/lib/generation-workflow';
import { preloadWorkflowStageChunk } from '@/app/router/workflow-preload';
import { useProductProfileState } from '@/features/product';
import { useCreativeSetupState } from '@/features/creative-setup';
import { useCreativeAngleState } from '@/features/creative-angle';
import { currentApprovedScript, useControlScriptState } from '@/features/control-script';
import { useReCutStore } from '@/store/useReCutStore';
import { profileStateIsCurrent } from '@/features/product';
import { setupStateMatchesProject } from '@/features/creative-setup';
import { confirmedAngle } from '@/features/creative-angle';

export function GenerationWorkflowShell({ projectId, slug, children }: { projectId: string; slug: string; children: ReactNode }) {
  const demo = projectId === 'demo';
  const [search] = useSearchParams();
  const current = generationStages.findIndex(stage => stage.slug === slug) + 1 || 1;
  const profile = useProductProfileState(demo ? undefined : projectId, search.get('profileJob'));
  const profileReady = profileStateIsCurrent(profile.data, projectId) && profile.data?.profile?.status === 'approved'
    && search.get('productChanged') !== profile.data.product.id
    && (!search.has('profileJob') || search.get('profileJob') === profile.data.job?.id);
  // Start upstream reads in parallel when entering deeper stages (angles/script), while retaining strict readiness gates.
  const shouldLoadSetup = !demo && (profileReady || current === 3 || current === 4);
  const setup = useCreativeSetupState(shouldLoadSetup ? projectId : undefined);
  const setupReady = profileReady && setupStateMatchesProject(setup.data, projectId)
    && setup.data?.setup?.status === 'approved' && setup.data.creativeAngleReady === true;
  const shouldLoadAngles = !demo && (setupReady || current === 4);
  const angles = useCreativeAngleState(shouldLoadAngles ? projectId : '', search.get('angleJob'));
  const demoProfile = useReCutStore(s => s.productProfile);
  const demoStep = useReCutStore(s => s.currentStep);
  const angleReady = setupReady && Boolean(confirmedAngle(angles.data, projectId))
    && angles.data?.profile.id === profile.data?.profile?.id && angles.data?.profile.version === profile.data?.profile?.version
    && angles.data?.setup.id === setup.data?.setup?.id && angles.data?.setup.version === setup.data?.setup?.version
    && (!search.has('angleJob') || search.get('angleJob') === angles.data?.job?.id);
  const control = useControlScriptState(!demo && angleReady ? projectId : undefined, search.get('scriptJob'));
  const scriptReady = angleReady && Boolean(currentApprovedScript(control.data, projectId))
    && (!search.has('scriptJob') || search.get('scriptJob') === control.data?.job?.id);

  // Preload adjacent workflow stage JS chunks so forward/backward step transitions never wait on bundle downloads.
  useEffect(() => {
    const nextStage = generationStages[current];
    const prevStage = current > 1 ? generationStages[current - 2] : undefined;
    if (nextStage) preloadWorkflowStageChunk(nextStage.slug);
    if (prevStage) preloadWorkflowStageChunk(prevStage.slug);
  }, [current]);
  // Local demo readiness remains separate from persisted server approval.
  const completed = demo ? [demoProfile ? 1 : 0, demoStep > 3 ? 2 : 0, demoStep > 4 ? 3 : 0, demoStep > 5 ? 4 : 0].filter(Boolean)
    : [profileReady ? 1 : 0, setupReady ? 2 : 0, angleReady ? 3 : 0, scriptReady ? 4 : 0].filter(Boolean);
  const enabled = demo ? [1, ...(demoProfile ? [2] : []), ...(demoStep >= 4 ? [3] : []), ...(demoStep >= 5 ? [4] : []), ...(demoStep >= 6 ? [5] : [])]
    : [1, ...(profileReady ? [2] : []), ...(setupReady ? [3] : []), ...(angleReady ? [4] : [])];
  return (
    <div data-testid="generation-workflow" className="min-w-0 w-full pb-6">
      {/* Top Header Bar inside Workflow: Breadcrumb & Back to Projects */}
      <div className="mx-auto w-full max-w-[1680px] px-4 pt-3 sm:px-6 lg:px-6">
        <div className="flex min-w-0 items-center justify-between gap-3 border-b border-border/50 pb-2.5">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <Link
              to="/app/projects"
              className="shrink-0 font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Dự án
            </Link>
            <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
            <span className="min-w-0 truncate font-semibold text-foreground">
              {demo ? 'Creative mới' : profile.data?.profile?.facts.name ?? 'Creative của bạn'}
            </span>
          </div>
          <Link
            to="/app/projects"
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-border/70 bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground shadow-2xs transition-all hover:border-border hover:bg-surface-hover hover:text-foreground"
          >
            <LogOut aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Về dự án</span>
          </Link>
        </div>
      </div>

      {/* Main 2-column layout: Center Workspace + Right-Side Sticky Catalogue Rail */}
      <div className="relative mx-auto flex w-full max-w-[1680px] flex-col items-start gap-5 px-4 pt-3 sm:px-6 lg:px-6 xl:flex-row xl:gap-6">
        {/* Left/Center Workspace (Children) */}
        <div className="min-w-0 w-full flex-1 [&>div]:max-w-none [&>div]:px-0 [&>div]:pt-0 [&>section]:max-w-none [&>section]:px-0">
          {children}
        </div>

        {/* Right Sticky Catalogue Rail (Compact width, larger readable text) */}
        <aside className="order-first z-10 w-full shrink-0 xl:order-last xl:sticky xl:top-4 xl:w-[196px] 2xl:w-[206px]">
          <GenerationStepper
            projectId={projectId}
            currentStep={current}
            completedSteps={completed}
            enabledSteps={enabled}
            onStageIntent={preloadWorkflowStageChunk}
          />
        </aside>
      </div>
    </div>
  );
}
