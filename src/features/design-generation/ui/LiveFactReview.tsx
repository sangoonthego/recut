import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, ScanEye } from 'lucide-react';
import type {
  DesignCampaignDto,
  DesignDecisionDto,
  DesignProductIntelligenceDto,
} from '@/api/design-generation';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { DesignProductProfile } from '../model/types';
import type { LiveArtifactViewState } from '../services/live/response-mapper';
import { ProductAttributeGroup } from './review/ProductAttributeGroup';
import { ProductAttributeRow, ProductMissingAttributeRow } from './review/ProductAttributeRow';
import { ProductEvidenceInspector } from './review/ProductEvidenceInspector';
import {
  FlexibleConstraintRow,
  LockedConstraintRow,
  PhotographyRecommendationRow,
  VisualDnaObservationRow,
} from './review/ProductIntelligenceRows';
import { ProductReviewHeader } from './review/ProductReviewHeader';
import {
  PRODUCT_FACT_LABELS,
  VISUAL_DNA_GROUP_LABELS,
  buildDerivedInspectorSelection,
  computeReviewProgress,
  evaluateClientDerivedConsistency,
  formatCelrAttributeLabel,
  groupProductReviewItems,
  isDecisionComplete,
  resolveSelectedReviewTarget,
  type DesignAnalysisDto,
  type ReviewSelection,
} from './review/product-review-model';

export interface LiveFactReviewProps {
  readonly analysis: DesignAnalysisDto;
  readonly intelligence?: DesignProductIntelligenceDto | null;
  readonly references: DesignCampaignDto['references'];
  readonly decisions: DesignDecisionDto[];
  readonly change: (decisions: DesignDecisionDto[]) => void;
  readonly busy: boolean;
  readonly mediaStates?: Readonly<Record<string, LiveArtifactViewState>>;
  readonly userProduct?: Pick<DesignProductProfile, 'brand' | 'name' | 'category'> | null;
}

export function LiveFactReview({
  analysis,
  intelligence = null,
  decisions,
  change,
  references,
  busy,
  mediaStates,
  userProduct,
}: LiveFactReviewProps) {
  const isV2 = Boolean(intelligence && intelligence.schemaVersion === 'product-intelligence.v2');
  const groups = useMemo(() => groupProductReviewItems(analysis), [analysis]);
  // Mandatory review progress counts ONLY canonical analysis.facts (advisory photography & optional unknowns never block)
  const progress = useMemo(() => computeReviewProgress(analysis, decisions), [analysis, decisions]);
  const derivedConsistency = useMemo(
    () => evaluateClientDerivedConsistency(intelligence, analysis, decisions),
    [intelligence, analysis, decisions],
  );
  const [rawSelection, setRawSelection] = useState<ReviewSelection | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [dismissedConstraints, setDismissedConstraints] = useState<ReadonlySet<string>>(() => new Set());

  const selection = useMemo(
    () => resolveSelectedReviewTarget(analysis, groups, rawSelection, intelligence),
    [analysis, groups, rawSelection, intelligence],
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

  const selectedVisualObservation = useMemo(() => {
    if (selection?.kind !== 'visual_dna') return null;
    return intelligence?.visualDna?.observations.find((o) => o.id === selection.observationId) ?? null;
  }, [intelligence, selection]);

  const selectedDerived = useMemo(() => {
    if (!isV2 || !intelligence || !selection) return null;
    const allObservations = intelligence.visualDna?.observations ?? [];
    if (selection.kind === 'locked_constraint') {
      const locked = intelligence.fidelityConstraints?.locked.find((c) => c.id === selection.constraintId) ?? null;
      return buildDerivedInspectorSelection({
        locked,
        allObservations,
        allFacts: analysis.facts,
        consistency: locked ? derivedConsistency.get(`locked:${locked.id}`) : undefined,
      });
    }
    if (selection.kind === 'flexible_constraint') {
      const flexible = intelligence.fidelityConstraints?.flexible.find((c) => c.id === selection.constraintId) ?? null;
      return buildDerivedInspectorSelection({
        flexible,
        allObservations,
        allFacts: analysis.facts,
        consistency: flexible ? derivedConsistency.get(`flexible:${flexible.id}`) : undefined,
      });
    }
    if (selection.kind === 'photography') {
      const photography = intelligence.photographyIntelligence?.find((p) => p.id === selection.itemId) ?? null;
      return buildDerivedInspectorSelection({
        photography,
        allObservations,
        allFacts: analysis.facts,
        consistency: photography ? derivedConsistency.get(`photo:${photography.id}`) : undefined,
      });
    }
    return null;
  }, [isV2, intelligence, selection, analysis.facts, derivedConsistency]);

  const updateDecision = (next: DesignDecisionDto) => {
    change([...decisions.filter((item) => item.factId !== next.factId), next]);
  };

  const toggleDismissConstraint = (key: string) => {
    setDismissedConstraints((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const identityGroup = groups.find((g) => g.id === 'identity');
  const visualGroup = groups.find((g) => g.id === 'visual');
  const detailsGroup = groups.find((g) => g.id === 'details');
  const missingGroup = groups.find((g) => g.id === 'missing');

  const visualDnaObservations = intelligence?.visualDna?.observations ?? [];
  const lockedConstraints = intelligence?.fidelityConstraints?.locked ?? [];
  const flexibleConstraints = intelligence?.fidelityConstraints?.flexible ?? [];
  const photographyItems = intelligence?.photographyIntelligence ?? [];

  const hasAnyItems =
    groups.length > 0
    || (isV2 && (
      visualDnaObservations.length > 0
      || lockedConstraints.length > 0
      || flexibleConstraints.length > 0
      || photographyItems.length > 0
    ));

  const visualDnaUnknownLabels = useMemo(() => {
    const rawUnknowns = intelligence?.visualDna?.unknownAttributes ?? [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of rawUnknowns) {
      const label = formatCelrAttributeLabel(raw, 'Thuộc tính chưa xác định');
      if (label && !seen.has(label)) {
        seen.add(label);
        out.push(label);
      }
    }
    return out;
  }, [intelligence]);

  const selectedLabel = selectedFact
    ? PRODUCT_FACT_LABELS[selectedFact.field]
    : selectedMissingField
      ? PRODUCT_FACT_LABELS[selectedMissingField]
      : selectedVisualObservation
        ? formatCelrAttributeLabel(
            selectedVisualObservation.attribute,
            VISUAL_DNA_GROUP_LABELS[selectedVisualObservation.group] ?? 'Đặc điểm sản phẩm',
          )
        : selectedDerived
          ? selectedDerived.title
          : null;

  const identityConsistency = intelligence?.productIdentity;

  return (
    <TooltipProvider delayDuration={250}>
      <section
        data-testid="design-fact-review"
        data-intelligence-version={isV2 ? 'product-intelligence.v2' : 'product-intelligence.v1'}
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

            {/* Desktop Two-Column Workspace: Left Structured Intelligence / Right Evidence Inspector */}
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(290px,34%)]">
              <div data-testid="product-review-groups" className="min-w-0 space-y-3">
                {isV2 ? (
                  <>
                    {/* Group 01 — Nhận diện sản phẩm */}
                    <ProductAttributeGroup
                      id="identity"
                      title="Nhận diện sản phẩm"
                      itemCount={(identityGroup?.facts.length ?? 0)}
                      unresolvedCount={(identityGroup?.facts ?? []).filter(
                        (fact) => !isDecisionComplete(decisionByFactId.get(fact.factId)),
                      ).length}
                      defaultOpen
                    >
                      {identityConsistency && (
                        <div
                          data-testid="identity-consistency-banner"
                          data-consistency={identityConsistency.consistency}
                          className={cn(
                            'mx-1 my-1 rounded-md border px-2.5 py-2 text-xs',
                            identityConsistency.consistency === 'CONFLICT'
                              ? 'border-warning/50 bg-warning/10 text-warning'
                              : identityConsistency.consistency === 'MATCH'
                                ? 'border-success/35 bg-success/10 text-foreground'
                                : 'border-border bg-surface-raised/60 text-foreground-secondary',
                          )}
                        >
                          <div className="flex items-start gap-2">
                            {identityConsistency.consistency === 'CONFLICT' ? (
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            ) : identityConsistency.consistency === 'MATCH' ? (
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                            ) : (
                              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                            )}
                            <div className="min-w-0 space-y-1">
                              <p className="font-medium leading-snug">{identityConsistency.consistencyNote}</p>
                              {identityConsistency.mismatchDetails
                                && identityConsistency.mismatchDetails !== identityConsistency.consistencyNote && (
                                  <p className="text-[11px] opacity-90">{identityConsistency.mismatchDetails}</p>
                                )}
                              {(identityConsistency.visibleLabelText || identityConsistency.visibleVolume) && (
                                <div className="flex flex-wrap gap-1.5 pt-0.5 text-[11px] text-muted-foreground">
                                  {identityConsistency.visibleVolume && (
                                    <span className="rounded border border-border bg-background/70 px-1.5 py-0.5 text-foreground">
                                      Dung tích đọc được: {identityConsistency.visibleVolume}
                                    </span>
                                  )}
                                  {identityConsistency.visibleLabelText && (
                                    <span className="rounded border border-border bg-background/70 px-1.5 py-0.5 text-foreground">
                                      Nhãn hiển thị: {identityConsistency.visibleLabelText}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {(identityGroup?.facts ?? []).map((fact) => (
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
                    </ProductAttributeGroup>

                    {/* Group 02 — Nhận diện thị giác */}
                    <ProductAttributeGroup
                      id="visual"
                      title="Nhận diện thị giác"
                      itemCount={(visualGroup?.facts.length ?? 0) + visualDnaObservations.length}
                      unresolvedCount={(visualGroup?.facts ?? []).filter(
                        (fact) => !isDecisionComplete(decisionByFactId.get(fact.factId)),
                      ).length}
                      defaultOpen
                    >
                      {(visualGroup?.facts ?? []).map((fact) => (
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

                      {visualDnaObservations.length > 0 && (
                        <div className="space-y-1 pt-1">
                          <div className="px-2 pt-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Phân tích Visual DNA từ ảnh
                          </div>
                          {visualDnaObservations.map((obs) => (
                            <VisualDnaObservationRow
                              key={obs.id}
                              observation={obs}
                              isSelected={selection?.kind === 'visual_dna' && selection.observationId === obs.id}
                              onSelect={() => setRawSelection({ kind: 'visual_dna', observationId: obs.id })}
                              onOpenMobileEvidence={() => setMobileInspectorOpen(true)}
                            />
                          ))}
                        </div>
                      )}

                      {visualDnaUnknownLabels.length > 0 && (
                        <div
                          data-testid="visual-dna-unknowns"
                          className="mx-1 mt-1 rounded-md border border-dashed border-border px-2.5 py-2 text-[11px] text-muted-foreground"
                        >
                          <span className="font-medium text-foreground-secondary">Chưa quan sát được từ ảnh hiện tại (tùy chọn): </span>
                          {visualDnaUnknownLabels.join(', ')}
                        </div>
                      )}
                    </ProductAttributeGroup>

                    {/* Group 03 — Yếu tố cần bảo toàn */}
                    <ProductAttributeGroup
                      id="fidelity"
                      title="Yếu tố cần bảo toàn"
                      badgeText="Đề xuất bảo toàn"
                      badgeTone="proposed"
                      itemCount={lockedConstraints.length + flexibleConstraints.length}
                      defaultOpen
                    >
                      {lockedConstraints.length === 0 && flexibleConstraints.length === 0 ? (
                        <p className="px-3 py-2 text-xs text-muted-foreground">
                          Chưa có yêu cầu bảo toàn bổ sung từ ảnh tham chiếu hiện tại.
                        </p>
                      ) : (
                        <>
                          {lockedConstraints.map((constraint) => (
                            <LockedConstraintRow
                              key={constraint.id}
                              constraint={constraint}
                              allObservations={visualDnaObservations}
                              isSelected={
                                selection?.kind === 'locked_constraint'
                                && selection.constraintId === constraint.id
                              }
                              dismissed={dismissedConstraints.has(`locked:${constraint.id}`)}
                              consistency={derivedConsistency.get(`locked:${constraint.id}`)}
                              onSelect={() =>
                                setRawSelection({ kind: 'locked_constraint', constraintId: constraint.id })
                              }
                              onToggleDismiss={() => toggleDismissConstraint(`locked:${constraint.id}`)}
                            />
                          ))}
                          {flexibleConstraints.map((constraint) => (
                            <FlexibleConstraintRow
                              key={constraint.id}
                              constraint={constraint}
                              allObservations={visualDnaObservations}
                              isSelected={
                                selection?.kind === 'flexible_constraint'
                                && selection.constraintId === constraint.id
                              }
                              dismissed={dismissedConstraints.has(`flexible:${constraint.id}`)}
                              consistency={derivedConsistency.get(`flexible:${constraint.id}`)}
                              onSelect={() =>
                                setRawSelection({ kind: 'flexible_constraint', constraintId: constraint.id })
                              }
                              onToggleDismiss={() => toggleDismissConstraint(`flexible:${constraint.id}`)}
                            />
                          ))}
                        </>
                      )}
                    </ProductAttributeGroup>

                    {/* Group 04 — Phân tích nhiếp ảnh */}
                    <ProductAttributeGroup
                      id="photography"
                      title="Phân tích nhiếp ảnh"
                      badgeText="Khuyến nghị tham khảo"
                      badgeTone="advisory"
                      itemCount={photographyItems.length}
                      defaultOpen
                    >
                      {photographyItems.length === 0 ? (
                        <p className="px-3 py-2 text-xs text-muted-foreground">
                          Chưa có khuyến nghị nhiếp ảnh bổ sung cho bộ ảnh này.
                        </p>
                      ) : (
                        photographyItems.map((item) => (
                          <PhotographyRecommendationRow
                            key={item.id}
                            item={item}
                            allObservations={visualDnaObservations}
                            isSelected={selection?.kind === 'photography' && selection.itemId === item.id}
                            consistency={derivedConsistency.get(`photo:${item.id}`)}
                            onSelect={() => setRawSelection({ kind: 'photography', itemId: item.id })}
                          />
                        ))
                      )}
                    </ProductAttributeGroup>

                    {/* Any additional canonical facts (if present) */}
                    {detailsGroup && detailsGroup.facts.length > 0 && (
                      <ProductAttributeGroup
                        id="details"
                        title={detailsGroup.title}
                        itemCount={detailsGroup.facts.length}
                        unresolvedCount={detailsGroup.facts.filter(
                          (fact) => !isDecisionComplete(decisionByFactId.get(fact.factId)),
                        ).length}
                        defaultOpen
                      >
                        {detailsGroup.facts.map((fact) => (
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
                      </ProductAttributeGroup>
                    )}

                    {/* Optional unknown canonical fields — never blocks confirmation */}
                    {missingGroup && missingGroup.missingFields.length > 0 && (
                      <ProductAttributeGroup
                        id="missing"
                        title={missingGroup.title}
                        itemCount={missingGroup.missingFields.length}
                        defaultOpen={false}
                      >
                        {missingGroup.missingFields.map((field) => (
                          <ProductMissingAttributeRow
                            key={field}
                            field={field}
                            isSelected={selection?.kind === 'missing' && selection.field === field}
                            onSelect={() => setRawSelection({ kind: 'missing', field })}
                          />
                        ))}
                      </ProductAttributeGroup>
                    )}
                  </>
                ) : (
                  /* Legacy V1 Rendering — preserves exact V1 experience without fabricating V2 layers */
                  groups.map((group) => {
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
                  })
                )}
              </div>

              {/* Right Column: Contextual Evidence Inspector (Desktop lg+) */}
              <div className="hidden min-w-0 lg:block lg:sticky lg:top-16 lg:self-start">
                <ProductEvidenceInspector
                  selectedFact={selectedFact}
                  selectedMissingField={selectedMissingField}
                  selectedDecision={selectedFact ? decisionByFactId.get(selectedFact.factId) : undefined}
                  selectedVisualObservation={selectedVisualObservation}
                  selectedDerived={selectedDerived}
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
                  <SheetDescription>Chi tiết bằng chứng cho mục đang chọn</SheetDescription>
                </SheetHeader>
                <ProductEvidenceInspector
                  selectedFact={selectedFact}
                  selectedMissingField={selectedMissingField}
                  selectedDecision={selectedFact ? decisionByFactId.get(selectedFact.factId) : undefined}
                  selectedVisualObservation={selectedVisualObservation}
                  selectedDerived={selectedDerived}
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
