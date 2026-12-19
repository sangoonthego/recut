import { useMemo, useState } from 'react';
import { ScanEye } from 'lucide-react';
import type { DesignCampaignDto, DesignDecisionDto } from '@/api/design-generation';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { DesignProductProfile } from '../model/types';
import type { LiveArtifactViewState } from '../services/live/response-mapper';
import { ProductAttributeGroup } from './review/ProductAttributeGroup';
import { ProductAttributeRow, ProductMissingAttributeRow } from './review/ProductAttributeRow';
import { ProductEvidenceInspector } from './review/ProductEvidenceInspector';
import { ProductReviewHeader } from './review/ProductReviewHeader';
import {
  PRODUCT_FACT_LABELS,
  computeReviewProgress,
  groupProductReviewItems,
  isDecisionComplete,
  resolveSelectedReviewTarget,
  type DesignAnalysisDto,
  type ReviewSelection,
} from './review/product-review-model';

export interface LiveFactReviewProps {
  readonly analysis: DesignAnalysisDto;
  readonly references: DesignCampaignDto['references'];
  readonly decisions: DesignDecisionDto[];
  readonly change: (decisions: DesignDecisionDto[]) => void;
  readonly busy: boolean;
  readonly mediaStates?: Readonly<Record<string, LiveArtifactViewState>>;
  readonly userProduct?: Pick<DesignProductProfile, 'brand' | 'name' | 'category'> | null;
}

export function LiveFactReview({
  analysis,
  decisions,
  change,
  references,
  busy,
  mediaStates,
  userProduct,
}: LiveFactReviewProps) {
  const groups = useMemo(() => groupProductReviewItems(analysis), [analysis]);
  const progress = useMemo(() => computeReviewProgress(analysis, decisions), [analysis, decisions]);
  const [rawSelection, setRawSelection] = useState<ReviewSelection | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  const selection = useMemo(
    () => resolveSelectedReviewTarget(analysis, groups, rawSelection),
    [analysis, groups, rawSelection],
  );

  const decisionByFactId = useMemo(
    () => new Map(decisions.map((item) => [item.factId, item])),
    [decisions],
  );

  const selectedFact = useMemo(() => {
    if (selection?.kind !== 'fact') return null;
    return analysis.facts.find((f) => f.factId === selection.factId) ?? null;
  }, [analysis.facts, selection]);

  const selectedMissingField = selection?.kind === 'missing' ? selection.field : null;

  const updateDecision = (next: DesignDecisionDto) => {
    change([...decisions.filter((item) => item.factId !== next.factId), next]);
  };

  const hasAnyItems = groups.length > 0;
  const selectedLabel = selectedFact
    ? PRODUCT_FACT_LABELS[selectedFact.field]
    : selectedMissingField
      ? PRODUCT_FACT_LABELS[selectedMissingField]
      : null;

  return (
    <TooltipProvider delayDuration={250}>
      <section
        data-testid="design-fact-review"
        aria-label="Kết quả nhận diện sản phẩm"
        className="recut-review-reveal space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5"
      >
        <ProductReviewHeader progress={progress} hasFacts={analysis.facts.length > 0} />

        {!hasAnyItems ? (
          <div
            data-testid="product-review-empty-state"
            className="rounded-lg border border-dashed border-border-strong/80 bg-background/40 px-4 py-6 text-center text-xs text-muted-foreground"
          >
            Không có thuộc tính bổ sung nào từ phân tích ảnh. Bạn có thể kiểm tra thông tin sản phẩm phía trên và xác nhận để tiếp tục.
          </div>
        ) : (
          <>
            {/* Mobile / Tablet Evidence Drawer Trigger (< lg) */}
            {selectedLabel && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-surface-raised/60 px-3 py-2 lg:hidden">
                <div className="min-w-0 text-xs">
                  <span className="text-muted-foreground">Đang chọn: </span>
                  <span className="font-medium text-foreground">{selectedLabel}</span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="mobile-evidence-trigger"
                  onClick={() => setMobileInspectorOpen(true)}
                  className="h-7 shrink-0 gap-1.5 px-2.5 text-xs"
                >
                  <ScanEye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Xem bằng chứng</span>
                </Button>
              </div>
            )}

            {/* Desktop Two-Column Workspace: ~66% Left Attributes / ~34% Right Evidence Inspector */}
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(290px,34%)]">
              {/* Left Column: Grouped Product Attributes */}
              <div data-testid="product-review-groups" className="min-w-0 space-y-3">
                {groups.map((group) => {
                  const isMissingGroup = group.id === 'missing';
                  const itemCount = isMissingGroup
                    ? group.missingFields.length
                    : group.facts.length;
                  const unresolvedCount = isMissingGroup
                    ? 0
                    : group.facts.filter((fact) => !isDecisionComplete(decisionByFactId.get(fact.factId))).length;

                  return (
                    <ProductAttributeGroup
                      key={group.id}
                      id={group.id}
                      title={group.title}
                      itemCount={itemCount}
                      unresolvedCount={unresolvedCount}
                      defaultOpen
                    >
                      {group.facts.map((fact) => (
                        <ProductAttributeRow
                          key={fact.factId}
                          fact={fact}
                          decision={decisionByFactId.get(fact.factId)}
                          isSelected={selection?.kind === 'fact' && selection.factId === fact.factId}
                          busy={busy}
                          userProduct={userProduct}
                          onSelect={() => setRawSelection({ kind: 'fact', factId: fact.factId })}
                          onDecisionChange={updateDecision}
                          onOpenMobileEvidence={() => setMobileInspectorOpen(true)}
                        />
                      ))}

                      {group.missingFields.map((field) => (
                        <ProductMissingAttributeRow
                          key={field}
                          field={field}
                          isSelected={selection?.kind === 'missing' && selection.field === field}
                          onSelect={() => setRawSelection({ kind: 'missing', field })}
                        />
                      ))}
                    </ProductAttributeGroup>
                  );
                })}
              </div>

              {/* Right Column: Contextual Evidence Inspector (Desktop lg+) */}
              <div className="hidden min-w-0 lg:block lg:sticky lg:top-16 lg:self-start">
                <ProductEvidenceInspector
                  selectedFact={selectedFact}
                  selectedMissingField={selectedMissingField}
                  selectedDecision={selectedFact ? decisionByFactId.get(selectedFact.factId) : undefined}
                  references={references}
                  mediaStates={mediaStates}
                />
              </div>
            </div>

            {/* Mobile / Tablet Evidence Sheet (< lg) */}
            <Sheet open={mobileInspectorOpen} onOpenChange={setMobileInspectorOpen}>
              <SheetContent
                side="bottom"
                className="max-h-[82vh] overflow-y-auto border-border bg-card px-4 pb-4 pt-10 lg:hidden"
              >
                <SheetHeader className="sr-only">
                  <SheetTitle>Bằng chứng từ ảnh</SheetTitle>
                  <SheetDescription>Chi tiết bằng chứng cho thuộc tính đang chọn</SheetDescription>
                </SheetHeader>
                <ProductEvidenceInspector
                  selectedFact={selectedFact}
                  selectedMissingField={selectedMissingField}
                  selectedDecision={selectedFact ? decisionByFactId.get(selectedFact.factId) : undefined}
                  references={references}
                  mediaStates={mediaStates}
                  className="border-0 bg-transparent"
                />
              </SheetContent>
            </Sheet>
          </>
        )}
      </section>
    </TooltipProvider>
  );
}
