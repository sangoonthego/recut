import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Hand,
  LayoutGrid,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  Sun,
  User,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { DesignAdaptiveCampaignPlanDto } from '@/api/design-generation';
import {
  BILINGUAL_PROMPT_EXPLANATORY_NOTE,
  resolveBilingualPromptReview,
} from '../model/bilingual-prompt-review';
import { cn } from '@/lib/utils';

export type PromptInspectorTab = 'concept' | 'prompt';
export type PromptDisplayLanguage = 'vi' | 'original';

interface CompiledPromptPresentation {
  readonly locale?: string;
  readonly title?: string;
  readonly description?: string;
  readonly scene?: string;
  readonly composition?: string;
  readonly camera?: string;
  readonly lighting?: string;
  readonly humanInteraction?: string;
  readonly promptInterpretationKind?: string;
  readonly promptInterpretation?: string;
  readonly languageFallbackReason?: string | null;
}

export interface CreativePromptInspectorDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly plan: DesignAdaptiveCampaignPlanDto;
  readonly themeDisplayName: string;
  readonly isStaleOverride?: boolean;
  readonly initialIndex?: number;
  readonly initialTab?: PromptInspectorTab;
  readonly canRunPlanner?: boolean;
  readonly planning?: boolean;
  readonly confirming?: boolean;
  readonly onRunPlanner?: () => void;
  readonly onConfirmPlan?: () => void;
}

function subjectDisplay(subjectType: 'PRODUCT_ONLY' | 'HANDS' | 'HUMAN_MODEL') {
  switch (subjectType) {
    case 'HUMAN_MODEL':
      return { label: 'Người mẫu AI', icon: User };
    case 'HANDS':
      return { label: 'Tương tác bàn tay', icon: Hand };
    default:
      return { label: 'Chỉ sản phẩm', icon: Package };
  }
}

function readCompiledPresentation(compiled: Record<string, unknown> | null): CompiledPromptPresentation | null {
  if (!compiled || !compiled.presentation || typeof compiled.presentation !== 'object') {
    return null;
  }
  return compiled.presentation as CompiledPromptPresentation;
}

export function CreativePromptInspectorDialog({
  open,
  onOpenChange,
  plan,
  themeDisplayName,
  isStaleOverride,
  initialIndex = 0,
  initialTab = 'concept',
  canRunPlanner = true,
  planning = false,
  confirming = false,
  onRunPlanner,
  onConfirmPlan,
}: CreativePromptInspectorDialogProps) {
  const imagePlans = plan.imagePlans;
  const [selectedIndex, setSelectedIndex] = useState(initialIndex);
  const [activeTab, setActiveTab] = useState<PromptInspectorTab>(initialTab);
  const [promptLang, setPromptLang] = useState<PromptDisplayLanguage>('vi');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [replanConfirmOpen, setReplanConfirmOpen] = useState(false);

  const compiledMap = useMemo(
    () =>
      new Map<string, Record<string, unknown>>(
        (plan.compiledPrompts ?? []).map((item) => [String(item.imageId ?? ''), item]),
      ),
    [plan.compiledPrompts],
  );

  useEffect(() => {
    if (!open) return;
    const bounded = Math.max(0, Math.min(imagePlans.length - 1, initialIndex));
    setSelectedIndex(bounded);
    setActiveTab(initialTab);
    setCopiedId(null);
    setReplanConfirmOpen(false);
    // Always default to Vietnamese review language; canonical English remains accessible via "English (gốc)"
    setPromptLang('vi');
  }, [open, initialIndex, initialTab, imagePlans, compiledMap]);

  const safeIndex = Math.max(0, Math.min(imagePlans.length - 1, selectedIndex));
  const currentPlan = imagePlans[safeIndex] ?? null;

  if (!currentPlan) return null;

  const compiled = compiledMap.get(currentPlan.id) ?? null;
  const presentation = readCompiledPresentation(compiled);
  const bilingual = resolveBilingualPromptReview({
    compiledPrompt: compiled,
    imagePlan: currentPlan,
  });
  const promptText = bilingual.englishPrompt;
  const viPromptInterpretation = bilingual.vietnamesePrompt || null;

  const isStale = isStaleOverride ?? plan.compatibilityStatus === 'STALE';
  const isConfirmed = plan.status === 'PLAN_CONFIRMED' && !isStale;
  const isReviewReady = plan.status === 'PLAN_REVIEW' && !isStale;

  const displayTitle = presentation?.title?.trim() || currentPlan.concept;
  const displayDescription = presentation?.description?.trim() || currentPlan.creativeIntent;
  const displayScene =
    presentation?.scene?.trim()
    || (currentPlan.productPlacement ? `${currentPlan.scene} ${currentPlan.productPlacement}` : currentPlan.scene);
  const displayComposition = presentation?.composition?.trim() || currentPlan.composition;
  const displayCamera = presentation?.camera?.trim() || currentPlan.camera;
  const displayLighting = presentation?.lighting?.trim() || currentPlan.lighting;
  const displayHumanInteraction =
    presentation?.humanInteraction?.trim() || currentPlan.humanInteraction || null;

  const subj = subjectDisplay(currentPlan.subjectType);
  const SubjIcon = subj.icon;
  const showingViPrompt = promptLang === 'vi' && Boolean(viPromptInterpretation);
  const activeCopyText = showingViPrompt ? (viPromptInterpretation ?? '') : promptText;
  const activeCopyKey = `${currentPlan.id}:${promptLang}:${bilingual.promptDigest}`;
  const isCopied = copiedId === activeCopyKey;

  const handleCopyActivePrompt = async () => {
    if (!activeCopyText) return;
    try {
      await navigator.clipboard.writeText(activeCopyText);
      setCopiedId(activeCopyKey);
      window.setTimeout(() => setCopiedId((prev) => (prev === activeCopyKey ? null : prev)), 2000);
    } catch {
      const area = document.createElement('textarea');
      area.value = activeCopyText;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopiedId(activeCopyKey);
      window.setTimeout(() => setCopiedId((prev) => (prev === activeCopyKey ? null : prev)), 2000);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="creative-prompt-inspector-dialog"
        className="flex h-[min(88vh,740px)] max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-[1040px] flex-col gap-0 overflow-hidden border-border bg-card p-0"
      >
        {/* Fixed Header */}
        <DialogHeader className="shrink-0 border-b border-border/80 px-5 py-4 pr-12 text-left sm:px-6">
          <DialogTitle className="font-heading text-[22px] font-semibold leading-tight tracking-tight text-foreground sm:text-2xl">
            Kế hoạch sáng tạo
          </DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-muted-foreground">
            {themeDisplayName} · {imagePlans.length} ảnh
          </DialogDescription>
        </DialogHeader>

        {/* Mobile Horizontal Image Selector (< md) */}
        <div
          role="tablist"
          aria-label="Chọn ảnh trong kế hoạch"
          data-testid="inspector-mobile-image-selector"
          className="flex shrink-0 gap-2 overflow-x-auto border-b border-border/70 bg-surface-raised/50 px-4 py-2.5 md:hidden"
        >
          {imagePlans.map((item, idx) => {
            const active = idx === safeIndex;
            const num = String(idx + 1).padStart(2, '0');
            const itemPres = readCompiledPresentation(compiledMap.get(item.id) ?? null);
            const navTitle = itemPres?.title?.trim() || item.concept;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`inspector-mobile-nav-${idx + 1}`}
                onClick={() => {
                  setSelectedIndex(idx);
                  setCopiedId(null);
                }}
                className={cn(
                  'flex shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-[13px] transition-colors cursor-pointer',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'border-primary bg-primary/10 font-medium text-foreground'
                    : 'border-border bg-card text-foreground-secondary hover:text-foreground',
                )}
              >
                <span className={cn('tabular-nums font-medium', active ? 'text-primary' : 'text-muted-foreground')}>
                  {num}
                </span>
                <span className="max-w-[140px] truncate">{navTitle}</span>
              </button>
            );
          })}
        </div>

        {/* Master-Detail Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[270px_minmax(0,1fr)] lg:grid-cols-[296px_minmax(0,1fr)]">
          {/* Desktop Left Navigation Rail (Master) */}
          <nav
            role="tablist"
            aria-label="Danh sách ý tưởng ảnh"
            aria-orientation="vertical"
            data-testid="inspector-image-selector"
            className="hidden min-h-0 overflow-y-auto border-r border-border/80 bg-surface-raised/40 p-3 md:flex md:flex-col md:gap-1"
          >
            {imagePlans.map((item, idx) => {
              const active = idx === safeIndex;
              const num = String(idx + 1).padStart(2, '0');
              const navSubj = subjectDisplay(item.subjectType);
              const NavIcon = navSubj.icon;
              const itemPres = readCompiledPresentation(compiledMap.get(item.id) ?? null);
              const navTitle = itemPres?.title?.trim() || item.concept;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`inspector-nav-${item.id}`}
                  onClick={() => {
                    setSelectedIndex(idx);
                    setCopiedId(null);
                  }}
                  className={cn(
                    'group relative flex w-full flex-col gap-1 rounded-xl border px-3.5 py-3 text-left transition-colors cursor-pointer',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active
                      ? 'border-primary/45 bg-primary/8 text-foreground'
                      : 'border-transparent bg-transparent text-foreground-secondary hover:bg-surface-hover/70 hover:text-foreground',
                  )}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-2.5 left-0 top-2.5 w-[3px] rounded-r-full bg-primary"
                    />
                  )}
                  <span
                    className={cn(
                      'text-xs font-medium tabular-nums',
                      active ? 'text-primary' : 'text-muted-foreground',
                    )}
                  >
                    {num}
                  </span>
                  <span className="line-clamp-2 text-[13.5px] font-medium leading-snug text-foreground">
                    {navTitle}
                  </span>
                  <span className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <NavIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{navSubj.label}</span>
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Right Detail Panel */}
          <div
            data-testid="inspector-detail-panel"
            className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto px-5 py-5 sm:px-7 sm:py-6"
          >
            {/* Stale notice inside dialog if applicable */}
            {isStale && (
              <div
                role="status"
                data-testid="inspector-stale-notice"
                className="mb-4 flex items-start gap-2.5 rounded-xl border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[13px] text-foreground"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                <p className="leading-snug text-foreground-secondary">
                  Bạn đã thay đổi cấu hình. Hãy tạo lại kế hoạch để cập nhật ý tưởng cho bộ ảnh.
                </p>
              </div>
            )}

            {/* Selected Image Title & Concise Intent */}
            <div className="space-y-1.5">
              <h3
                data-testid="inspector-concept-title"
                className="font-heading text-[17px] font-semibold leading-snug text-foreground sm:text-lg"
              >
                {displayTitle}
              </h3>
              <p
                data-testid="inspector-subject-label"
                className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground"
              >
                <SubjIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{subj.label}</span>
              </p>
              {displayDescription && (
                <p className="pt-1 text-sm leading-relaxed text-foreground-secondary">
                  {displayDescription}
                </p>
              )}
            </div>

            {/* Exactly 2 Content Tabs: Ý tưởng | Prompt */}
            <Tabs
              value={activeTab}
              onValueChange={(value) => setActiveTab(value as PromptInspectorTab)}
              className="mt-5 flex min-h-0 flex-1 flex-col"
            >
              <TabsList
                data-testid="inspector-tabs-list"
                className="inline-flex h-10 w-fit shrink-0 items-center gap-1 rounded-xl border border-border/80 bg-surface-raised/80 p-1"
              >
                <TabsTrigger
                  value="concept"
                  data-testid="inspector-tab-concept"
                  className="rounded-lg px-4 text-[13px] font-medium data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
                >
                  Ý tưởng
                </TabsTrigger>
                <TabsTrigger
                  value="prompt"
                  data-testid="inspector-tab-prompt"
                  className="rounded-lg px-4 text-[13px] font-medium data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
                >
                  Prompt
                </TabsTrigger>
              </TabsList>

              {/* TAB 1: Ý TƯỞNG (CONCEPT) */}
              <TabsContent
                value="concept"
                data-testid="inspector-panel-concept"
                className="mt-5 space-y-6 focus-visible:outline-none"
              >
                <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Bối cảnh</span>
                    </div>
                    <p className="text-sm leading-relaxed text-foreground">
                      {displayScene}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Bố cục</span>
                    </div>
                    <p className="text-sm leading-relaxed text-foreground">
                      {displayComposition}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Góc máy</span>
                    </div>
                    <p className="text-sm leading-relaxed text-foreground">
                      {displayCamera}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Ánh sáng</span>
                    </div>
                    <p className="text-sm leading-relaxed text-foreground">
                      {displayLighting}
                    </p>
                  </div>
                </div>

                {displayHumanInteraction && (
                  <div className="space-y-1.5 border-t border-border/70 pt-4">
                    <p className="text-xs font-medium text-muted-foreground">
                      Tương tác con người
                    </p>
                    <p className="text-sm leading-relaxed text-foreground">
                      {displayHumanInteraction}
                    </p>
                  </div>
                )}
              </TabsContent>

              {/* TAB 2: PROMPT */}
              <TabsContent
                value="prompt"
                data-testid="inspector-panel-prompt"
                className="mt-5 flex min-h-0 flex-1 flex-col gap-3 focus-visible:outline-none"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div
                      role="tablist"
                      aria-label="Ngôn ngữ hiển thị prompt"
                      data-testid="prompt-language-selector"
                      className="inline-flex items-center rounded-lg border border-border/80 bg-surface-raised/80 p-0.5 text-xs"
                    >
                      <button
                        type="button"
                        role="tab"
                        data-testid="prompt-lang-vi"
                        aria-selected={promptLang === 'vi'}
                        aria-pressed={promptLang === 'vi'}
                        onClick={() => setPromptLang('vi')}
                        className={cn(
                          'rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer',
                          promptLang === 'vi'
                            ? 'bg-card text-foreground shadow-2xs'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        Tiếng Việt
                      </button>
                      <button
                        type="button"
                        role="tab"
                        data-testid="prompt-lang-original"
                        aria-selected={promptLang === 'original'}
                        aria-pressed={promptLang === 'original'}
                        onClick={() => setPromptLang('original')}
                        className={cn(
                          'rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer',
                          promptLang === 'original'
                            ? 'bg-card text-foreground shadow-2xs'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        English (gốc)
                      </button>
                    </div>

                    <span
                      data-testid="prompt-view-label"
                      className="text-xs font-medium text-muted-foreground"
                    >
                      {showingViPrompt
                        ? 'Bản tiếng Việt đầy đủ'
                        : 'Prompt tiếng Anh gốc'}
                    </span>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="inspector-copy-prompt"
                    disabled={!activeCopyText}
                    onClick={() => { void handleCopyActivePrompt(); }}
                    className="h-8 gap-1.5 px-3 text-xs font-medium"
                  >
                    {isCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        Đã sao chép
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        {showingViPrompt ? 'Sao chép bản tiếng Việt' : 'Sao chép prompt tiếng Anh'}
                      </>
                    )}
                  </Button>
                </div>

                <p
                  data-testid="inspector-bilingual-note"
                  className="text-xs leading-relaxed text-muted-foreground"
                >
                  {BILINGUAL_PROMPT_EXPLANATORY_NOTE}
                </p>

                {showingViPrompt && bilingual.partialTranslationNotice && (
                  <p
                    data-testid="prompt-language-limitation-notice"
                    className="text-xs leading-relaxed text-muted-foreground"
                  >
                    {bilingual.partialTranslationNotice}
                  </p>
                )}

                {showingViPrompt ? (
                  <div
                    key={`${currentPlan.id}-vi-${bilingual.promptDigest}`}
                    data-testid="inspector-vietnamese-prompt-text"
                    data-prompt-digest={bilingual.promptDigest}
                    className="select-text whitespace-pre-wrap break-words rounded-xl border border-border/80 bg-surface-raised/60 px-5 py-4 text-left font-sans text-sm font-normal leading-[1.65] text-foreground"
                  >
                    {viPromptInterpretation}
                  </div>
                ) : promptText ? (
                  <div
                    key={`${currentPlan.id}-en-${bilingual.promptDigest}`}
                    data-testid="inspector-compiled-prompt-text"
                    data-prompt-digest={bilingual.promptDigest}
                    className="select-text whitespace-pre-wrap break-words rounded-xl border border-border/80 bg-surface-raised/60 px-5 py-4 text-left font-sans text-sm font-normal leading-[1.65] text-foreground"
                  >
                    {promptText}
                  </div>
                ) : (
                  <p className="rounded-xl border border-border/80 bg-surface-raised/60 px-5 py-4 text-sm text-muted-foreground">
                    Chưa có prompt cho ảnh này.
                  </p>
                )}
              </TabsContent>
            </Tabs>
          </div>
        </div>

        {/* Inline Replan Confirmation Bar (no nested modal!) */}
        {replanConfirmOpen && onRunPlanner && (
          <div
            role="status"
            data-testid="try-another-idea-confirm-bar"
            className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border/80 bg-surface-raised/70 px-5 py-2.5 text-xs sm:px-6"
          >
            <p className="text-foreground-secondary">
              AI sẽ đề xuất bộ ý tưởng mới dựa trên cấu hình hiện tại.
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setReplanConfirmOpen(false)}
                className="h-7 px-2.5 text-xs"
              >
                Hủy
              </Button>
              <Button
                type="button"
                size="sm"
                data-testid="confirm-try-another-idea"
                disabled={!canRunPlanner || planning || confirming}
                onClick={() => {
                  setReplanConfirmOpen(false);
                  onOpenChange(false);
                  onRunPlanner();
                }}
                className="h-7 bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
              >
                Tạo ý tưởng mới
              </Button>
            </div>
          </div>
        )}

        {/* Stable Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border/80 bg-card px-5 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <span
              data-testid="dialog-plan-status"
              className={cn(
                'inline-flex items-center gap-1.5 text-[13px] font-medium',
                isConfirmed
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : isStale
                    ? 'text-warning'
                    : 'text-foreground-secondary',
              )}
            >
              {isConfirmed ? (
                <>
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Đã xác nhận
                </>
              ) : isStale ? (
                <>
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Cần cập nhật
                </>
              ) : (
                'Chờ xác nhận'
              )}
            </span>

            {onRunPlanner && (
              isStale ? (
                <Button
                  type="button"
                  size="sm"
                  data-testid="rerun-adaptive-planner-button"
                  disabled={!canRunPlanner || planning || confirming}
                  onClick={() => {
                    onOpenChange(false);
                    onRunPlanner();
                  }}
                  className="h-8 gap-1.5 bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Tạo lại kế hoạch
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid="try-another-idea-button"
                  disabled={!canRunPlanner || planning || confirming}
                  onClick={() => setReplanConfirmOpen((prev) => !prev)}
                  className="h-8 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Thử ý tưởng khác
                </Button>
              )
            )}
          </div>

          <div className="flex items-center gap-2">
            {isReviewReady && onConfirmPlan && (
              <Button
                type="button"
                size="sm"
                data-testid="confirm-adaptive-plan-button"
                disabled={confirming || planning}
                onClick={onConfirmPlan}
                className="h-9 gap-1.5 bg-primary px-4 text-[13px] font-medium text-primary-foreground hover:bg-primary/90"
              >
                {confirming ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Xác nhận kế hoạch
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="close-campaign-plan-dialog"
              onClick={() => onOpenChange(false)}
              className="h-9 px-4 text-[13px] font-medium"
            >
              Đóng
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
