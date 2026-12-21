import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Hand,
  Info,
  Package,
  ShieldCheck,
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
import type { ProductReference } from '../model/types';
import { cn } from '@/lib/utils';

export type PromptInspectorTab = 'concept' | 'prompt' | 'technical';

export interface CreativePromptInspectorDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly plan: DesignAdaptiveCampaignPlanDto;
  readonly themeDisplayName: string;
  readonly references: readonly ProductReference[];
  readonly initialIndex: number;
  readonly initialTab: PromptInspectorTab;
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function subjectBadge(subjectType: 'PRODUCT_ONLY' | 'HANDS' | 'HUMAN_MODEL') {
  switch (subjectType) {
    case 'HUMAN_MODEL':
      return { label: 'Có người mẫu AI', icon: User, className: 'border-primary/40 bg-primary/10 text-foreground' };
    case 'HANDS':
      return { label: 'Có tương tác bàn tay', icon: Hand, className: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300' };
    default:
      return { label: 'Chỉ sản phẩm', icon: Package, className: 'border-border bg-surface-raised text-foreground-secondary' };
  }
}

export function CreativePromptInspectorDialog({
  open,
  onOpenChange,
  plan,
  themeDisplayName,
  references,
  initialIndex,
  initialTab,
}: CreativePromptInspectorDialogProps) {
  const imagePlans = plan.imagePlans;
  const [selectedIndex, setSelectedIndex] = useState(initialIndex);
  const [activeTab, setActiveTab] = useState<PromptInspectorTab>(initialTab);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const bounded = Math.max(0, Math.min(imagePlans.length - 1, initialIndex));
    setSelectedIndex(bounded);
    setActiveTab(initialTab);
    setCopiedId(null);
  }, [open, initialIndex, initialTab, imagePlans.length]);

  const safeIndex = Math.max(0, Math.min(imagePlans.length - 1, selectedIndex));
  const currentPlan = imagePlans[safeIndex] ?? null;

  const refById = useMemo(
    () => new Map(references.map((ref) => [ref.id, ref])),
    [references],
  );

  const compiledMap = useMemo(
    () =>
      new Map<string, Record<string, unknown>>(
        (plan.compiledPrompts ?? []).map((item) => [String(item.imageId ?? ''), item]),
      ),
    [plan.compiledPrompts],
  );

  const rankingMap = useMemo(
    () =>
      new Map<string, Record<string, unknown>>(
        (plan.referenceRankings ?? []).map((item) => [String(item.imageId ?? ''), item]),
      ),
    [plan.referenceRankings],
  );

  if (!currentPlan) return null;

  const compiled = compiledMap.get(currentPlan.id) ?? null;
  const ranking = rankingMap.get(currentPlan.id) ?? null;
  const trace =
    compiled?.trace && typeof compiled.trace === 'object'
      ? (compiled.trace as Record<string, unknown>)
      : null;

  const promptText = typeof compiled?.prompt === 'string' ? compiled.prompt : '';
  const serverPromptBytes =
    typeof compiled?.promptBytes === 'number'
      ? compiled.promptBytes
      : typeof trace?.finalPromptBytes === 'number'
        ? trace.finalPromptBytes
        : utf8ByteLength(promptText);
  const maxPromptBytes =
    typeof trace?.maxPromptBytes === 'number' ? trace.maxPromptBytes : 2800;
  const budgetStatus =
    typeof trace?.budgetStatus === 'string' ? trace.budgetStatus : 'WITHIN_BUDGET';
  const includedSections = Array.isArray(trace?.includedSectionIds)
    ? (trace.includedSectionIds as string[])
    : [];
  const omittedSections = Array.isArray(trace?.omittedSectionIds)
    ? (trace.omittedSectionIds as string[])
    : [];
  const compressedSections = Array.isArray(trace?.compressedSectionIds)
    ? (trace.compressedSectionIds as string[])
    : [];
  const referenceBindings = Array.isArray(compiled?.referenceBindings)
    ? (compiled.referenceBindings as Array<Record<string, unknown>>)
    : Array.isArray(ranking?.bindings)
      ? (ranking.bindings as Array<Record<string, unknown>>)
      : [];
  const uncertaintyNote =
    typeof ranking?.uncertaintyNote === 'string' ? ranking.uncertaintyNote : null;

  const subj = subjectBadge(currentPlan.subjectType);
  const SubjIcon = subj.icon;
  const isCopied = copiedId === currentPlan.id;

  const handleCopyPrompt = async () => {
    if (!promptText) return;
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedId(currentPlan.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === currentPlan.id ? null : prev)), 2000);
    } catch {
      // Fallback copy for restricted browser contexts
      const area = document.createElement('textarea');
      area.value = promptText;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopiedId(currentPlan.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === currentPlan.id ? null : prev)), 2000);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="creative-prompt-inspector-dialog"
        className="flex max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-[860px] flex-col gap-0 overflow-hidden border-border bg-card p-0"
      >
        {/* Fixed Header */}
        <DialogHeader className="shrink-0 border-b border-border/80 px-5 py-4 pr-12 text-left">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="font-heading text-base font-bold text-foreground">
              Chi tiết ảnh quảng cáo
            </DialogTitle>
            <span className="rounded-md border border-border bg-surface-raised px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">
              Chưa tạo ảnh
            </span>
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            {themeDisplayName} · {imagePlans.length} ảnh · Ý tưởng ảnh và prompt biên dịch sẵn sàng cho Bước 3
          </DialogDescription>
        </DialogHeader>

        {/* Image Selector Bar */}
        <div
          role="tablist"
          aria-label="Chọn ảnh trong chiến dịch"
          data-testid="inspector-image-selector"
          className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border/70 bg-surface-raised/60 px-5 py-2.5"
        >
          {imagePlans.map((item, idx) => {
            const active = idx === safeIndex;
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
                  'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold tabular-nums transition-colors cursor-pointer',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
                    : 'border-border bg-card text-foreground-secondary hover:border-border-strong hover:text-foreground',
                )}
              >
                Ảnh 0{idx + 1}
              </button>
            );
          })}
        </div>

        {/* Scrollable Content Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {/* Selected Image Header Summary */}
          <div className="flex flex-wrap items-start justify-between gap-2 pb-3">
            <div className="min-w-0 flex-1">
              <h3
                data-testid="inspector-concept-title"
                className="font-heading text-sm font-bold text-foreground sm:text-base"
              >
                {currentPlan.concept}
              </h3>
              <p className="mt-0.5 text-xs leading-relaxed text-foreground-secondary">
                {currentPlan.creativeIntent}
              </p>
            </div>
            <span
              data-testid="inspector-subject-badge"
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium',
                subj.className,
              )}
            >
              <SubjIcon className="h-3.5 w-3.5" aria-hidden="true" />
              {subj.label}
            </span>
          </div>

          {/* 3-Tab Inspector: Concept | Prompt | Kỹ thuật */}
          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(value as PromptInspectorTab)}
            className="w-full"
          >
            <TabsList className="grid w-full grid-cols-3 bg-surface-raised">
              <TabsTrigger value="concept" data-testid="inspector-tab-concept" className="text-xs">
                Concept
              </TabsTrigger>
              <TabsTrigger value="prompt" data-testid="inspector-tab-prompt" className="text-xs">
                Prompt
              </TabsTrigger>
              <TabsTrigger value="technical" data-testid="inspector-tab-technical" className="text-xs">
                Kỹ thuật
              </TabsTrigger>
            </TabsList>

            {/* TAB 1: CONCEPT */}
            <TabsContent value="concept" data-testid="inspector-panel-concept" className="mt-3 space-y-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="rounded-xl border border-border/80 bg-surface-raised/60 p-3 sm:col-span-2">
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Ý tưởng ảnh · Bối cảnh
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-foreground">
                    {currentPlan.scene}
                  </p>
                </div>

                <div className="rounded-xl border border-border/80 bg-surface-raised/60 p-3">
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Vị trí sản phẩm
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-foreground">
                    {currentPlan.productPlacement}
                  </p>
                </div>

                <div className="rounded-xl border border-border/80 bg-surface-raised/60 p-3">
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Góc máy & khung hình
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-foreground">
                    {currentPlan.camera}
                  </p>
                </div>

                <div className="rounded-xl border border-border/80 bg-surface-raised/60 p-3">
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Bố cục
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-foreground">
                    {currentPlan.composition}
                  </p>
                </div>

                <div className="rounded-xl border border-border/80 bg-surface-raised/60 p-3">
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Ánh sáng
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-foreground">
                    {currentPlan.lighting}
                  </p>
                </div>

                {currentPlan.humanInteraction && (
                  <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 sm:col-span-2">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wide text-foreground">
                      Tương tác con người
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-foreground-secondary">
                      {currentPlan.humanInteraction}
                    </p>
                  </div>
                )}

                <div className="rounded-xl border border-border/80 bg-surface-raised/60 p-3 sm:col-span-2">
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Định hướng ảnh tham chiếu sản phẩm
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-foreground-secondary">
                    {currentPlan.referenceIntent}
                  </p>
                  {currentPlan.fidelityNotes && (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Bảo toàn nhận diện: {currentPlan.fidelityNotes}
                    </p>
                  )}
                </div>
              </div>
            </TabsContent>

            {/* TAB 2: PROMPT */}
            <TabsContent value="prompt" data-testid="inspector-panel-prompt" className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-surface-raised/60 px-3 py-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-2 text-foreground-secondary">
                  <span className="font-semibold text-foreground">Prompt tạo ảnh đã biên dịch</span>
                  <span aria-hidden="true">·</span>
                  <span data-testid="inspector-prompt-bytes" className="font-mono tabular-nums text-foreground">
                    {serverPromptBytes} / {maxPromptBytes} bytes UTF-8
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="inspector-copy-prompt"
                  disabled={!promptText}
                  onClick={() => { void handleCopyPrompt(); }}
                  className="h-7 gap-1.5 px-2.5 text-xs"
                >
                  {isCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      Đã sao chép
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Sao chép prompt
                    </>
                  )}
                </Button>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-border/70 bg-card px-3 py-2 text-[11px] text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Nguồn gốc: Quyết định sáng tạo từ AI Planner → Kế hoạch đã kiểm định → Biên dịch xác định ({plan.compilerVersion ?? 'chưa có'}) kết hợp hồ sơ sản phẩm, quy tắc bảo toàn và cấu hình FLUX Worker. Chỉ đọc.
                </span>
              </div>

              {promptText ? (
                <pre
                  data-testid="inspector-compiled-prompt-text"
                  className="select-text whitespace-pre-wrap break-words rounded-xl border border-border bg-surface-raised p-3.5 font-mono text-[11.5px] leading-relaxed text-foreground"
                >
                  {promptText}
                </pre>
              ) : (
                <p className="rounded-xl border border-border bg-surface-raised p-4 text-xs text-muted-foreground">
                  Chưa có prompt biên dịch cho ảnh này.
                </p>
              )}
            </TabsContent>

            {/* TAB 3: TECHNICAL */}
            <TabsContent value="technical" data-testid="inspector-panel-technical" className="mt-3 space-y-3">
              {/* Metadata Summary Grid */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-xl border border-border/80 bg-surface-raised/60 p-2.5">
                  <p className="text-[10px] font-semibold uppercase text-muted-foreground">Planner</p>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-foreground" title={plan.plannerPromptVersion ?? undefined}>
                    {plan.plannerPromptVersion ?? 'Không có'}
                  </p>
                </div>
                <div className="rounded-xl border border-border/80 bg-surface-raised/60 p-2.5">
                  <p className="text-[10px] font-semibold uppercase text-muted-foreground">Compiler</p>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-foreground" title={plan.compilerVersion ?? undefined}>
                    {plan.compilerVersion ?? 'Không có'}
                  </p>
                </div>
                <div className="rounded-xl border border-border/80 bg-surface-raised/60 p-2.5">
                  <p className="text-[10px] font-semibold uppercase text-muted-foreground">Độ phân giải</p>
                  <p className="mt-0.5 font-mono text-[11px] text-foreground">1024 × 1024 (1:1)</p>
                </div>
                <div className="rounded-xl border border-border/80 bg-surface-raised/60 p-2.5">
                  <p className="text-[10px] font-semibold uppercase text-muted-foreground">Dung lượng Prompt</p>
                  <p className="mt-0.5 font-mono text-[11px] tabular-nums text-foreground">
                    {serverPromptBytes} / {maxPromptBytes} B
                  </p>
                </div>
              </div>

              {/* Bound Product Reference Thumbnails */}
              <div className="rounded-xl border border-border/80 bg-surface-raised/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Ảnh tham chiếu sản phẩm đã gắn ({referenceBindings.length} / 2 tối đa)
                  </p>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    Profile: flux3-klein-int8-convrot-s2-4
                  </span>
                </div>

                {referenceBindings.length > 0 ? (
                  <div
                    data-testid="inspector-reference-bindings"
                    className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2"
                  >
                    {referenceBindings.map((binding, idx) => {
                      const mediaId = String(binding.mediaId ?? '');
                      const slot = Number(binding.slot ?? idx + 1);
                      const role = String(binding.role ?? 'UNCLASSIFIED');
                      const rationale = String(binding.rationale ?? '');
                      const sha = String(binding.sha256 ?? '');
                      const matchedRef = refById.get(mediaId);
                      return (
                        <div
                          key={`${mediaId}-${slot}`}
                          data-testid={`inspector-ref-binding-${slot}`}
                          className="flex items-start gap-2.5 rounded-lg border border-border bg-card p-2.5"
                        >
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border/70 bg-white p-0.5 dark:bg-[#171717]">
                            {matchedRef?.imageUrl ? (
                              <img
                                src={matchedRef.imageUrl}
                                alt={`Ảnh tham chiếu sản phẩm slot ${slot}`}
                                className="max-h-full max-w-full object-contain"
                              />
                            ) : (
                              <span className="text-[9px] text-muted-foreground">Ref {slot}</span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5 text-[11px]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-semibold text-foreground">
                                Slot {slot} → &lt;ref_image_{slot - 1}&gt;
                              </span>
                              <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[9.5px] text-muted-foreground">
                                {role}
                              </span>
                            </div>
                            <p className="truncate text-[10.5px] text-foreground-secondary">
                              {matchedRef?.name ?? mediaId}
                            </p>
                            {sha && (
                              <p className="font-mono text-[9.5px] text-muted-foreground">
                                sha256: {sha.slice(0, 12)}…
                              </p>
                            )}
                            {rationale && (
                              <p className="text-[10.5px] leading-snug text-muted-foreground">
                                {rationale}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Không có thông tin gắn ảnh tham chiếu.
                  </p>
                )}

                {uncertaintyNote && (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Lưu ý tham chiếu: {uncertaintyNote}
                  </p>
                )}
              </div>

              {/* Compiler Sections & Validation Status */}
              <div className="rounded-xl border border-border/80 bg-surface-raised/60 p-3 text-[11px] space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold uppercase tracking-wide text-muted-foreground">
                    Trạng thái biên dịch & kiểm định
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {budgetStatus}
                  </span>
                </div>
                <p className="text-foreground-secondary">
                  <strong className="text-foreground">Phần đã đưa vào:</strong>{' '}
                  {includedSections.length > 0 ? includedSections.join(', ') : 'Không có dữ liệu'}
                </p>
                <p className="text-foreground-secondary">
                  <strong className="text-foreground">Phần lược bỏ / nén:</strong>{' '}
                  {omittedSections.length === 0 && compressedSections.length === 0
                    ? 'Không (vừa trọn giới hạn 2800 bytes)'
                    : `Lược bỏ: ${omittedSections.join(', ') || 'không'} · Nén gọn: ${compressedSections.join(', ') || 'không'}`}
                </p>
                {plan.validationTrace && (
                  <p className="text-foreground-secondary">
                    <strong className="text-foreground">Kiểm định ngữ nghĩa:</strong>{' '}
                    {plan.validationTrace.valid ? 'Đạt (VALID)' : 'Không đạt'}
                  </p>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </div>

        {/* Fixed Navigation Footer */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border/80 bg-card px-5 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="inspector-prev-image"
            disabled={safeIndex <= 0}
            onClick={() => {
              setSelectedIndex((idx) => Math.max(0, idx - 1));
              setCopiedId(null);
            }}
            className="gap-1 text-xs"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Ảnh trước
          </Button>
          <span
            data-testid="inspector-position-indicator"
            className="font-mono text-xs font-semibold tabular-nums text-muted-foreground"
          >
            {safeIndex + 1} / {imagePlans.length}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="inspector-next-image"
            disabled={safeIndex >= imagePlans.length - 1}
            onClick={() => {
              setSelectedIndex((idx) => Math.min(imagePlans.length - 1, idx + 1));
              setCopiedId(null);
            }}
            className="gap-1 text-xs"
          >
            Ảnh tiếp
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
