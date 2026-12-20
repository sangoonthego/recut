import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import type { ProductReviewGroupId } from './product-review-model';

export interface ProductAttributeGroupProps {
  readonly id: ProductReviewGroupId;
  readonly title: string;
  readonly itemCount: number;
  readonly unresolvedCount?: number;
  readonly badgeText?: string;
  readonly badgeTone?: 'neutral' | 'proposed' | 'advisory';
  readonly defaultOpen?: boolean;
  readonly children: ReactNode;
}

export function ProductAttributeGroup({
  id,
  title,
  itemCount,
  unresolvedCount = 0,
  badgeText,
  badgeTone = 'neutral',
  defaultOpen = true,
  children,
}: ProductAttributeGroupProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      data-testid={`attribute-group-${id}`}
      className="rounded-lg border border-border/80 bg-background/40"
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-surface-hover/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex min-w-0 items-center gap-2">
            {open ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
            <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-foreground-secondary">
              {title}
            </span>
            {badgeText && (
              <span
                className={cn(
                  'shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium normal-case tracking-normal',
                  badgeTone === 'proposed' && 'border-primary/35 bg-primary/10 text-primary',
                  badgeTone === 'advisory' && 'border-border-strong bg-surface-interactive text-muted-foreground',
                  badgeTone === 'neutral' && 'border-border bg-surface-interactive text-foreground-secondary',
                )}
              >
                {badgeText}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2 text-[11px] text-muted-foreground">
            {unresolvedCount > 0 && (
              <span className="font-medium text-warning">
                {unresolvedCount} cần duyệt
              </span>
            )}
            <span className="tabular-nums">{itemCount}</span>
          </div>
        </button>
      </CollapsibleTrigger>

      <CollapsibleContent className="space-y-1 border-t border-border/60 p-1.5">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
