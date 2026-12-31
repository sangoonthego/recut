import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  Lock,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { DesignStep } from '../model/types';

export interface DesignWorkspaceShellProps {
  activeStep: DesignStep;
  campaignName: string;
  backToWorkspaceHref?: string | null;
  onBackToWorkspace?: () => void;
  backToWorkspaceLabel?: string;
  canAccessDirection: boolean;
  canAccessCampaign: boolean;
  productCompleted: boolean;
  directionCompleted: boolean;
  campaignCompleted: boolean;
  showHeaderPrimaryAction?: boolean;
  primaryActionLabel: string;
  primaryActionDisabled?: boolean;
  primaryActionLoading?: boolean;
  onPrimaryAction: () => void;
  onNavigateStep: (step: DesignStep) => void;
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
  backToWorkspaceHref = null,
  onBackToWorkspace,
  backToWorkspaceLabel,
  canAccessDirection,
  canAccessCampaign,
  productCompleted,
  directionCompleted,
  campaignCompleted,
  showHeaderPrimaryAction = true,
  primaryActionLabel,
  primaryActionDisabled = false,
  primaryActionLoading = false,
  onPrimaryAction,
  onNavigateStep,
  children,
}: DesignWorkspaceShellProps) {
  const steps: StepMeta[] = [
    {
      id: 'product',
      number: '01',
      label: 'Sản phẩm',
      enabled: true,
      completed: productCompleted,
    },
    {
      id: 'direction',
      number: '02',
      label: 'Phong cách',
      enabled: canAccessDirection,
      completed: directionCompleted,
      lockedReason:
        'Vui lòng hoàn thiện thương hiệu, tên sản phẩm, danh mục và ít nhất một ảnh sản phẩm trước.',
    },
    {
      id: 'campaign',
      number: '03',
      label: 'Bộ ảnh quảng cáo',
      enabled: canAccessCampaign,
      completed: campaignCompleted,
      lockedReason: 'Hãy tạo bộ ảnh quảng cáo từ bước Phong cách trước.',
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
      className="flex min-h-[calc(100vh-81px)] w-full min-w-0 flex-col bg-transparent"
    >
      {/* Persistent Compact Creative Workspace Header */}
      <header className="sticky top-0 z-20 shrink-0 border-b border-border/80 bg-card/90 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
          {/* Left: Back Navigation + Module & Synchronized Campaign Identity */}
          <div className="flex min-w-0 items-center gap-2.5">
            {backToWorkspaceHref ? (
              <Link
                to={backToWorkspaceHref}
                data-testid="workspace-back-link"
                aria-label={backToWorkspaceLabel ?? 'Về danh sách chiến dịch'}
                title={backToWorkspaceLabel ?? 'Về danh sách chiến dịch'}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-raised text-muted-foreground transition-colors hover:border-border-strong hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : onBackToWorkspace ? (
              <button
                type="button"
                data-testid="workspace-back-button"
                onClick={onBackToWorkspace}
                aria-label={backToWorkspaceLabel ?? 'Khởi tạo chiến dịch mới'}
                title={backToWorkspaceLabel ?? 'Khởi tạo chiến dịch mới'}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-raised text-muted-foreground transition-colors hover:border-border-strong hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
            {(backToWorkspaceHref || onBackToWorkspace) && (
              <span aria-hidden="true" className="h-5 w-px shrink-0 bg-border/80" />
            )}
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                <Sparkles className="h-3 w-3 text-primary" aria-hidden="true" />
                Thiết kế quảng cáo
              </span>
              <p
                data-testid="workspace-campaign-title"
                className="mt-0.5 max-w-[220px] truncate text-sm font-semibold text-foreground sm:max-w-[280px]"
                title={campaignName}
              >
                {campaignName}
              </p>
            </div>
          </div>

          {/* Center: Compact 3-Step Workflow Navigation */}
          <nav
            aria-label="Các bước thiết kế quảng cáo"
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
                      title={
                        !step.enabled
                          ? step.lockedReason
                          : `Chuyển tới bước ${step.number} — ${step.label}`
                      }
                      onClick={() => step.enabled && onNavigateStep(step.id)}
                      className={cn(
                        'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-[11px] transition-colors sm:gap-2 sm:px-2.5 sm:text-xs',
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
                        className="hidden h-px w-3 shrink-0 bg-border-strong sm:block sm:w-4"
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>

          {/* Right: Optional Single Header Primary CTA (omitted on Steps 01 & 02 where sticky footer owns CTA) */}
          {showHeaderPrimaryAction && (
            <div className="order-2 flex shrink-0 items-center lg:order-3">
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
          )}
        </div>
      </header>

      {/* Main Step Workspace Content */}
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
