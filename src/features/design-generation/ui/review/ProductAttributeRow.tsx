import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import {
  AlertCircle,
  Check,
  Eye,
  MinusCircle,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  X,
} from 'lucide-react';
import type { DesignDecisionDto } from '@/api/design-generation';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { DesignProductProfile } from '../../model/types';
import { detectIdentityDiscrepancy } from '../../services/live/profile-sync';
import {
  PRODUCT_FACT_LABELS,
  isCategoryEnumWarning,
  isFactEditable,
  type DesignFactFieldKey,
  type DesignFactItemDto,
} from './product-review-model';

export interface ProductAttributeRowProps {
  readonly fact: DesignFactItemDto;
  readonly decision: DesignDecisionDto | undefined;
  readonly isSelected: boolean;
  readonly busy: boolean;
  readonly userProduct?: Pick<DesignProductProfile, 'brand' | 'name' | 'category'> | null;
  readonly onSelect: () => void;
  readonly onDecisionChange: (next: DesignDecisionDto) => void;
  readonly onOpenMobileEvidence?: () => void;
}

export function ProductAttributeRow({
  fact,
  decision,
  isSelected,
  busy,
  userProduct,
  onSelect,
  onDecisionChange,
  onOpenMobileEvidence,
}: ProductAttributeRowProps) {
  const { factId } = fact;
  const label = PRODUCT_FACT_LABELS[fact.field];
  const editable = isFactEditable(fact.field);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() =>
    decision?.action === 'CORRECT' ? decision.value : fact.value,
  );
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (decision?.action === 'CORRECT') {
      setDraft(decision.value);
    } else if (!editing) {
      setDraft(fact.value);
    }
  }, [decision, fact.value, editing]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const stop = (event: MouseEvent | KeyboardEvent) => {
    event.stopPropagation();
  };

  const handleAccept = (event: MouseEvent) => {
    stop(event);
    setEditing(false);
    onDecisionChange({ factId, action: 'ACCEPT' });
  };

  const handleStartEdit = (event: MouseEvent) => {
    stop(event);
    const initial = decision?.action === 'CORRECT' ? decision.value : fact.value;
    setDraft(initial);
    setEditing(true);
    onDecisionChange({ factId, action: 'CORRECT', value: initial });
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    onDecisionChange({ factId, action: 'CORRECT', value });
  };

  const handleSaveEdit = (event: MouseEvent | KeyboardEvent) => {
    stop(event);
    if (!draft.trim()) return;
    onDecisionChange({ factId, action: 'CORRECT', value: draft });
    setEditing(false);
  };

  const handleCancelEdit = (event: MouseEvent | KeyboardEvent) => {
    stop(event);
    setEditing(false);
    if (decision?.action === 'CORRECT' && !decision.value.trim()) {
      setDraft(fact.value);
    }
  };

  const handleSkip = () => {
    setEditing(false);
    onDecisionChange({ factId, action: 'REJECT' });
  };

  const effectiveValue = decision?.action === 'CORRECT' ? decision.value : fact.value;
  const isAccepted = decision?.action === 'ACCEPT';
  const isCorrected = decision?.action === 'CORRECT' && decision.value.trim().length > 0;
  const isIncompleteEdit = decision?.action === 'CORRECT' && decision.value.trim().length === 0;
  const isSkipped = decision?.action === 'REJECT';
  const categoryWarning = isCategoryEnumWarning(fact, decision);
  const discrepancy = detectIdentityDiscrepancy(fact, userProduct);

  return (
    <div
      data-testid={`fact-row-${factId}`}
      data-selected={isSelected ? 'true' : 'false'}
      data-status={decision?.action ?? 'UNRESOLVED'}
      className={cn(
        'group rounded-lg border transition-colors',
        isSelected
          ? 'border-border-selected bg-surface-selected/55'
          : 'border-transparent bg-surface-raised/40 hover:border-border/80 hover:bg-surface-hover/55',
      )}
    >
      <div className="flex min-w-0 items-start justify-between gap-2 px-3 py-2.5">
        {/* Left: Semantic Selection Button (Sibling of Actions — Zero Nested Buttons) */}
        <button
          type="button"
          data-testid={`fact-select-${factId}`}
          aria-current={isSelected ? 'true' : undefined}
          onClick={onSelect}
          className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            aria-hidden="true"
            className={cn(
              'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
              isAccepted && 'border-success/60 bg-success/15 text-success',
              isCorrected && 'border-warning/60 bg-warning/15 text-warning',
              isSkipped && 'border-border-strong bg-surface-interactive text-muted-foreground',
              !isAccepted && !isCorrected && !isSkipped && 'border-border-strong bg-transparent',
            )}
          >
            {isAccepted && <Check className="h-2.5 w-2.5 stroke-[2.5]" />}
            {isCorrected && <Pencil className="h-2.5 w-2.5" />}
            {isSkipped && <MinusCircle className="h-2.5 w-2.5" />}
          </span>

          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">{label}</span>
              {fact.origin === 'INFERRED' && (
                <span className="inline-flex items-center rounded border border-warning/35 bg-warning/10 px-1.5 py-0 text-[10px] font-medium leading-4 text-warning">
                  Suy luận
                </span>
              )}
              {discrepancy.status === 'match' && !isCorrected && !isSkipped && (
                <span
                  data-testid={`fact-user-match-${factId}`}
                  className="inline-flex items-center rounded border border-success/35 bg-success/10 px-1.5 py-0 text-[10px] font-medium leading-4 text-success"
                >
                  Khớp thông tin đã nhập
                </span>
              )}
              {discrepancy.status === 'conflict' && !isSkipped && !isCorrected && (
                <span
                  data-testid={`fact-user-conflict-badge-${factId}`}
                  className="inline-flex items-center rounded border border-warning/45 bg-warning/15 px-1.5 py-0 text-[10px] font-medium leading-4 text-warning"
                >
                  Khác thông tin đã nhập
                </span>
              )}
              {isCorrected && (
                <span className="inline-flex items-center rounded border border-border-strong bg-surface-interactive px-1.5 py-0 text-[10px] font-medium leading-4 text-foreground-secondary">
                  Đã sửa
                </span>
              )}
              {isSkipped && (
                <span className="inline-flex items-center rounded border border-border bg-surface-interactive/70 px-1.5 py-0 text-[10px] font-medium leading-4 text-muted-foreground">
                  Đã bỏ qua
                </span>
              )}
            </div>

            <p
              className={cn(
                'break-words text-sm leading-snug',
                isSkipped
                  ? 'text-muted-foreground line-through'
                  : 'font-medium text-foreground',
              )}
            >
              {effectiveValue || <span className="italic text-muted-foreground">Chưa có giá trị</span>}
            </p>
          </div>
        </button>

        {/* Right: Compact Accessible Review Actions */}
        <div
          className="flex shrink-0 items-center gap-1"
          onClick={stop}
          onKeyDown={stop}
        >
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                disabled={busy}
                data-testid={`fact-accept-${factId}`}
                aria-label="Đúng"
                aria-pressed={isAccepted}
                onClick={handleAccept}
                className={cn(
                  'h-7 w-7 rounded-md border',
                  isAccepted
                    ? 'border-success/50 bg-success/15 text-success hover:bg-success/20 hover:text-success'
                    : 'border-border/70 bg-surface-interactive/70 text-foreground-secondary hover:border-border-selected hover:bg-surface-hover hover:text-foreground',
                )}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent className="border border-border bg-popover text-popover-foreground shadow-md">
              Xác nhận đúng
            </TooltipContent>
          </Tooltip>

          {editable && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  disabled={busy}
                  data-testid={`fact-edit-${factId}`}
                  aria-label="Chỉnh sửa"
                  aria-pressed={decision?.action === 'CORRECT'}
                  onClick={handleStartEdit}
                  className={cn(
                    'h-7 w-7 rounded-md border',
                    decision?.action === 'CORRECT'
                      ? 'border-warning/50 bg-warning/15 text-warning hover:bg-warning/20 hover:text-warning'
                      : 'border-border/70 bg-surface-interactive/70 text-foreground-secondary hover:border-border-selected hover:bg-surface-hover hover:text-foreground',
                  )}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent className="border border-border bg-popover text-popover-foreground shadow-md">
                Chỉnh sửa giá trị
              </TooltipContent>
            </Tooltip>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                disabled={busy}
                data-testid={`fact-more-${factId}`}
                aria-label={`Tùy chọn khác cho ${label}`}
                className={cn(
                  'h-7 w-7 rounded-md border',
                  isSkipped
                    ? 'border-border-selected bg-surface-selected text-foreground'
                    : 'border-border/70 bg-surface-interactive/70 text-foreground-secondary hover:border-border-selected hover:bg-surface-hover hover:text-foreground',
                )}
              >
                <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44 border-border bg-popover">
              <DropdownMenuItem
                data-testid={`fact-skip-${factId}`}
                onSelect={handleSkip}
                className="cursor-pointer gap-2 text-xs"
              >
                <MinusCircle className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                <span>{isSkipped ? 'Đang bỏ qua' : 'Bỏ qua'}</span>
              </DropdownMenuItem>
              {isCorrected && (
                <DropdownMenuItem
                  onSelect={() => {
                    setEditing(false);
                    setDraft(fact.value);
                    onDecisionChange({ factId, action: 'ACCEPT' });
                  }}
                  className="cursor-pointer gap-2 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  <span>Khôi phục giá trị gốc</span>
                </DropdownMenuItem>
              )}
              {onOpenMobileEvidence && (
                <DropdownMenuItem
                  onSelect={() => {
                    onSelect();
                    onOpenMobileEvidence();
                  }}
                  className="cursor-pointer gap-2 text-xs lg:hidden"
                >
                  <Eye className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  <span>Xem bằng chứng ảnh</span>
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Inline Editor */}
      {editing && (
        <div
          data-testid={`fact-editor-${factId}`}
          className="space-y-2 border-t border-border/70 px-3 py-2.5"
          onClick={stop}
        >
          {fact.field === 'category' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground">Chọn chuẩn hệ thống:</span>
              {(['Skincare', 'Cosmetics'] as const).map((canonical) => (
                <Button
                  key={canonical}
                  type="button"
                  size="sm"
                  variant={draft.trim() === canonical ? 'secondary' : 'outline'}
                  disabled={busy}
                  data-testid={`fact-category-quick-${canonical.toLowerCase()}-${factId}`}
                  onClick={(event) => {
                    stop(event);
                    setDraft(canonical);
                    onDecisionChange({ factId, action: 'CORRECT', value: canonical });
                    setEditing(false);
                  }}
                  className="h-6 px-2 text-[11px]"
                >
                  {canonical}
                </Button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <Input
              ref={inputRef}
              maxLength={1000}
              disabled={busy}
              aria-label={`Chỉnh sửa ${label}`}
              value={draft}
              onChange={(event) => handleDraftChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  handleSaveEdit(event);
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  handleCancelEdit(event);
                }
              }}
              className="h-8 min-w-[180px] flex-1 bg-surface-interactive text-xs"
            />
            <Button
              type="button"
              size="sm"
              disabled={busy || !draft.trim()}
              onClick={handleSaveEdit}
              className="h-8 px-2.5 text-xs"
            >
              Lưu
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={handleCancelEdit}
              aria-label="Đóng chỉnh sửa"
              className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
          {isIncompleteEdit && (
            <p className="text-[11px] text-destructive">
              Giá trị chỉnh sửa không được để trống.
            </p>
          )}
        </div>
      )}

      {/* Explicit identity discrepancy resolution when AI observation differs from user input */}
      {discrepancy.status === 'conflict' && discrepancy.userValue && !editing && (
        <div
          role="status"
          data-testid={`fact-user-conflict-${factId}`}
          onClick={stop}
          className="space-y-1.5 border-t border-warning/30 bg-warning/10 px-3 py-2 text-[11px]"
        >
          <div className="flex items-start gap-1.5 font-medium text-warning">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Thông tin trên ảnh khác với thông tin bạn đã nhập. Vui lòng kiểm tra lại.</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-foreground-secondary">
            <span>
              Bạn đã nhập: <strong className="text-foreground">{discrepancy.userValue}</strong>
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              data-testid={`fact-keep-user-${factId}`}
              onClick={(event) => {
                stop(event);
                handleSkip();
              }}
              className="h-6 border-warning/40 bg-card px-2 text-[11px] font-medium text-foreground hover:bg-surface-hover"
            >
              {isSkipped ? 'Đang giữ thông tin đã nhập' : 'Giữ thông tin đã nhập'}
            </Button>
          </div>
        </div>
      )}

      {/* Inline backend enum validation hint for category with one-click canonical mapping */}
      {categoryWarning && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-destructive/25 bg-destructive/10 px-3 py-1.5 text-[11px] text-destructive">
          <div className="flex items-start gap-1.5">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Hệ thống chỉ chấp nhận <strong>Skincare</strong> hoặc <strong>Cosmetics</strong> — chọn nhanh chuẩn hóa hoặc bỏ qua mục này.
            </span>
          </div>
          <div className="flex items-center gap-1.5" onClick={stop}>
            {(['Skincare', 'Cosmetics'] as const).map((canonical) => (
              <Button
                key={canonical}
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                data-testid={`fact-category-normalize-${canonical.toLowerCase()}-${factId}`}
                onClick={(event) => {
                  stop(event);
                  setDraft(canonical);
                  setEditing(false);
                  onDecisionChange({ factId, action: 'CORRECT', value: canonical });
                }}
                className="h-6 border-destructive/35 bg-card px-2 text-[11px] font-medium text-foreground hover:bg-surface-hover"
              >
                Dùng {canonical}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export interface ProductMissingAttributeRowProps {
  readonly field: DesignFactFieldKey;
  readonly isSelected: boolean;
  readonly onSelect: () => void;
}

export function ProductMissingAttributeRow({
  field,
  isSelected,
  onSelect,
}: ProductMissingAttributeRowProps) {
  const label = PRODUCT_FACT_LABELS[field];
  return (
    <button
      type="button"
      data-testid={`missing-row-${field}`}
      data-selected={isSelected ? 'true' : 'false'}
      aria-current={isSelected ? 'true' : undefined}
      onClick={onSelect}
      className={cn(
        'flex w-full min-w-0 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        isSelected
          ? 'border-border-selected bg-surface-selected/55'
          : 'border-transparent bg-surface-raised/30 hover:border-border/80 hover:bg-surface-hover/55',
      )}
    >
      <div className="min-w-0 space-y-0.5">
        <span className="block text-xs font-medium text-muted-foreground">{label}</span>
        <span className="block text-xs italic text-text-muted">Chưa nhận diện được từ ảnh</span>
      </div>
      <span className="shrink-0 rounded border border-border bg-surface-interactive/70 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
        Thiếu dữ liệu
      </span>
    </button>
  );
}
