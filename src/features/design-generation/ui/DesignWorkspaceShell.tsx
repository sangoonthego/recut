import { useState, type ReactNode } from 'react';
import {
  ArrowRight,
  Check,
  Download,
  Lock,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import type { DesignStep } from '../model/types';

export interface DesignWorkspaceShellProps {
  activeStep: DesignStep;
  campaignName: string;
  draftStatusLabel: string;
  canAccessDirection: boolean;
  canAccessCampaign: boolean;
  productCompleted: boolean;
  directionCompleted: boolean;
  campaignCompleted: boolean;
  primaryActionLabel: string;
  primaryActionDisabled?: boolean;
  primaryActionLoading?: boolean;
  onPrimaryAction: () => void;
  onNavigateStep: (step: DesignStep) => void;
  onResetCampaign: () => void;
  children: ReactNode;
}

interface StepMeta {
  id: DesignStep;
  number: string;
  label: string;
  enabled: boolean;
  completed: boolean;
  lockedReason?: string;
}

export function DesignWorkspaceShell({
  activeStep,
  campaignName,
  draftStatusLabel,
  canAccessDirection,
  canAccessCampaign,
  productCompleted,
  directionCompleted,
  campaignCompleted,
  primaryActionLabel,
  primaryActionDisabled = false,
  primaryActionLoading = false,
  onPrimaryAction,
  onNavigateStep,
  onResetCampaign,
  children,
}: DesignWorkspaceShellProps) {
  const [resetDialogOpen, setResetDialogOpen] = useState(false);

  const steps: StepMeta[] = [
    {
      id: 'product',
      number: '01',
      label: 'Product',
      enabled: true,
      completed: productCompleted,
    },
    {
      id: 'direction',
      number: '02',
      label: 'Direction',
      enabled: canAccessDirection,
      completed: directionCompleted,
      lockedReason: 'Complete product name, brand, category, and at least one reference image first.',
    },
    {
      id: 'campaign',
      number: '03',
      label: 'Campaign',
      enabled: canAccessCampaign,
      completed: campaignCompleted,
      lockedReason: 'Generate a campaign from Art Direction Studio first.',
    },
  ];

  const primaryIcon =
    activeStep === 'campaign' ? (
      <Download className="mr-1.5 h-4 w-4" aria-hidden="true" />
    ) : activeStep === 'direction' ? (
      <Sparkles className="mr-1.5 h-4 w-4" aria-hidden="true" />
    ) : (
      <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
    );

  return (
    <div
      data-testid="design-generation-workspace"
      className="flex min-h-[calc(100vh-4.75rem)] w-full min-w-0 flex-col bg-transparent"
    >
      {/* Persistent Compact Creative Workspace Header */}
      <header className="sticky top-0 z-20 border-b border-border/80 bg-card/90 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-2.5 sm:px-6">
          {/* Left: Module & Campaign Context */}
          <div className="flex min-w-0 items-center gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                  <Sparkles className="h-3 w-3 text-primary" aria-hidden="true" />
                  Design Generation
                </span>
                <span
                  data-testid="design-demo-badge"
                  className="inline-flex items-center rounded-full border border-border bg-surface-raised px-2 py-0.5 text-[10px] font-semibold text-muted-foreground"
                >
                  Demo Mode
                </span>
                <span className="hidden sm:inline-flex items-center rounded-full border border-border/70 bg-surface-interactive px-2 py-0.5 text-[10px] font-medium text-foreground-secondary">
                  {draftStatusLabel}
                </span>
              </div>
              <p
                className="mt-0.5 max-w-[240px] truncate text-sm font-semibold text-foreground sm:max-w-[300px]"
                title={campaignName}
              >
                {campaignName}
              </p>
            </div>
          </div>

          {/* Center: Compact 3-Step Workflow Navigation */}
          <nav
            aria-label="Design Generation workflow steps"
            className="order-3 w-full overflow-x-auto pb-0.5 scrollbar-none lg:order-2 lg:w-auto lg:pb-0"
          >
            <ol className="flex items-center gap-1 sm:gap-1.5">
              {steps.map((step, index) => {
                const isCurrent = step.id === activeStep;
                const isCompleted = step.completed && !isCurrent;
                return (
                  <li key={step.id} className="flex items-center gap-1 sm:gap-1.5">
                    <button
                      type="button"
                      data-testid={`design-step-${step.id}`}
                      aria-current={isCurrent ? 'step' : undefined}
                      disabled={!step.enabled}
                      title={!step.enabled ? step.lockedReason : `Go to ${step.number} ${step.label}`}
                      onClick={() => step.enabled && onNavigateStep(step.id)}
                      className={cn(
                        'inline-flex h-8 shrink-0 items-center gap-2 rounded-lg border px-2.5 text-xs transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        isCurrent
                          ? 'border-border-selected bg-surface-selected font-bold text-foreground'
                          : isCompleted
                            ? 'border-border bg-surface-raised font-medium text-foreground-secondary hover:border-border-strong hover:bg-surface-hover hover:text-foreground cursor-pointer'
                            : step.enabled
                              ? 'border-transparent bg-transparent font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer'
                              : 'border-transparent bg-transparent text-muted-foreground/50 opacity-50 cursor-not-allowed',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums',
                          isCurrent
                            ? 'bg-primary text-primary-foreground shadow-xs ring-2 ring-primary/20'
                            : isCompleted
                              ? 'border border-border-selected bg-surface-selected text-foreground'
                              : 'border border-border-strong bg-surface-raised text-muted-foreground',
                        )}
                      >
                        {isCompleted ? (
                          <Check className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
                        ) : !step.enabled ? (
                          <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                        ) : (
                          step.number
                        )}
                      </span>
                      <span className="whitespace-nowrap">{step.label}</span>
                    </button>
                    {index < steps.length - 1 && (
                      <span
                        aria-hidden="true"
                        className="h-px w-3 shrink-0 bg-border-strong sm:w-4"
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>

          {/* Right: Secondary Reset + Single Visually Dominant Primary CTA */}
          <div className="order-2 flex shrink-0 items-center gap-2 lg:order-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="design-reset-trigger"
              onClick={() => setResetDialogOpen(true)}
              className="h-8 gap-1.5 rounded-lg px-2.5 text-xs text-muted-foreground hover:text-foreground"
              title="Reset campaign draft to Good Molecules demo"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Reset</span>
            </Button>

            <Button
              type="button"
              size="sm"
              data-testid="design-primary-action"
              disabled={primaryActionDisabled || primaryActionLoading}
              onClick={onPrimaryAction}
              className="h-9 rounded-lg bg-primary px-4 text-xs font-bold text-primary-foreground shadow-theme-action hover:bg-primary-hover active:bg-primary-active"
            >
              {activeStep === 'product' ? (
                <>
                  <span>{primaryActionLabel}</span>
                  {primaryIcon}
                </>
              ) : (
                <>
                  {primaryIcon}
                  <span>{primaryActionLabel}</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </header>

      {/* Main Step Workspace Content */}
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>

      {/* Reset Campaign Confirmation Dialog */}
      <AlertDialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <AlertDialogContent className="border-border bg-card text-card-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>Reset Design Generation campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              This cancels any running mock generation, clears uploaded reference previews, and restores the Good Molecules Discoloration Correcting Serum demonstration draft.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              data-testid="design-reset-confirm"
              onClick={() => {
                onResetCampaign();
                setResetDialogOpen(false);
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Reset Campaign
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
