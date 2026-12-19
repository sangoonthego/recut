import { useState } from 'react';
import { Check, Pencil, Plus, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export interface ConfirmedBenefitsEditorProps {
  readonly benefits: readonly string[];
  readonly readOnly?: boolean;
  readonly disabled?: boolean;
  readonly onAdd: (benefit: string) => void;
  readonly onRemove: (index: number) => void;
  readonly onUpdate?: (index: number, value: string) => void;
}

/**
 * Clean, grounded confirmed-benefits editor and read-only display.
 * Never fabricates benefits or promotional claims when none have been verified.
 */
export function ConfirmedBenefitsEditor({
  benefits,
  readOnly = false,
  disabled = false,
  onAdd,
  onRemove,
  onUpdate,
}: ConfirmedBenefitsEditorProps) {
  const [draft, setDraft] = useState('');
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState('');

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setDraft('');
  };

  const handleStartEdit = (index: number, current: string) => {
    if (!onUpdate || readOnly || disabled) return;
    setEditingIndex(index);
    setEditingDraft(current);
  };

  const handleCommitEdit = () => {
    if (editingIndex === null || !onUpdate) return;
    const trimmed = editingDraft.trim();
    if (trimmed) {
      onUpdate(editingIndex, trimmed);
    }
    setEditingIndex(null);
    setEditingDraft('');
  };

  if (readOnly) {
    return (
      <div
        data-testid="confirmed-benefits-display"
        className="rounded-xl border border-border/80 bg-surface-raised/50 p-3"
      >
        {benefits.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {benefits.map((benefit, index) => (
              <span
                key={`${benefit}-${index}`}
                data-testid={`confirmed-benefit-chip-${index}`}
                className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground"
              >
                <span className="truncate">{benefit}</span>
              </span>
            ))}
          </div>
        ) : (
          <div data-testid="confirmed-benefits-empty" className="space-y-0.5 text-xs">
            <p className="font-medium text-foreground-secondary">
              Chưa có công dụng được xác nhận.
            </p>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Bạn có thể bổ sung công dụng dựa trên thông tin chính thức của sản phẩm.
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="confirmed-benefits-editor"
      className="flex flex-1 flex-col justify-between gap-2.5 rounded-xl border border-border bg-surface-raised/60 p-3"
    >
      {benefits.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {benefits.map((benefit, index) =>
            editingIndex === index ? (
              <div
                key={`edit-${index}`}
                className="inline-flex items-center gap-1 rounded-md border border-border-selected bg-card p-1"
              >
                <Input
                  value={editingDraft}
                  onChange={(e) => setEditingDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCommitEdit();
                    } else if (e.key === 'Escape') {
                      setEditingIndex(null);
                    }
                  }}
                  aria-label="Chỉnh sửa công dụng"
                  className="h-6 w-44 border-0 bg-transparent px-1.5 text-xs focus-visible:ring-0"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleCommitEdit}
                  aria-label="Lưu công dụng"
                  className="rounded p-0.5 text-success hover:bg-surface-hover cursor-pointer"
                >
                  <Check className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingIndex(null)}
                  aria-label="Hủy sửa công dụng"
                  className="rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <span
                key={`${benefit}-${index}`}
                data-testid={`confirmed-benefit-chip-${index}`}
                className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs text-foreground"
              >
                <span className="truncate">{benefit}</span>
                {onUpdate && !disabled && (
                  <button
                    type="button"
                    onClick={() => handleStartEdit(index, benefit)}
                    aria-label={`Sửa công dụng ${benefit}`}
                    className="shrink-0 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <Pencil className="h-2.5 w-2.5" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onRemove(index)}
                  aria-label={`Xóa công dụng ${benefit}`}
                  className="shrink-0 text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-40"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ),
          )}
        </div>
      ) : (
        <div
          data-testid="confirmed-benefits-empty"
          className="flex items-start gap-2 rounded-lg border border-dashed border-border/80 bg-background/40 px-2.5 py-2 text-xs"
        >
          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-medium text-foreground-secondary">
              Chưa có công dụng được xác nhận.
            </p>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Bạn có thể bổ sung công dụng dựa trên thông tin chính thức của sản phẩm.
            </p>
          </div>
        </div>
      )}

      <div className="flex gap-1.5">
        <Input
          value={draft}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            }
          }}
          placeholder="Thêm công dụng nổi bật của sản phẩm…"
          aria-label="Thêm công dụng sản phẩm"
          className="h-8 text-xs"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || !draft.trim()}
          onClick={handleSubmit}
          aria-label="Xác nhận thêm công dụng"
          className="h-8 w-8 shrink-0 p-0"
        >
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
