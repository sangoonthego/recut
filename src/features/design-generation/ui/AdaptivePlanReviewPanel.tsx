import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Eye,
  Hand,
  Loader2,
  Package,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import type { DesignAdaptiveCampaignPlanDto } from '@/api/design-generation';
import type { ProductReference } from '../model/types';
import {
  BILINGUAL_PROMPT_EXPLANATORY_NOTE,
  localizeFidelityConstraintVi,
  resolveBilingualPromptReview,
  type BilingualPromptTab,
} from '../model/bilingual-prompt-review';
import { cn } from '@/lib/utils';
import {
  CreativePromptInspectorDialog,
  type PromptInspectorTab,
} from './CreativePromptInspectorDialog';

export interface AdaptivePlanReviewPanelProps {
  readonly plan: DesignAdaptiveCampaignPlanDto | null;
  readonly themeDisplayName: string;
  readonly references?: readonly ProductReference[];
  readonly canRunPlanner: boolean;
  readonly configDirty?: boolean;
  readonly isStaleOverride?: boolean;
  readonly planning: boolean;
  readonly planningStageLabel?: string | null;
  readonly confirming: boolean;
  readonly dialogOpen?: boolean;
  readonly onDialogOpenChange?: (open: boolean) => void;
  readonly onRunPlanner: () => void;
  readonly onConfirmPlan?: () => void;
}

interface CompiledPromptPresentation {
  readonly title?: string;
  readonly description?: string;
  readonly promptInterpretation?: string;
}

function subjectRoleDisplay(subjectType: 'PRODUCT_ONLY' | 'HANDS' | 'HUMAN_MODEL') {
  switch (subjectType) {
    case 'HUMAN_MODEL':
      return { label: 'Người mẫu AI', icon: User };
    case 'HANDS':
      return { label: 'Tương tác bàn tay', icon: Hand };
    default:
      return { label: 'Chỉ sản phẩm', icon: Package };
  }
}

/**
 * Extracts honest, non-fabricated product fidelity preservation notes strictly from
 * persisted plan/prompt fields (artDirection.productStrategy or prompt preservation lines).
 */
function extractProductFidelityNotes(
  promptText: string,
  productStrategy: string | null | undefined,
): readonly string[] {
  const notes: string[] = [];
  if (productStrategy && productStrategy.trim().length > 0) {
    notes.push(productStrategy.trim());
  }
  const paragraphs = promptText.split(/\n\n+/);
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (/^(?:Preserve|Additional preservation note|Single-assembly integrity|Strict object count|Color and material fidelity):?/i.test(trimmed)) {
      if (!notes.includes(trimmed)) {
        notes.push(trimmed);
      }
    }
  }
  return notes.slice(0, 2);
}

export function AdaptivePlanReviewPanel({
  plan,
  themeDisplayName,
  references = [],
  canRunPlanner,
  configDirty = false,
  isStaleOverride,
  planning,
  planningStageLabel,
  confirming,
  dialogOpen: controlledOpen,
  onDialogOpenChange,
  onRunPlanner,
  onConfirmPlan,
}: AdaptivePlanReviewPanelProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [inspectorIndex, setInspectorIndex] = useState(0);
  const [inspectorTab, setInspectorTab] = useState<PromptInspectorTab>('concept');
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [cardLangByImage, setCardLangByImage] = useState<Record<string, BilingualPromptTab>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const dialogOpen = controlledOpen ?? uncontrolledOpen;
  const setDialogOpen = onDialogOpenChange ?? setUncontrolledOpen;

  const refById = useMemo(
    () => new Map(references.map((ref) => [ref.id, ref])),
    [references],
  );

  const compiledById = useMemo(
    () =>
      new Map<string, Record<string, unknown>>(
        (plan?.compiledPrompts ?? []).map((item) => [String(item.imageId ?? ''), item as unknown as Record<string, unknown>]),
      ),
    [plan?.compiledPrompts],
  );

  if (planning) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="adaptive-planning-loading"
        className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3.5 text-sm"
      >
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
        <p className="font-medium text-foreground">
          {planningStageLabel || 'AI đang xây dựng kế hoạch sáng tạo và biên dịch prompt cho bộ ảnh của bạn…'}
        </p>
      </div>
    );
  }

  if (!plan || plan.status === 'NOT_PLANNED') {
    return null;
  }

  const isFailed = plan.status === 'PLAN_FAILED';
  if (isFailed) {
    return (
      <div
        role="alert"
        data-testid="adaptive-plan-failed-alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive"
      >
        <div className="flex min-w-0 flex-1 items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold">Không thể hoàn tất xây dựng kế hoạch sáng tạo</p>
            {plan.errorMessage && <p className="mt-0.5 opacity-90">{plan.errorMessage}</p>}
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="rerun-adaptive-planner-button"
          disabled={!canRunPlanner || planning}
          onClick={onRunPlanner}
          className="gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Thử lại
        </Button>
      </div>
    );
  }

  if (plan.imagePlans.length === 0) {
    return null;
  }

  const isStale = isStaleOverride ?? (plan.compatibilityStatus === 'STALE' || configDirty);
  const isConfirmed = plan.status === 'PLAN_CONFIRMED' && !isStale;

  const statusLabel = isConfirmed
    ? 'Đã xác nhận'
    : isStale
      ? 'Cần cập nhật'
      : 'Chờ xác nhận';

  const openInspectorAt = (index: number, tab: PromptInspectorTab) => {
    setInspectorIndex(index);
    setInspectorTab(tab);
    setDialogOpen(true);
  };

  const handleCopyPrompt = async (copyKey: string, textToCopy: string) => {
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
    } catch {
      const area = document.createElement('textarea');
      area.value = textToCopy;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
    }
    setCopiedKey(copyKey);
    window.setTimeout(() => setCopiedKey((prev) => (prev === copyKey ? null : prev)), 2000);
  };

  return (
    <>
      <div
        data-testid="adaptive-plan-summary-card"
        className="space-y-4 rounded-xl border border-border bg-surface-raised/60 px-4 py-4 sm:px-5"
      >
        {/* Plan Summary Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-heading text-[15px] font-semibold leading-snug text-foreground">
                  Kế hoạch sáng tạo
                </h3>
                <span
                  data-testid="adaptive-plan-status-badge"
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium',
                    isConfirmed
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      : isStale
                        ? 'border-warning/40 bg-warning/10 text-warning'
                        : 'border-primary/35 bg-primary/10 text-primary',
                  )}
                >
                  {isConfirmed ? (
                    <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                  ) : isStale ? (
                    <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  ) : null}
                  {statusLabel}
                </span>
              </div>
              <p
                data-testid="adaptive-plan-summary-meta"
                className="mt-0.5 text-[13px] text-muted-foreground"
              >
                {themeDisplayName} · {plan.imagePlans.length} ý tưởng
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isStale && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="reprepare-adaptive-plan-button"
                disabled={!canRunPlanner || planning || confirming}
                onClick={onRunPlanner}
                className="h-8 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Tạo lại kế hoạch
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="open-campaign-plan-dialog"
              onClick={() => openInspectorAt(0, 'concept')}
              className="h-8 gap-1.5 px-3 text-xs font-medium"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Xem ý tưởng &amp; prompt
            </Button>
          </div>
        </div>

        {/* Stale Invalidation Warning */}
        {isStale && (
          <div
            role="status"
            data-testid="plan-stale-invalidation-alert"
            className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2.5 text-xs text-foreground"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <p className="leading-snug text-foreground-secondary">
              Cấu hình sáng tạo hoặc hồ sơ/ảnh sản phẩm đã thay đổi sau lần lập kế hoạch này. Nút tạo ảnh đang tạm khóa — hãy bấm &ldquo;Xây dựng kế hoạch sáng tạo&rdquo; để cập nhật prompt trước khi xác nhận.
            </p>
          </div>
        )}

        {/* Compact Expandable Review Cards for Every Requested Image */}
        <div
          data-testid="plan-review-cards"
          className="grid grid-cols-1 gap-3 md:grid-cols-2"
        >
          {plan.imagePlans.map((imagePlan, idx) => {
            const compiled = compiledById.get(imagePlan.id) ?? null;
            const presentation =
              compiled?.presentation && typeof compiled.presentation === 'object'
                ? (compiled.presentation as CompiledPromptPresentation)
                : null;
            const bilingual = resolveBilingualPromptReview({
              compiledPrompt: compiled,
              imagePlan,
            });
            const promptText = bilingual.englishPrompt;
            const hasPrompt = promptText.trim().length > 0;
            const activeCardLang: BilingualPromptTab = cardLangByImage[imagePlan.id] ?? 'vi';
            const displayedPromptText =
              activeCardLang === 'vi' ? bilingual.vietnamesePrompt : bilingual.englishPrompt;
            const copyKey = `${imagePlan.id}:${activeCardLang}:${bilingual.promptDigest}`;
            const displayTitle = presentation?.title?.trim() || imagePlan.concept;
            const displayDescription = presentation?.description?.trim() || imagePlan.creativeIntent;
            const role = subjectRoleDisplay(imagePlan.subjectType);
            const RoleIcon = role.icon;

            const bindings = Array.isArray(compiled?.referenceBindings)
              ? (compiled.referenceBindings as ReadonlyArray<{ readonly mediaId?: string }>)
              : [];
            const boundRefs = bindings
              .map((b) => (typeof b.mediaId === 'string' ? refById.get(b.mediaId) : undefined))
              .filter((r): r is ProductReference => Boolean(r));

            const fidelityNotes = extractProductFidelityNotes(
              promptText,
              plan.artDirection?.productStrategy,
            ).map(localizeFidelityConstraintVi);
            const isExpanded = Boolean(expandedCards[imagePlan.id]);
            const ordinalLabel = `Ảnh ${String(idx + 1).padStart(2, '0')}`;

            return (
              <article
                key={imagePlan.id}
                data-testid={`plan-review-card-${imagePlan.id}`}
                className={cn(
                  'flex flex-col justify-between gap-2.5 rounded-xl border bg-card p-3.5 transition-colors',
                  isStale ? 'border-border/70 opacity-85' : 'border-border',
                )}
              >
                <div className="space-y-2">
                  {/* Card Top Meta Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold tabular-nums text-primary">
                        {ordinalLabel}
                      </span>
                      <span
                        data-testid={`plan-review-role-${imagePlan.id}`}
                        className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-surface-raised px-2 py-0.5 text-[11px] font-medium text-foreground-secondary"
                      >
                        <RoleIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                        {role.label}
                      </span>
                    </div>

                    <span
                      data-testid={`plan-review-status-${imagePlan.id}`}
                      className={cn(
                        'inline-flex items-center gap-1 text-[11px] font-medium',
                        !hasPrompt
                          ? 'text-destructive'
                          : isStale
                            ? 'text-warning'
                            : 'text-emerald-700 dark:text-emerald-400',
                      )}
                    >
                      {hasPrompt && !isStale && (
                        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                      )}
                      {!hasPrompt
                        ? 'Thiếu prompt'
                        : isStale
                          ? 'Cần lập lại'
                          : isConfirmed
                            ? 'Đã xác nhận'
                            : 'Sẵn sàng duyệt'}
                    </span>
                  </div>

                  {/* Concept Title & Vietnamese Description */}
                  <div>
                    <h4
                      data-testid={`plan-review-title-${imagePlan.id}`}
                      className="text-sm font-semibold leading-snug text-foreground"
                    >
                      {displayTitle}
                    </h4>
                    <p
                      data-testid={`plan-review-desc-${imagePlan.id}`}
                      className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground"
                    >
                      {displayDescription}
                    </p>
                  </div>

                  {/* Selected Reference Thumbnails */}
                  {boundRefs.length > 0 && (
                    <div
                      data-testid={`plan-review-refs-${imagePlan.id}`}
                      className="flex items-center gap-2 pt-0.5"
                    >
                      <span className="text-[11px] text-muted-foreground">Ảnh tham chiếu:</span>
                      <div className="flex items-center gap-1.5">
                        {boundRefs.map((ref) => (
                          <div
                            key={ref.id}
                            className="h-7 w-7 overflow-hidden rounded-md border border-border/70 bg-white p-0.5 dark:bg-[#171717]"
                            title={ref.name}
                          >
                            <img
                              src={ref.imageUrl}
                              alt={ref.name}
                              className="h-full w-full object-contain"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Relevant Product Fidelity Constraints */}
                  {fidelityNotes.length > 0 && (
                    <div
                      data-testid={`plan-review-fidelity-${imagePlan.id}`}
                      className="flex items-start gap-1.5 rounded-lg border border-border/60 bg-surface-raised/60 px-2.5 py-1.5 text-[11px] leading-snug text-foreground-secondary"
                    >
                      <ShieldCheck
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      <span className="line-clamp-2">{fidelityNotes[0]}</span>
                    </div>
                  )}
                </div>

                {/* Compact Expandable Compiled Prompt Drawer */}
                <Collapsible
                  open={isExpanded}
                  onOpenChange={(open) =>
                    setExpandedCards((prev) => ({ ...prev, [imagePlan.id]: open }))
                  }
                  className="border-t border-border/60 pt-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        data-testid={`plan-review-expand-${imagePlan.id}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        <span>{isExpanded ? 'Thu gọn prompt' : 'Xem ý tưởng & prompt'}</span>
                        <ChevronDown
                          className={cn(
                            'h-3.5 w-3.5 transition-transform duration-150',
                            isExpanded && 'rotate-180',
                          )}
                          aria-hidden="true"
                        />
                      </button>
                    </CollapsibleTrigger>

                    <button
                      type="button"
                      data-testid={`plan-review-inspect-${imagePlan.id}`}
                      onClick={() => openInspectorAt(idx, 'prompt')}
                      className="text-[11px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      Mở chi tiết
                    </button>
                  </div>

                  <CollapsibleContent
                    data-testid={`plan-review-prompt-${imagePlan.id}`}
                    className="mt-2 space-y-2"
                  >
                    {hasPrompt ? (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div
                            role="tablist"
                            aria-label="Ngôn ngữ xem prompt"
                            data-testid={`plan-review-lang-tabs-${imagePlan.id}`}
                            className="inline-flex items-center rounded-lg border border-border/80 bg-surface-raised/80 p-0.5 text-[11px]"
                          >
                            <button
                              type="button"
                              role="tab"
                              aria-selected={activeCardLang === 'vi'}
                              data-testid={`plan-review-tab-vi-${imagePlan.id}`}
                              onClick={() =>
                                setCardLangByImage((prev) => ({ ...prev, [imagePlan.id]: 'vi' }))
                              }
                              className={cn(
                                'rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer',
                                activeCardLang === 'vi'
                                  ? 'bg-card text-foreground shadow-2xs'
                                  : 'text-muted-foreground hover:text-foreground',
                              )}
                            >
                              Tiếng Việt
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={activeCardLang === 'en'}
                              data-testid={`plan-review-tab-en-${imagePlan.id}`}
                              onClick={() =>
                                setCardLangByImage((prev) => ({ ...prev, [imagePlan.id]: 'en' }))
                              }
                              className={cn(
                                'rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer',
                                activeCardLang === 'en'
                                  ? 'bg-card text-foreground shadow-2xs'
                                  : 'text-muted-foreground hover:text-foreground',
                              )}
                            >
                              English (gốc)
                            </button>
                          </div>

                          <button
                            type="button"
                            data-testid={`plan-review-copy-${imagePlan.id}`}
                            onClick={() => {
                              void handleCopyPrompt(copyKey, displayedPromptText);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-[11px] font-medium text-foreground-secondary hover:bg-surface-hover cursor-pointer"
                          >
                            {copiedKey === copyKey ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                                Đã chép
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" aria-hidden="true" />
                                {activeCardLang === 'vi' ? 'Sao chép tiếng Việt' : 'Sao chép tiếng Anh'}
                              </>
                            )}
                          </button>
                        </div>

                        <p
                          data-testid={`plan-review-bilingual-note-${imagePlan.id}`}
                          className="text-[11px] leading-snug text-muted-foreground"
                        >
                          {BILINGUAL_PROMPT_EXPLANATORY_NOTE}
                        </p>

                        {activeCardLang === 'vi' && bilingual.partialTranslationNotice && (
                          <p
                            data-testid={`plan-review-partial-notice-${imagePlan.id}`}
                            className="text-[10.5px] leading-snug text-muted-foreground/90"
                          >
                            {bilingual.partialTranslationNotice}
                          </p>
                        )}

                        <pre
                          key={`${imagePlan.id}-${activeCardLang}-${bilingual.promptDigest}`}
                          data-testid={`plan-review-prompt-text-${imagePlan.id}`}
                          data-prompt-lang={activeCardLang}
                          data-prompt-digest={bilingual.promptDigest}
                          className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-border/80 bg-surface-raised/80 p-2.5 font-sans text-[11.5px] leading-relaxed text-foreground"
                        >
                          {displayedPromptText}
                        </pre>
                      </>
                    ) : (
                      <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 text-xs text-destructive">
                        Chưa có prompt đã biên dịch cho ảnh này.
                      </p>
                    )}
                  </CollapsibleContent>
                </Collapsible>
              </article>
            );
          })}
        </div>
      </div>

      <CreativePromptInspectorDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        plan={plan}
        themeDisplayName={themeDisplayName}
        isStaleOverride={isStale}
        initialIndex={inspectorIndex}
        initialTab={inspectorTab}
        canRunPlanner={canRunPlanner}
        planning={planning}
        confirming={confirming}
        onRunPlanner={onRunPlanner}
        onConfirmPlan={onConfirmPlan}
      />
    </>
  );
}
