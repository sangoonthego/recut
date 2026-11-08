import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, LogOut } from 'lucide-react';
import { GenerationStepper } from '@/components/projects/GenerationStepper';
import { generationStages } from '@/lib/generation-workflow';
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
  const profile = useProductProfileState(demo ? undefined : projectId, search.get('profileJob'));
  const profileReady = profileStateIsCurrent(profile.data, projectId) && profile.data?.profile?.status === 'approved'
    && search.get('productChanged') !== profile.data.product.id
    && (!search.has('profileJob') || search.get('profileJob') === profile.data.job?.id);
  const setup = useCreativeSetupState(!demo && profileReady ? projectId : undefined);
  const setupReady = profileReady && setupStateMatchesProject(setup.data, projectId)
    && setup.data?.setup?.status === 'approved' && setup.data.creativeAngleReady === true;
  const angles = useCreativeAngleState(!demo && setupReady ? projectId : '', search.get('angleJob'));
  const demoProfile = useReCutStore(s => s.productProfile);
  const demoStep = useReCutStore(s => s.currentStep);
  const angleReady = setupReady && Boolean(confirmedAngle(angles.data, projectId))
    && angles.data?.profile.id === profile.data?.profile?.id && angles.data?.profile.version === profile.data?.profile?.version
    && angles.data?.setup.id === setup.data?.setup?.id && angles.data?.setup.version === setup.data?.setup?.version
    && (!search.has('angleJob') || search.get('angleJob') === angles.data?.job?.id);
  const control = useControlScriptState(!demo && angleReady ? projectId : undefined, search.get('scriptJob'));
  const scriptReady = angleReady && Boolean(currentApprovedScript(control.data, projectId))
    && (!search.has('scriptJob') || search.get('scriptJob') === control.data?.job?.id);
  const current = generationStages.findIndex(stage => stage.slug === slug) + 1 || 1;
  // Local demo readiness remains separate from persisted server approval.
  const completed = demo ? [demoProfile ? 1 : 0, demoStep > 3 ? 2 : 0, demoStep > 4 ? 3 : 0, demoStep > 5 ? 4 : 0].filter(Boolean)
    : [profileReady ? 1 : 0, setupReady ? 2 : 0, angleReady ? 3 : 0, scriptReady ? 4 : 0].filter(Boolean);
  const enabled = demo ? [1, ...(demoProfile ? [2] : []), ...(demoStep >= 4 ? [3] : []), ...(demoStep >= 5 ? [4] : []), ...(demoStep >= 6 ? [5] : [])]
    : [1, ...(profileReady ? [2] : []), ...(setupReady ? [3] : []), ...(angleReady ? [4] : [])];
  return (
    <div data-testid="generation-workflow" className="min-w-0 w-full pb-16">
      {/* Top Header Bar inside Workflow: Breadcrumb & Back to Projects */}
      <div className="mx-auto w-full max-w-[1520px] px-4 pt-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center justify-between gap-3 pb-3 border-b border-border/50">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <Link
              to="/app/projects"
              className="shrink-0 text-muted-foreground hover:text-foreground font-medium transition-colors"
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
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-border/70 bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-surface-hover hover:border-border transition-all shadow-2xs"
          >
            <LogOut aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Về dự án</span>
          </Link>
        </div>
      </div>

      {/* Main 2-column layout: Center Workspace + Right-Side Sticky Catalogue Rail */}
      <div className="mx-auto w-full max-w-[1520px] px-4 sm:px-6 lg:px-8 pt-4 flex flex-col xl:flex-row gap-6 xl:gap-8 items-start relative">
        {/* Left/Center Workspace (Children) */}
        <div className="min-w-0 flex-1 w-full [&>div]:max-w-none [&>div]:px-0 [&>div]:pt-0 [&>section]:max-w-none [&>section]:px-0">
          {children}
        </div>

        {/* Right Sticky Catalogue Rail (Table of Contents style) */}
        <aside className="w-full xl:w-[250px] 2xl:w-[270px] shrink-0 xl:sticky xl:top-4 z-10 order-first xl:order-last">
          <GenerationStepper
            projectId={projectId}
            currentStep={current}
            completedSteps={completed}
            enabledSteps={enabled}
          />
        </aside>
      </div>
    </div>
  );
}
