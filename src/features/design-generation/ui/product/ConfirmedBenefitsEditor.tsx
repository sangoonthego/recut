import { useRef, useState } from 'react';
import { Check, Pencil, Plus, X } from 'lucide-react';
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
 * Compact, grounded optional product benefits editor and read-only display.
 * Never fabricates benefits or promotional claims when none have been entered or verified.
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
  const [adding, setAdding] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const addInputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setDraft('');
    addInputRef.current?.focus();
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
        className="flex-1 rounded-lg border border-border/60 bg-surface-raised/50 px-3 py-2.5"
      >
        {benefits.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {benefits.map((benefit, index) => (
              <span
                key={`${benefit}-${index}`}
                data-testid={`confirmed-benefit-chip-${index}`}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground"
              >
                <span className="truncate">{benefit}</span>
              </span>
            ))}
          </div>
        ) : (
          <p
            data-testid="confirmed-benefits-empty"
            className="text-xs text-muted-foreground"
          >
            Chưa có công dụng được xác nhận. Bạn có thể bổ sung công dụng chính thức khi chỉnh sửa thông tin.
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="confirmed-benefits-editor"
      className="space-y-2.5 rounded-xl border border-border bg-surface-raised/45 p-3"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {benefits.map((benefit, index) =>
          editingIndex === index ? (
            <div
              key={`edit-${index}`}
              className="inline-flex items-center gap-1 rounded-full border border-primary/50 bg-card px-2 py-0.5"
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
                className="h-6 w-44 border-0 bg-transparent px-1 text-xs focus-visible:ring-0"
                autoFocus
              />
              <button
                type="button"
                onClick={handleCommitEdit}
                aria-label="Lưu công dụng"
                className="rounded-full p-0.5 text-success hover:bg-surface-hover cursor-pointer"
              >
                <Check className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => setEditingIndex(null)}
                aria-label="Hủy sửa công dụng"
                className="rounded-full p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <span
              key={`${benefit}-${index}`}
              data-testid={`confirmed-benefit-chip-${index}`}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border-strong/70 bg-card px-2.5 py-1 text-xs font-medium text-foreground"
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

        {!adding && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            data-testid="open-add-benefit-button"
            onClick={() => {
              setAdding(true);
              setTimeout(() => addInputRef.current?.focus(), 0);
            }}
            className="h-7 gap-1 rounded-full border-dashed border-border-strong bg-transparent px-2.5 text-xs font-medium text-foreground-secondary hover:border-primary/50 hover:bg-primary/5 hover:text-foreground"
          >
            <Plus className="h-3 w-3 text-primary" aria-hidden="true" />
            Thêm công dụng
          </Button>
        )}

        {benefits.length === 0 && !adding && (
          <span
            data-testid="confirmed-benefits-empty"
            className="text-xs text-muted-foreground"
          >
            Chưa có công dụng được xác nhận.
          </span>
        )}
      </div>

      {adding && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Input
            ref={addInputRef}
            value={draft}
            disabled={disabled}
            data-testid="add-benefit-input"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSubmit();
              } else if (e.key === 'Escape') {
                setDraft('');
                setAdding(false);
              }
            }}
            placeholder="Nhập công dụng chính thức của sản phẩm…"
            aria-label="Thêm công dụng sản phẩm"
            className="h-8 min-w-[200px] flex-1 text-xs"
            autoFocus
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={disabled || !draft.trim()}
            data-testid="confirm-add-benefit-button"
            onClick={handleSubmit}
            aria-label="Xác nhận thêm công dụng"
            className="h-8 gap-1 px-2.5 text-xs font-medium"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Thêm
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => {
              setDraft('');
              setAdding(false);
            }}
            aria-label="Đóng ô thêm công dụng"
            className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            Xong
          </Button>
        </div>
      )}
    </div>
  );
}
