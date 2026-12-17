import {
  Check,
  Edit2,
  Heart,
  Plus,
  Shield,
  Smile,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { type ProductReviewView } from '../model/product-review';
import { ProductMediaPicker } from './ProductMediaPicker';

interface SignalChipRowProps {
  label: string;
  items: string[];
  onRemove: (index: number) => void;
  onAdd: () => void;
}

function SignalChipRow({ label, items, onRemove, onAdd }: SignalChipRowProps) {
  return (
    <div className="flex flex-col gap-1.5 px-3.5 py-2 sm:flex-row sm:items-center sm:gap-2">
      <span className="w-24 shrink-0 text-xs font-medium text-text-secondary">{label}</span>
      <div className="flex flex-1 flex-wrap items-center gap-1.5">
        {items.map((item, index) => (
          <span
            key={`${item}-${index}`}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2 py-1 text-xs font-medium text-foreground"
          >
            {item}
            <button
              type="button"
              onClick={() => onRemove(index)}
              className="ml-0.5 text-text-secondary hover:text-foreground"
              aria-label={`Xóa ${item}`}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-surface-interactive px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover"
        >
          <Plus className="h-3 w-3" />
          Thêm
        </button>
      </div>
    </div>
  );
}

interface ProductIdentityCardProps {
  data: ProductReviewView;
  onEdit: () => void;
  onRemoveBenefit: (index: number) => void;
  onRemoveClaim: (index: number) => void;
  onRemoveIngredient: (index: number) => void;
  onAddChip: (type: 'benefit' | 'claim' | 'ingredient') => void;
}

export function ProductIdentityCard({
  data,
  onEdit,
  onRemoveBenefit,
  onRemoveClaim,
  onRemoveIngredient,
  onAddChip,
}: ProductIdentityCardProps) {
  return (
    <div
      data-testid="product-identity-card"
      className="flex h-full flex-col justify-between gap-3 rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5"
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold text-ink">Thông tin sản phẩm</h2>
          <Button
            variant="outline"
            size="sm"
            onClick={onEdit}
            className="h-8 gap-1.5 rounded-lg border-border text-xs font-medium text-ink hover:bg-surface-alt"
          >
            <Edit2 className="h-3.5 w-3.5 text-text-secondary" />
            Chỉnh sửa
          </Button>
        </div>

        {/* Compact Identity Block: Full-width Name + Price, 2-col Brand/Category, concise Description */}
        <div className="overflow-hidden rounded-xl border border-border/80 bg-surface text-sm">
          <div className="group flex flex-wrap items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-wide text-text-secondary">
                Tên sản phẩm
              </div>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span className="break-words text-[15px] font-bold leading-snug text-ink">
                  {data.name}
                </span>
                <button
                  type="button"
                  onClick={onEdit}
                  aria-label="Chỉnh sửa tên sản phẩm"
                  className="shrink-0 p-0.5 text-text-secondary/50 opacity-0 transition-opacity hover:text-ink group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <Edit2 className="h-3 w-3" />
                </button>
              </div>
            </div>
            <div className="shrink-0 sm:text-right">
              <div className="text-[11px] font-medium uppercase tracking-wide text-text-secondary">
                Giá
              </div>
              <div className="mt-0.5 text-[15px] font-bold tabular-nums text-ink">
                {data.price}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 divide-y divide-border border-b border-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            <div className="flex items-center justify-between gap-2 px-3.5 py-2">
              <span className="whitespace-nowrap text-xs font-medium text-text-secondary">Thương hiệu</span>
              <span className="truncate text-[13px] font-semibold text-ink">{data.brand}</span>
            </div>
            <div className="flex items-center justify-between gap-2 px-3.5 py-2">
              <span className="whitespace-nowrap text-xs font-medium text-text-secondary">Danh mục</span>
              <span className="inline-flex items-center whitespace-nowrap rounded-md border border-border bg-surface-raised px-2 py-0.5 text-xs font-semibold text-foreground">
                {data.category}
              </span>
            </div>
          </div>

          <div className="px-3.5 py-2.5">
            <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-text-secondary">
              Mô tả ngắn
            </div>
            <p className="text-[13px] font-normal leading-snug text-ink/90">
              {data.description}
            </p>
          </div>
        </div>

        {/* 3 Compact Signal Rows */}
        <div className="divide-y divide-border rounded-xl border border-border/80 bg-surface">
          <SignalChipRow
            label="Lợi ích phát hiện"
            items={data.benefits}
            onRemove={onRemoveBenefit}
            onAdd={() => onAddChip('benefit')}
          />
          <SignalChipRow
            label="Claim phát hiện"
            items={data.claims}
            onRemove={onRemoveClaim}
            onAdd={() => onAddChip('claim')}
          />
          <SignalChipRow
            label="Thành phần chính"
            items={data.ingredients}
            onRemove={onRemoveIngredient}
            onAdd={() => onAddChip('ingredient')}
          />
        </div>
      </div>
    </div>
  );
}

interface ProductSupportColumnProps {
  projectId: string;
  isServerProfile: boolean;
  data: ProductReviewView;
  activeHeroAssetId: string;
  activeHeroAsset: ProductReviewView['assets'][number];
  onSelectHeroAsset: (id: string) => void;
}

export function ProductSupportColumn({
  projectId,
  isServerProfile,
  data,
  activeHeroAssetId,
  activeHeroAsset,
  onSelectHeroAsset,
}: ProductSupportColumnProps) {
  return (
    <div data-testid="product-support-column" className="flex h-full flex-col gap-3">
      {/* 1. Tài sản sản phẩm */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-bold text-ink">Tài sản sản phẩm</h2>
          <span className="text-xs text-text-secondary">
            {isServerProfile
              ? 'Ảnh của dự án'
              : `${data.assets.filter((asset) => asset.selected).length} ảnh được trích xuất`}
          </span>
        </div>

        {isServerProfile ? (
          <ProductMediaPicker projectId={projectId} />
        ) : (
          <>
            <div className="relative h-[176px] w-full overflow-hidden rounded-xl border border-border bg-surface-alt shadow-inner">
              <img
                src={activeHeroAsset.src}
                alt={activeHeroAsset.title}
                className="h-full w-full object-cover transition-all duration-300"
              />
            </div>

            <div className="grid grid-cols-4 gap-2">
              {data.assets.slice(0, 4).map((thumb) => {
                const isSelected = thumb.id === activeHeroAssetId;
                return (
                  <button
                    key={thumb.id}
                    type="button"
                    onClick={() => onSelectHeroAsset(thumb.id)}
                    className={cn(
                      'relative h-12 overflow-hidden rounded-lg border transition-all',
                      isSelected
                        ? 'border-2 border-border-selected opacity-100 ring-1 ring-border-selected shadow-sm'
                        : 'border-border opacity-70 hover:opacity-100',
                    )}
                  >
                    <img
                      src={thumb.src}
                      alt={thumb.title}
                      className="h-full w-full object-cover"
                    />
                    {isSelected && (
                      <div className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* 2. Review khách hàng */}
      <div className="rounded-2xl border border-border bg-surface px-4 py-3 shadow-sm">
        <div className="text-xs font-semibold text-foreground">Review khách hàng</div>
        {isServerProfile ? (
          <p className="mt-1 text-xs text-text-secondary">
            Chưa có review khách hàng được cung cấp trong hồ sơ này.
          </p>
        ) : (
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 flex-1 text-xs italic text-text-secondary/85">
              Tổng hợp từ phản hồi người mua trên sàn TMĐT.
            </p>
            <div className="flex shrink-0 items-center gap-2">
              <span className="inline-flex items-center rounded-lg border border-border bg-surface-raised px-2.5 py-1 text-[13px] font-bold tabular-nums text-foreground">
                4.8 / 5.0
              </span>
              <span className="whitespace-nowrap text-xs text-text-secondary">
                ({(data.reviews?.total ?? 128).toLocaleString()} đánh giá)
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 3. Gợi ý creative từ AI */}
      <div className="flex flex-1 flex-col justify-start gap-2 rounded-2xl border border-border bg-surface px-4 py-3 shadow-sm">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Sparkles className="h-3.5 w-3.5 text-primary" />
          <span>{isServerProfile ? 'Thông tin làm cơ sở creative' : 'Gợi ý creative từ AI'}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isServerProfile ? (
            data.aiTags.map((tag) => (
              <span
                key={tag.id}
                className="rounded-md border border-border bg-surface-raised px-2.5 py-1 text-xs text-text-secondary"
              >
                {tag.label}
              </span>
            ))
          ) : (
            <>
              <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground-secondary">
                <Heart className="h-3 w-3 text-text-secondary" />
                Cream
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground-secondary">
                <Star className="h-3 w-3 text-text-secondary" />
                Hydrating
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground-secondary">
                <Shield className="h-3 w-3 text-text-secondary" />
                Barrier repair
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground-secondary">
                <Smile className="h-3 w-3 text-text-secondary" />
                Sensitive skin
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
