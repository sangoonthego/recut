import {
  AlertTriangle,
  Camera,
  Check,
  Eye,
  Lock,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  PHOTOGRAPHY_ASPECT_LABELS,
  VISUAL_DNA_GROUP_LABELS,
  formatCelrAttributeLabel,
  formatCelrEvidenceText,
  type ClientDerivedConsistency,
  type FlexibleConstraintDto,
  type LockedConstraintDto,
  type PhotographyItemDto,
  type VisualDnaObservationDto,
} from './product-review-model';

export function VisualDnaObservationRow({
  observation,
  isSelected,
  onSelect,
  onOpenMobileEvidence,
}: {
  readonly observation: VisualDnaObservationDto;
  readonly isSelected: boolean;
  readonly onSelect: () => void;
  readonly onOpenMobileEvidence?: () => void;
}) {
  const displayAttribute = formatCelrAttributeLabel(
    observation.attribute,
    VISUAL_DNA_GROUP_LABELS[observation.group] ?? 'Đặc điểm sản phẩm',
  );
  return (
    <div
      data-testid={`visual-dna-row-${observation.id}`}
      data-selected={isSelected ? 'true' : 'false'}
      className={cn(
        'rounded-lg border transition-colors',
        isSelected
          ? 'border-border-selected bg-surface-selected/55'
          : 'border-transparent bg-surface-raised/40 hover:border-border/80 hover:bg-surface-hover/55',
      )}
    >
      <div className="flex min-w-0 items-start justify-between gap-2 px-3 py-2">
        <button
          type="button"
          data-testid={`visual-dna-select-${observation.id}`}
          aria-current={isSelected ? 'true' : undefined}
          onClick={onSelect}
          className="min-w-0 flex-1 cursor-pointer rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-muted-foreground">
              {VISUAL_DNA_GROUP_LABELS[observation.group]}
            </span>
            <span className="text-[11px] text-border-strong">·</span>
            <span className="text-[11px] font-medium text-foreground-secondary">
              {displayAttribute}
            </span>
            <span
              className={cn(
                'rounded border px-1.5 py-0.5 text-[10px] font-medium',
                observation.status === 'INFERRED'
                  ? 'border-warning/40 bg-warning/10 text-warning'
                  : 'border-border-strong bg-surface-interactive text-foreground-secondary',
              )}
            >
              {observation.status === 'INFERRED' ? 'Suy luận' : 'Quan sát từ ảnh'}
            </span>
          </div>
          <p className="mt-0.5 break-words text-xs font-medium leading-snug text-foreground">
            {observation.value}
          </p>
        </button>

        {onOpenMobileEvidence && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={`Xem bằng chứng cho ${displayAttribute}`}
            onClick={() => {
              onSelect();
              onOpenMobileEvidence();
            }}
            className="h-7 w-7 shrink-0 text-muted-foreground lg:hidden"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
}

export function LockedConstraintRow({
  constraint,
  allObservations,
  isSelected,
  dismissed,
  consistency,
  onSelect,
  onToggleDismiss,
}: {
  readonly constraint: LockedConstraintDto;
  readonly allObservations?: readonly VisualDnaObservationDto[];
  readonly isSelected: boolean;
  readonly dismissed: boolean;
  readonly consistency?: ClientDerivedConsistency;
  readonly onSelect: () => void;
  readonly onToggleDismiss: () => void;
}) {
  const affected = consistency && consistency.status !== 'VALID';
  const displayAttribute = formatCelrAttributeLabel(
    constraint.attribute,
    'Đặc trưng cần bảo toàn',
  );
  const displayReason = formatCelrEvidenceText(
    constraint.reason,
    allObservations,
    constraint.sourceObservationIds,
  );
  return (
    <div
      data-testid={`fidelity-locked-row-${constraint.id}`}
      data-selected={isSelected ? 'true' : 'false'}
      data-consistency={consistency?.status ?? 'VALID'}
      className={cn(
        'rounded-lg border transition-colors',
        isSelected
          ? 'border-border-selected bg-surface-selected/55'
          : 'border-transparent bg-surface-raised/40 hover:border-border/80 hover:bg-surface-hover/55',
        dismissed && 'opacity-60',
      )}
    >
      <div className="flex min-w-0 items-start justify-between gap-2 px-3 py-2.5">
        <button
          type="button"
          data-testid={`fidelity-locked-select-${constraint.id}`}
          aria-current={isSelected ? 'true' : undefined}
          onClick={onSelect}
          className="min-w-0 flex-1 cursor-pointer rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <Lock className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
            <span className="text-xs font-semibold text-foreground">{displayAttribute}</span>
            <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
              Giữ nguyên · Đề xuất
            </span>
            {affected && (
              <span
                data-testid={`derived-warning-${constraint.id}`}
                className="inline-flex items-center gap-1 rounded border border-warning/50 bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning"
              >
                <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                {consistency.status === 'INVALIDATED_BY_REJECTION'
                  ? 'Không còn hiệu lực'
                  : 'Cần xem lại (nguồn đã sửa)'}
              </span>
            )}
          </div>
          <p className="mt-1 break-words text-xs leading-snug text-foreground">
            {constraint.requirement}
          </p>
          <p className="mt-0.5 break-words text-[11px] text-muted-foreground">
            <span className="font-medium text-foreground-secondary">Tránh:</span> {constraint.avoid}
          </p>
          {displayReason && (
            <p className="mt-0.5 break-words text-[11px] text-muted-foreground">
              {displayReason}
            </p>
          )}
        </button>

        <Button
          type="button"
          size="sm"
          variant={dismissed ? 'outline' : 'ghost'}
          data-testid={`fidelity-locked-toggle-${constraint.id}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleDismiss();
          }}
          className="h-7 shrink-0 gap-1 px-2 text-[11px]"
        >
          {dismissed ? (
            <>
              <Check className="h-3 w-3" aria-hidden="true" />
              <span>Giữ lại</span>
            </>
          ) : (
            <>
              <X className="h-3 w-3" aria-hidden="true" />
              <span>Bỏ qua</span>
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

export function FlexibleConstraintRow({
  constraint,
  allObservations,
  isSelected,
  dismissed,
  consistency,
  onSelect,
  onToggleDismiss,
}: {
  readonly constraint: FlexibleConstraintDto;
  readonly allObservations?: readonly VisualDnaObservationDto[];
  readonly isSelected: boolean;
  readonly dismissed: boolean;
  readonly consistency?: ClientDerivedConsistency;
  readonly onSelect: () => void;
  readonly onToggleDismiss: () => void;
}) {
  const affected = consistency && consistency.status !== 'VALID';
  const displayAttribute = formatCelrAttributeLabel(
    constraint.attribute,
    'Yếu tố linh hoạt theo bối cảnh',
  );
  const displayCondition = formatCelrEvidenceText(
    constraint.condition,
    allObservations,
    constraint.sourceObservationIds,
  );
  return (
    <div
      data-testid={`fidelity-flexible-row-${constraint.id}`}
      data-selected={isSelected ? 'true' : 'false'}
      data-consistency={consistency?.status ?? 'VALID'}
      className={cn(
        'rounded-lg border transition-colors',
        isSelected
          ? 'border-border-selected bg-surface-selected/55'
          : 'border-transparent bg-surface-raised/40 hover:border-border/80 hover:bg-surface-hover/55',
        dismissed && 'opacity-60',
      )}
    >
      <div className="flex min-w-0 items-start justify-between gap-2 px-3 py-2.5">
        <button
          type="button"
          data-testid={`fidelity-flexible-select-${constraint.id}`}
          aria-current={isSelected ? 'true' : undefined}
          onClick={onSelect}
          className="min-w-0 flex-1 cursor-pointer rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <SlidersHorizontal className="h-3 w-3 shrink-0 text-foreground-secondary" aria-hidden="true" />
            <span className="text-xs font-semibold text-foreground">{displayAttribute}</span>
            <span className="rounded border border-border-strong bg-surface-interactive px-1.5 py-0.5 text-[10px] font-medium text-foreground-secondary">
              Linh hoạt có điều kiện
            </span>
            {affected && (
              <span
                data-testid={`derived-warning-${constraint.id}`}
                className="inline-flex items-center gap-1 rounded border border-warning/50 bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning"
              >
                <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                {consistency.status === 'INVALIDATED_BY_REJECTION'
                  ? 'Không còn hiệu lực'
                  : 'Cần xem lại (nguồn đã sửa)'}
              </span>
            )}
          </div>
          <p className="mt-1 break-words text-xs leading-snug text-foreground">
            {constraint.guidance}
          </p>
          <p className="mt-0.5 break-words text-[11px] text-muted-foreground">
            <span className="font-medium text-foreground-secondary">Điều kiện:</span> {displayCondition}
          </p>
        </button>

        <Button
          type="button"
          size="sm"
          variant={dismissed ? 'outline' : 'ghost'}
          data-testid={`fidelity-flexible-toggle-${constraint.id}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleDismiss();
          }}
          className="h-7 shrink-0 gap-1 px-2 text-[11px]"
        >
          {dismissed ? 'Giữ lại' : 'Bỏ qua'}
        </Button>
      </div>
    </div>
  );
}

export function PhotographyRecommendationRow({
  item,
  allObservations,
  isSelected,
  consistency,
  onSelect,
}: {
  readonly item: PhotographyItemDto;
  readonly allObservations?: readonly VisualDnaObservationDto[];
  readonly isSelected: boolean;
  readonly consistency?: ClientDerivedConsistency;
  readonly onSelect: () => void;
}) {
  const affected = consistency && consistency.status !== 'VALID';
  const displayAspect =
    PHOTOGRAPHY_ASPECT_LABELS[item.aspect]
    ?? formatCelrAttributeLabel(item.aspect, 'Khuyến nghị nhiếp ảnh');
  const displayReason = formatCelrEvidenceText(
    item.reason,
    allObservations,
    item.sourceObservationIds,
  );
  return (
    <div
      data-testid={`photography-row-${item.id}`}
      data-selected={isSelected ? 'true' : 'false'}
      data-consistency={consistency?.status ?? 'VALID'}
      className={cn(
        'rounded-lg border transition-colors',
        isSelected
          ? 'border-border-selected bg-surface-selected/55'
          : 'border-transparent bg-surface-raised/40 hover:border-border/80 hover:bg-surface-hover/55',
        affected && 'border-warning/35 bg-warning/5',
      )}
    >
      <button
        type="button"
        data-testid={`photography-select-${item.id}`}
        aria-current={isSelected ? 'true' : undefined}
        onClick={onSelect}
        className="w-full cursor-pointer rounded-lg px-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <Camera className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="text-xs font-semibold text-foreground">
            {displayAspect}
          </span>
          <span className="rounded border border-border bg-surface-interactive px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            Tham khảo
          </span>
          {affected && (
            <span
              data-testid={`derived-warning-${item.id}`}
              className="inline-flex items-center gap-1 rounded border border-warning/50 bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning"
            >
              <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
              {consistency.status === 'INVALIDATED_BY_REJECTION'
                ? 'Nguồn đã bỏ qua'
                : 'Cần xem lại (nguồn đã sửa)'}
            </span>
          )}
        </div>
        <p className="mt-1 break-words text-xs font-medium leading-snug text-foreground">
          {item.recommendation}
        </p>
        {displayReason && (
          <p className="mt-0.5 break-words text-[11px] leading-relaxed text-muted-foreground">
            {displayReason}
          </p>
        )}
      </button>
    </div>
  );
}
