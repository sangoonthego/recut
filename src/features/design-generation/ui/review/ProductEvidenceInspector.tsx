import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  FileQuestion,
  ImageOff,
  Loader2,
  Maximize2,
  ScanEye,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { DesignDecisionDto } from '@/api/design-generation';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { LiveArtifactViewState } from '../../services/live/response-mapper';
import {
  PRODUCT_FACT_LABELS,
  VISUAL_DNA_GROUP_LABELS,
  extractUniqueEvidenceMediaIds,
  formatCelrAttributeLabel,
  type DerivedInspectorSelection,
  type DesignFactFieldKey,
  type DesignFactItemDto,
  type DesignReferenceDto,
  type VisualDnaObservationDto,
} from './product-review-model';

export interface ProductEvidenceInspectorProps {
  readonly selectedFact: DesignFactItemDto | null;
  readonly selectedMissingField: DesignFactFieldKey | null;
  readonly selectedDecision: DesignDecisionDto | undefined;
  readonly selectedVisualObservation?: VisualDnaObservationDto | null;
  readonly selectedDerived?: DerivedInspectorSelection | null;
  readonly references: readonly DesignReferenceDto[];
  readonly mediaStates?: Readonly<Record<string, LiveArtifactViewState>>;
  readonly className?: string;
}

export function ProductEvidenceInspector({
  selectedFact,
  selectedMissingField,
  selectedDecision,
  selectedVisualObservation = null,
  selectedDerived = null,
  references,
  mediaStates,
  className,
}: ProductEvidenceInspectorProps) {
  const evidenceMediaIds = (() => {
    if (selectedFact) return extractUniqueEvidenceMediaIds(selectedFact);
    if (selectedVisualObservation) {
      return [...new Set(selectedVisualObservation.evidence.map((e) => e.mediaId).filter(Boolean))];
    }
    if (selectedDerived) {
      const ids = new Set<string>();
      for (const obs of selectedDerived.supportingObservations) {
        for (const ev of obs.evidence) if (ev.mediaId) ids.add(ev.mediaId);
      }
      for (const fact of selectedDerived.supportingFacts) {
        for (const ev of fact.evidence) if (ev.mediaId) ids.add(ev.mediaId);
      }
      return [...ids];
    }
    return [];
  })();
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomScale, setZoomScale] = useState(1);

  const selectionKey =
    selectedFact?.factId
    ?? selectedVisualObservation?.id
    ?? (selectedDerived ? `${selectedDerived.kind}:${selectedDerived.id}` : '')
    ?? selectedMissingField
    ?? '';
  useEffect(() => {
    setActiveMediaIndex(0);
    setZoomOpen(false);
    setZoomScale(1);
  }, [selectionKey]);

  const refById = new Map(references.map((r) => [r.id, r]));
  const activeMediaId = evidenceMediaIds[activeMediaIndex] ?? evidenceMediaIds[0] ?? null;
  const activeRef = activeMediaId ? refById.get(activeMediaId) : undefined;
  const activeMediaState = activeMediaId ? mediaStates?.[activeMediaId] : undefined;

  const activeObservations = selectedFact
    ? selectedFact.evidence.filter((e) => !activeMediaId || e.mediaId === activeMediaId)
    : selectedVisualObservation
      ? selectedVisualObservation.evidence.filter((e) => !activeMediaId || e.mediaId === activeMediaId)
      : [];

  const hasSelection = Boolean(
    selectedFact || selectedMissingField || selectedVisualObservation || selectedDerived,
  );

  return (
    <aside
      data-testid="product-evidence-inspector"
      aria-label="Bằng chứng từ ảnh"
      className={cn(
        'flex min-w-0 flex-col rounded-xl border border-border bg-surface-raised/60',
        className,
      )}
    >
      {/* Inspector Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border/80 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <ScanEye className="h-3.5 w-3.5 shrink-0 text-foreground-secondary" aria-hidden="true" />
          <h4 className="truncate text-xs font-semibold text-foreground">
            Bằng chứng từ ảnh
          </h4>
        </div>

        {selectedFact && (
          <span
            data-testid="inspector-provenance-badge"
            className={cn(
              'shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium',
              selectedFact.origin === 'INFERRED'
                ? 'border-warning/40 bg-warning/10 text-warning'
                : 'border-border-strong bg-surface-interactive text-foreground-secondary',
            )}
          >
            {selectedFact.origin === 'INFERRED' ? 'Suy luận' : 'Quan sát từ ảnh'}
          </span>
        )}
        {selectedMissingField && (
          <span
            data-testid="inspector-provenance-badge"
            className="shrink-0 rounded border border-border bg-surface-interactive px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
          >
            Chưa xác định
          </span>
        )}
        {selectedVisualObservation && (
          <span
            data-testid="inspector-provenance-badge"
            className={cn(
              'shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium',
              selectedVisualObservation.status === 'INFERRED'
                ? 'border-warning/40 bg-warning/10 text-warning'
                : 'border-border-strong bg-surface-interactive text-foreground-secondary',
            )}
          >
            {selectedVisualObservation.status === 'INFERRED' ? 'Suy luận' : 'Quan sát từ ảnh'}
          </span>
        )}
        {selectedDerived && (
          <span
            data-testid="inspector-provenance-badge"
            className="shrink-0 rounded border border-primary/35 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary"
          >
            {selectedDerived.badgeLabel}
          </span>
        )}
      </div>

      {/* Inspector Body */}
      <div className="space-y-3 p-3.5">
        {!hasSelection && (
          <div
            data-testid="inspector-empty-selection"
            className="flex flex-col items-center justify-center gap-2 py-8 text-center"
          >
            <ScanEye className="h-6 w-6 text-muted-foreground/70" aria-hidden="true" />
            <p className="text-xs text-muted-foreground">
              Chọn một thuộc tính bên trái để xem bằng chứng từ ảnh tham chiếu.
            </p>
          </div>
        )}

        {selectedMissingField && (
          <div data-testid="inspector-missing-state" className="space-y-3">
            <div className="rounded-lg border border-border/70 bg-background/50 p-2.5">
              <span className="block text-[11px] font-medium text-muted-foreground">
                Thuộc tính
              </span>
              <p className="mt-0.5 text-sm font-semibold text-foreground">
                {PRODUCT_FACT_LABELS[selectedMissingField]}
              </p>
            </div>

            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border-strong/80 bg-background/40 px-4 py-6 text-center">
              <FileQuestion className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
              <p className="text-xs font-medium text-foreground">
                Chưa có đủ bằng chứng từ ảnh tham chiếu.
              </p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                AI không tìm thấy đủ tín hiệu trực quan cho mục này trong bộ ảnh hiện tại.
              </p>
            </div>
          </div>
        )}

        {selectedFact && (
          <>
            {/* Selected Attribute Summary */}
            <div className="rounded-lg border border-border/70 bg-background/50 p-2.5">
              <span className="block text-[11px] font-medium text-muted-foreground">
                {PRODUCT_FACT_LABELS[selectedFact.field]}
              </span>
              <p
                data-testid="inspector-selected-value"
                className="mt-0.5 break-words text-sm font-semibold text-foreground"
              >
                {selectedDecision?.action === 'CORRECT' && selectedDecision.value.trim()
                  ? selectedDecision.value
                  : selectedFact.value}
              </p>
              {selectedDecision?.action === 'CORRECT'
                && selectedDecision.value.trim()
                && selectedDecision.value.trim() !== selectedFact.value.trim() && (
                  <p className="mt-1 break-words text-[11px] text-muted-foreground">
                    Giá trị AI nhận diện: {selectedFact.value}
                  </p>
                )}
            </div>

            {/* Relevant Reference Image Preview (Read-Only) */}
            {evidenceMediaIds.length > 0 ? (
              <div className="space-y-2">
                <div className="relative overflow-hidden rounded-lg border border-border bg-background/80">
                  {activeMediaState?.loading ? (
                    <div className="flex aspect-[4/3] items-center justify-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Đang tải ảnh tham chiếu…</span>
                    </div>
                  ) : activeMediaState?.objectUrl ? (
                    <>
                      <img
                        src={activeMediaState.objectUrl}
                        alt={activeRef?.originalFilename || 'Ảnh tham chiếu bằng chứng'}
                        data-testid="inspector-evidence-image"
                        className="aspect-[4/3] w-full object-contain bg-surface-primary p-2"
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="secondary"
                        aria-label="Phóng to ảnh bằng chứng"
                        onClick={() => {
                          setZoomScale(1);
                          setZoomOpen(true);
                        }}
                        className="absolute right-2 top-2 h-7 w-7 border border-border-strong bg-card/90 text-foreground hover:bg-surface-hover"
                      >
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </>
                  ) : (
                    <div
                      data-testid="inspector-image-unavailable"
                      className="flex aspect-[4/3] flex-col items-center justify-center gap-1.5 px-4 text-center text-muted-foreground"
                    >
                      <ImageOff className="h-5 w-5" aria-hidden="true" />
                      <span className="text-xs font-medium">
                        {activeMediaState?.error ?? 'Chưa có ảnh xem trước cho nguồn này.'}
                      </span>
                      {activeRef?.originalFilename && (
                        <span className="truncate text-[11px] text-text-muted">
                          {activeRef.originalFilename}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Multi-reference compact switcher */}
                {evidenceMediaIds.length > 1 && (
                  <div
                    role="tablist"
                    aria-label="Chuyển đổi ảnh bằng chứng liên quan"
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    {evidenceMediaIds.map((mediaId, idx) => {
                      const refItem = refById.get(mediaId);
                      const thumbUrl = mediaStates?.[mediaId]?.objectUrl;
                      const isCurrent = idx === activeMediaIndex;
                      return (
                        <button
                          key={mediaId}
                          type="button"
                          role="tab"
                          aria-selected={isCurrent}
                          data-testid={`inspector-thumb-${idx}`}
                          onClick={() => setActiveMediaIndex(idx)}
                          className={cn(
                            'flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            isCurrent
                              ? 'border-border-selected bg-surface-selected text-foreground'
                              : 'border-border bg-surface-interactive/70 text-muted-foreground hover:bg-surface-hover hover:text-foreground',
                          )}
                        >
                          {thumbUrl && (
                            <img
                              src={thumbUrl}
                              alt=""
                              className="h-5 w-5 rounded-sm object-cover"
                            />
                          )}
                          <span className="max-w-[110px] truncate">
                            {refItem?.originalFilename || `Ảnh ${idx + 1}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div
                data-testid="inspector-no-image-evidence"
                className="flex flex-col items-center gap-1.5 rounded-lg border border-dashed border-border-strong/80 bg-background/40 px-4 py-5 text-center"
              >
                {selectedFact.origin === 'INFERRED' ? (
                  <>
                    <Sparkles className="h-5 w-5 text-warning" aria-hidden="true" />
                    <p className="text-xs font-medium text-foreground">
                      Thông tin được suy luận từ ngữ cảnh
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Không gắn trực tiếp với một vùng ảnh cụ thể. Vui lòng kiểm tra kỹ trước khi xác nhận.
                    </p>
                  </>
                ) : (
                  <>
                    <FileQuestion className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                    <p className="text-xs font-medium text-foreground">
                      Chưa có đủ bằng chứng từ ảnh tham chiếu.
                    </p>
                  </>
                )}
              </div>
            )}

            {/* Textual Evidence Observations */}
            {selectedFact.evidence.length > 0 && (
              <div className="space-y-2">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Chi tiết quan sát
                </span>
                <ul className="space-y-1.5">
                  {(activeObservations.length > 0 ? activeObservations : selectedFact.evidence).map(
                    (entry, idx) => {
                      const sourceName =
                        refById.get(entry.mediaId)?.originalFilename || 'Ảnh tham chiếu';
                      return (
                        <li
                          key={`${entry.mediaId}-${idx}`}
                          className="rounded-lg border border-border/70 bg-background/50 p-2.5 text-xs leading-relaxed text-foreground-secondary"
                        >
                          <p className="break-words text-foreground">{entry.observation}</p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                            <span>Nguồn: {sourceName}</span>
                            {entry.region && <span>· Vùng: {entry.region}</span>}
                          </div>
                        </li>
                      );
                    },
                  )}
                </ul>
              </div>
            )}
          </>
        )}

        {selectedVisualObservation && (
          <div data-testid="inspector-visual-dna-state" className="space-y-3">
            <div className="rounded-lg border border-border/70 bg-background/50 p-2.5">
              <span className="block text-[11px] font-medium text-muted-foreground">
                {VISUAL_DNA_GROUP_LABELS[selectedVisualObservation.group]} ·{' '}
                {formatCelrAttributeLabel(
                  selectedVisualObservation.attribute,
                  VISUAL_DNA_GROUP_LABELS[selectedVisualObservation.group] ?? 'Đặc điểm sản phẩm',
                )}
              </span>
              <p
                data-testid="inspector-selected-value"
                className="mt-0.5 break-words text-sm font-semibold text-foreground"
              >
                {selectedVisualObservation.value}
              </p>
            </div>

            {evidenceMediaIds.length > 0 && (
              <div className="space-y-2">
                <div className="relative overflow-hidden rounded-lg border border-border bg-background/80">
                  {activeMediaState?.objectUrl ? (
                    <>
                      <img
                        src={activeMediaState.objectUrl}
                        alt={activeRef?.originalFilename || 'Ảnh tham chiếu bằng chứng'}
                        data-testid="inspector-evidence-image"
                        className="aspect-[4/3] w-full object-contain bg-surface-primary p-2"
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="secondary"
                        aria-label="Phóng to ảnh bằng chứng"
                        onClick={() => {
                          setZoomScale(1);
                          setZoomOpen(true);
                        }}
                        className="absolute right-2 top-2 h-7 w-7 border border-border-strong bg-card/90 text-foreground hover:bg-surface-hover"
                      >
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </>
                  ) : (
                    <div className="flex aspect-[4/3] flex-col items-center justify-center gap-1.5 px-4 text-center text-muted-foreground">
                      <ImageOff className="h-5 w-5" aria-hidden="true" />
                      <span className="text-xs font-medium">
                        {activeRef?.originalFilename ?? 'Ảnh tham chiếu đã phân tích'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {selectedVisualObservation.evidence.length > 0 && (
              <div className="space-y-2">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Bằng chứng trực quan
                </span>
                <ul className="space-y-1.5">
                  {(activeObservations.length > 0 ? activeObservations : selectedVisualObservation.evidence).map(
                    (entry, idx) => (
                      <li
                        key={`${entry.mediaId}-${idx}`}
                        className="rounded-lg border border-border/70 bg-background/50 p-2.5 text-xs leading-relaxed text-foreground-secondary"
                      >
                        <p className="break-words text-foreground">{entry.observation}</p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          Nguồn: {refById.get(entry.mediaId)?.originalFilename || 'Ảnh tham chiếu'}
                        </p>
                      </li>
                    ),
                  )}
                </ul>
              </div>
            )}
          </div>
        )}

        {selectedDerived && (
          <div data-testid="inspector-derived-state" className="space-y-3">
            {selectedDerived.consistency && selectedDerived.consistency.status !== 'VALID' && (
              <div
                data-testid="inspector-derived-warning"
                className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-2.5 text-xs text-warning"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p className="leading-snug">{selectedDerived.consistency.note}</p>
              </div>
            )}

            <div className="rounded-lg border border-border/70 bg-background/50 p-2.5">
              <span className="block text-[11px] font-medium text-muted-foreground">
                {selectedDerived.title}
              </span>
              <p
                data-testid="inspector-selected-value"
                className="mt-0.5 break-words text-sm font-semibold text-foreground"
              >
                {selectedDerived.summary}
              </p>
              {selectedDerived.detailText && (
                <p className="mt-1.5 break-words text-xs text-foreground-secondary">
                  <span className="font-medium text-foreground">{selectedDerived.detailLabel}:</span>{' '}
                  {selectedDerived.detailText}
                </p>
              )}
              <p className="mt-1.5 break-words text-xs text-muted-foreground">
                <span className="font-medium text-foreground-secondary">Lý do:</span> {selectedDerived.reason}
              </p>
              <p className="mt-2 border-t border-border/60 pt-1.5 text-[11px] text-muted-foreground">
                Mục này được suy diễn từ các quan sát bên dưới — không phải thông số đo trực tiếp từ ảnh.
              </p>
            </div>

            {evidenceMediaIds.length > 0 && (
              <div className="space-y-2">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Ảnh tham chiếu liên quan
                </span>
                <div className="relative overflow-hidden rounded-lg border border-border bg-background/80">
                  {activeMediaState?.objectUrl ? (
                    <img
                      src={activeMediaState.objectUrl}
                      alt={activeRef?.originalFilename || 'Ảnh tham chiếu nguồn'}
                      data-testid="inspector-evidence-image"
                      className="aspect-[4/3] w-full object-contain bg-surface-primary p-2"
                    />
                  ) : (
                    <div className="flex aspect-[4/3] flex-col items-center justify-center gap-1.5 px-4 text-center text-muted-foreground">
                      <ImageOff className="h-5 w-5" aria-hidden="true" />
                      <span className="text-xs font-medium">
                        {activeRef?.originalFilename ?? 'Ảnh tham chiếu nguồn'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="space-y-2" data-testid="inspector-supporting-observations">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Quan sát nguồn hỗ trợ
              </span>
              <ul className="space-y-1.5">
                {selectedDerived.supportingObservations.map((obs) => (
                  <li
                    key={obs.id}
                    className="rounded-lg border border-border/70 bg-background/50 p-2.5 text-xs"
                  >
                    <span className="block text-[10px] font-medium text-muted-foreground">
                      {VISUAL_DNA_GROUP_LABELS[obs.group]} ·{' '}
                      {formatCelrAttributeLabel(
                        obs.attribute,
                        VISUAL_DNA_GROUP_LABELS[obs.group] ?? 'Đặc điểm sản phẩm',
                      )}
                    </span>
                    <p className="mt-0.5 break-words text-foreground">{obs.value}</p>
                  </li>
                ))}
                {selectedDerived.supportingFacts.map((fact) => (
                  <li
                    key={fact.factId}
                    className="rounded-lg border border-border/70 bg-background/50 p-2.5 text-xs"
                  >
                    <span className="block text-[10px] font-medium text-muted-foreground">
                      {PRODUCT_FACT_LABELS[fact.field]}
                    </span>
                    <p className="mt-0.5 break-words text-foreground">{fact.value}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>

      {/* Read-only Zoom Dialog */}
      <Dialog open={zoomOpen} onOpenChange={setZoomOpen}>
        <DialogContent className="max-w-2xl border-border bg-card p-4 sm:p-5">
          <DialogHeader className="text-left">
            <DialogTitle className="text-sm font-semibold text-foreground">
              {activeRef?.originalFilename || 'Ảnh bằng chứng sản phẩm'}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {selectedFact ? `${PRODUCT_FACT_LABELS[selectedFact.field]} · Chế độ xem chỉ đọc` : 'Chế độ xem chỉ đọc'}
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-end gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={zoomScale <= 1}
              onClick={() => setZoomScale((s) => Math.max(1, Number((s - 0.5).toFixed(1))))}
              aria-label="Thu nhỏ"
              className="h-7 px-2 text-xs"
            >
              <ZoomOut className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Thu nhỏ
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={zoomScale >= 2.5}
              onClick={() => setZoomScale((s) => Math.min(2.5, Number((s + 0.5).toFixed(1))))}
              aria-label="Phóng to"
              className="h-7 px-2 text-xs"
            >
              <ZoomIn className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Phóng to
            </Button>
          </div>
          {activeMediaState?.objectUrl && (
            <div className="flex max-h-[65vh] items-center justify-center overflow-auto rounded-lg border border-border bg-surface-primary p-3">
              <img
                src={activeMediaState.objectUrl}
                alt={activeRef?.originalFilename || 'Ảnh tham chiếu phóng to'}
                style={{ transform: `scale(${zoomScale})`, transformOrigin: 'center center' }}
                className="max-h-[58vh] w-auto max-w-full rounded object-contain transition-transform"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </aside>
  );
}
