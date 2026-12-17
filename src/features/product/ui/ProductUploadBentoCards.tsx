import { useEffect, useId, useRef, useState, type ChangeEvent, type KeyboardEvent, type RefObject } from 'react';
import { AlertCircle, Check, ChevronDown, Plus, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { PendingProductImage } from '../api/product-media';
import { ProductMediaPicker } from './ProductMediaPicker';
import { VndPriceInput } from './VndPriceInput';

export interface ManualProductFormState {
  name: string;
  brand: string;
  category: string;
  family: 'Skincare' | 'Cosmetics';
  price: string;
  targetAudience: string;
  description: string;
  benefits: string[];
  ingredients: string[];
  claims: string[];
  selectedImage: string;
  customImageUrl: string;
}

export interface DemoProductPreset {
  id: string;
  name: string;
  image: string;
}

interface ProductCoreFormCardProps {
  demo: boolean;
  manualForm: ManualProductFormState;
  validationErrors: Record<string, string>;
  categorySuggestions: string[];
  onChangeField: <K extends keyof ManualProductFormState>(
    field: K,
    value: ManualProductFormState[K],
  ) => void;
  onClearError: (field: string) => void;
}

const FAMILY_OPTIONS: readonly Array<'Skincare' | 'Cosmetics'>[number][] = ['Skincare', 'Cosmetics'];

function ProductFamilySelect({
  value,
  onChange,
}: {
  value: 'Skincare' | 'Cosmetics';
  onChange: (next: 'Skincare' | 'Cosmetics') => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleSelect = (option: 'Skincare' | 'Cosmetics') => {
    onChange(option);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setIsOpen(true);
      const currentIdx = FAMILY_OPTIONS.indexOf(value);
      const nextIdx =
        event.key === 'ArrowDown'
          ? (currentIdx + 1) % FAMILY_OPTIONS.length
          : (currentIdx - 1 + FAMILY_OPTIONS.length) % FAMILY_OPTIONS.length;
      requestAnimationFrame(() => optionRefs.current[nextIdx]?.focus());
    }
  };

  return (
    <div ref={containerRef} className="relative">
      {/* Synchronized native select preserves Playwright selectOption('Skincare'|'Cosmetics') */}
      <select
        aria-label="Nhóm sản phẩm"
        tabIndex={-1}
        value={value}
        onChange={(e) => onChange(e.target.value as 'Skincare' | 'Cosmetics')}
        className="sr-only"
      >
        {FAMILY_OPTIONS.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>

      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-label={`Chọn nhóm sản phẩm: ${value}`}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          'flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 text-sm font-medium text-foreground transition-all',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          isOpen
            ? 'border-border-selected bg-surface-raised shadow-xs ring-1 ring-border-selected/40'
            : 'border-border bg-input hover:border-border-strong hover:bg-surface-raised/60',
        )}
      >
        <span className="truncate">{value}</span>
        <span
          aria-hidden="true"
          className={cn(
            'flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors',
            isOpen ? 'bg-surface-selected text-foreground' : 'bg-surface-raised/80',
          )}
        >
          <ChevronDown
            className={cn('h-3.5 w-3.5 transition-transform duration-150', isOpen && 'rotate-180')}
            strokeWidth={2.25}
          />
        </span>
      </button>

      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Danh sách nhóm sản phẩm"
          className="absolute left-0 top-full z-50 mt-1.5 w-full min-w-[144px] rounded-xl border border-border-strong bg-popover p-1 shadow-xl backdrop-blur-xl dark:border-white/12 dark:bg-[#14161C] dark:shadow-[0_14px_36px_rgba(0,0,0,0.75)]"
        >
          {FAMILY_OPTIONS.map((option, index) => {
            const isSelected = value === option;
            return (
              <button
                key={option}
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelect(option)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    const next =
                      e.key === 'ArrowDown'
                        ? (index + 1) % FAMILY_OPTIONS.length
                        : (index - 1 + FAMILY_OPTIONS.length) % FAMILY_OPTIONS.length;
                    optionRefs.current[next]?.focus();
                  } else if (e.key === 'Tab') {
                    setIsOpen(false);
                  }
                }}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isSelected
                    ? 'bg-surface-selected font-semibold text-foreground dark:bg-white/[0.1] dark:text-white'
                    : 'font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white',
                )}
              >
                <span>{option}</span>
                {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-foreground dark:text-white" strokeWidth={2.5} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ProductCoreFormCard({
  demo,
  manualForm,
  validationErrors,
  categorySuggestions,
  onChangeField,
  onClearError,
}: ProductCoreFormCardProps) {
  return (
    <div
      data-testid="product-core-card"
      className="flex h-full flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-border/80 pb-3">
          <h2 className="text-base font-bold text-ink">Thông tin cốt lõi</h2>
          <span className="text-[11.5px] text-muted-foreground">
            <span className="text-primary">*</span> là bắt buộc
          </span>
        </div>

        {/* Row 1: Tên sản phẩm & Thương hiệu */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-foreground">
              Tên sản phẩm <span className="text-primary">*</span>
            </label>
            <Input
              data-testid="product-name"
              type="text"
              value={manualForm.name}
              onChange={(e) => {
                onChangeField('name', e.target.value);
                onClearError('name');
              }}
              placeholder="Nuvia Ceramide Barrier Cream"
              className={cn(
                'h-10 rounded-xl text-sm',
                validationErrors.name && 'border-red-400 focus-visible:border-red-500 focus-visible:ring-red-400/20',
              )}
            />
            {validationErrors.name && (
              <p role="alert" className="mt-1 flex items-center gap-1 text-[11.5px] text-red-600">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {validationErrors.name}
              </p>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-ink">
              Thương hiệu {!demo && <span className="text-primary">*</span>}
            </label>
            <Input
              data-testid="product-brand"
              type="text"
              value={manualForm.brand}
              onChange={(e) => onChangeField('brand', e.target.value)}
              placeholder="Nuvia, Cocoon, La Roche-Posay"
              className="h-10 rounded-xl text-sm"
            />
          </div>
        </div>

        {/* Row 2: Nhóm + Danh mục + Giá on ONE row + compact quick category pills */}
        <div className="space-y-2">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
            {!demo && (
              <div className="sm:col-span-3">
                <label className="mb-1.5 block text-xs font-bold text-ink">Nhóm</label>
                <ProductFamilySelect
                  value={manualForm.family}
                  onChange={(next) => onChangeField('family', next)}
                />
              </div>
            )}

            <div className={demo ? 'sm:col-span-7' : 'sm:col-span-5'}>
              <label className="mb-1.5 block text-xs font-bold text-ink">Danh mục sản phẩm</label>
              <Input
                type="text"
                value={manualForm.category}
                onChange={(e) => onChangeField('category', e.target.value)}
                placeholder="Kem dưỡng ẩm / Serum"
                className="h-10 rounded-xl text-sm"
              />
            </div>

            <div className={demo ? 'sm:col-span-5' : 'sm:col-span-4'}>
              <label htmlFor="product-price-input" className="mb-1.5 block text-xs font-bold text-ink">Giá sản phẩm</label>
              <VndPriceInput
                id="product-price-input"
                value={manualForm.price}
                onValueChange={(nextPrice) => onChangeField('price', nextPrice)}
                placeholder="349.000 vnđ"
                className="h-10 rounded-xl text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {categorySuggestions.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => onChangeField('category', cat)}
                className="cursor-pointer rounded-md border border-border/70 bg-surface-alt px-2.5 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-ink"
              >
                + {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Row 3: Khách hàng mục tiêu */}
        <div>
          <label className="mb-1.5 block text-xs font-bold text-ink">
            Khách hàng mục tiêu (Target Audience)
          </label>
          <Input
            type="text"
            value={manualForm.targetAudience}
            onChange={(e) => onChangeField('targetAudience', e.target.value)}
            placeholder="Nữ 22-35 tuổi, da nhạy cảm, da đang treatment cần phục hồi"
            className="h-10 rounded-xl text-sm"
          />
        </div>

        {/* Row 4: Mô tả ngắn sản phẩm */}
        <div>
          <label className="mb-1.5 block text-xs font-bold text-ink">
            Mô tả ngắn sản phẩm <span className="text-primary">*</span>
          </label>
          <Textarea
            data-testid="product-description"
            rows={4}
            value={manualForm.description}
            onChange={(e) => {
              onChangeField('description', e.target.value);
              onClearError('description');
            }}
            placeholder="Mô tả công dụng cốt lõi, cảm giác khi dùng và điểm khác biệt của sản phẩm..."
            className={cn(
              'min-h-[108px] resize-none rounded-xl text-sm leading-relaxed',
              validationErrors.description && 'border-red-400 focus-visible:border-red-500 focus-visible:ring-red-400/20',
            )}
          />
          {validationErrors.description && (
            <p role="alert" className="mt-1 flex items-center gap-1 text-[11.5px] text-red-600">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {validationErrors.description}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

type SignalTabKey = 'benefits' | 'ingredients' | 'claims';

interface ProductSignalsMediaCardProps {
  projectId: string;
  demo: boolean;
  manualForm: ManualProductFormState;
  validationErrors: Record<string, string>;
  benefitInput: string;
  setBenefitInput: (val: string) => void;
  ingredientInput: string;
  setIngredientInput: (val: string) => void;
  claimInput: string;
  setClaimInput: (val: string) => void;
  benefitSuggestions: string[];
  ingredientSuggestions: string[];
  claimSuggestions: string[];
  onAddBenefit: (val: string) => void;
  onRemoveBenefit: (idx: number) => void;
  onAddIngredient: (val: string) => void;
  onRemoveIngredient: (idx: number) => void;
  onAddClaim: (val: string) => void;
  onRemoveClaim: (idx: number) => void;
  pendingImage?: PendingProductImage;
  onSelectPendingImage: (image: PendingProductImage | undefined) => void;
  submissionPending: boolean;
  demoProducts: DemoProductPreset[];
  fileInputRef: RefObject<HTMLInputElement>;
  onImageFileUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  onSelectDemoImage: (image: string) => void;
  onChangeCustomImageUrl: (url: string) => void;
  onClearCustomImageUrl: () => void;
}

export function ProductSignalsMediaCard({
  projectId,
  demo,
  manualForm,
  validationErrors,
  benefitInput,
  setBenefitInput,
  ingredientInput,
  setIngredientInput,
  claimInput,
  setClaimInput,
  benefitSuggestions,
  ingredientSuggestions,
  claimSuggestions,
  onAddBenefit,
  onRemoveBenefit,
  onAddIngredient,
  onRemoveIngredient,
  onAddClaim,
  onRemoveClaim,
  pendingImage,
  onSelectPendingImage,
  submissionPending,
  demoProducts,
  fileInputRef,
  onImageFileUpload,
  onSelectDemoImage,
  onChangeCustomImageUrl,
  onClearCustomImageUrl,
}: ProductSignalsMediaCardProps) {
  const [activeTab, setActiveTab] = useState<SignalTabKey>('benefits');

  const tabs: Array<{ key: SignalTabKey; label: string; count: number }> = [
    { key: 'benefits', label: 'Lợi ích', count: manualForm.benefits.length },
    { key: 'ingredients', label: 'Thành phần', count: manualForm.ingredients.length },
    { key: 'claims', label: 'Claims', count: manualForm.claims.length },
  ];

  const activeConfig = {
    benefits: {
      value: benefitInput,
      setValue: setBenefitInput,
      items: manualForm.benefits,
      suggestions: benefitSuggestions,
      placeholder: 'Cấp ẩm sâu, Phục hồi da...',
      emptyText: 'Chưa có lợi ích nào được thêm',
      onAdd: onAddBenefit,
      onRemove: onRemoveBenefit,
    },
    ingredients: {
      value: ingredientInput,
      setValue: setIngredientInput,
      items: manualForm.ingredients,
      suggestions: ingredientSuggestions,
      placeholder: 'Ceramide, Panthenol, Hyaluronic Acid...',
      emptyText: 'Chưa có thành phần nào',
      onAdd: onAddIngredient,
      onRemove: onRemoveIngredient,
    },
    claims: {
      value: claimInput,
      setValue: setClaimInput,
      items: manualForm.claims,
      suggestions: claimSuggestions,
      placeholder: 'Nhập claim (Không hương liệu, Dưỡng ẩm 24h...)',
      emptyText: 'Chưa có claim nào',
      onAdd: onAddClaim,
      onRemove: onRemoveClaim,
    },
  }[activeTab];

  return (
    <div
      data-testid="product-signals-media-card"
      className="flex h-full flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6"
    >
      {/* 1. 3-Tab Signal Switcher (Lợi ích · Thành phần · Claims) */}
      <div className="space-y-3.5">
        <div
          role="tablist"
          aria-label="Tín hiệu sản phẩm"
          className="flex flex-wrap items-center gap-1.5 border-b border-border/80 pb-2.5"
        >
          {tabs.map((tab) => {
            const selected = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  'cursor-pointer rounded-lg border px-3 py-1.5 text-[13px] transition-colors',
                  selected
                    ? 'border-border-selected bg-surface-selected font-semibold text-foreground'
                    : 'border-transparent font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground',
                )}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>

        {/* Active Signal Tab Input + Chips + Suggestions */}
        <div role="tabpanel" className="space-y-2.5">
          <div className="flex items-center gap-2">
            <Input
              type="text"
              value={activeConfig.value}
              onChange={(e) => activeConfig.setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  activeConfig.onAdd(activeConfig.value);
                }
              }}
              placeholder={activeConfig.placeholder}
              className="h-9 min-w-0 flex-1 rounded-xl text-[13px]"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => activeConfig.onAdd(activeConfig.value)}
              className="h-9 shrink-0 cursor-pointer gap-1 rounded-xl px-3 text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" /> Thêm
            </Button>
          </div>

          <div className="flex min-h-[44px] flex-wrap items-center gap-2 rounded-xl border border-border/60 bg-surface-alt/40 p-2.5">
            {activeConfig.items.length === 0 ? (
              <span className="text-xs italic text-muted-foreground/75">{activeConfig.emptyText}</span>
            ) : (
              activeConfig.items.map((item, idx) => (
                <span
                  key={`${item}-${idx}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground shadow-2xs"
                >
                  {item}
                  <button
                    type="button"
                    aria-label={`Xóa ${item}`}
                    onClick={() => activeConfig.onRemove(idx)}
                    className="ml-0.5 cursor-pointer text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-0.5 text-[11.5px] text-muted-foreground">Gợi ý:</span>
            {activeConfig.suggestions.map((sug) => (
              <button
                key={sug}
                type="button"
                onClick={() => activeConfig.onAdd(sug)}
                className="cursor-pointer rounded-md border border-border bg-surface-interactive px-2.5 py-1 text-[11.5px] font-medium text-foreground-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                + {sug}
              </button>
            ))}
          </div>

          {validationErrors.benefits && (
            <p role="alert" className="flex items-center gap-1 text-[11.5px] text-red-600">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {validationErrors.benefits}
            </p>
          )}
        </div>
      </div>

      {/* 2. Hình ảnh sản phẩm */}
      <div className="space-y-2.5 border-t border-border/80 pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[13px] font-bold text-foreground">
            Hình ảnh sản phẩm {demo && <span className="text-primary">*</span>}
          </label>
          <span className="text-[11.5px] text-muted-foreground">
            {demo ? 'Ảnh xem trước demo' : 'Lưu vào dự án'}
          </span>
        </div>

        {!demo ? (
          <ProductMediaPicker
            projectId={projectId}
            selected={pendingImage}
            onSelect={onSelectPendingImage}
            disabled={submissionPending}
          />
        ) : (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {demoProducts.map((p) => {
                const isChosen = manualForm.selectedImage === p.image && !manualForm.customImageUrl;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectDemoImage(p.image)}
                    className={cn(
                      'group relative flex cursor-pointer flex-col items-center rounded-xl border p-2 text-center transition-all',
                      isChosen
                        ? 'border-2 border-border-selected bg-surface-selected shadow-xs'
                        : 'border-border/80 bg-surface-raised/40 hover:border-border-selected',
                    )}
                  >
                    <div className="mb-1.5 h-14 w-full overflow-hidden rounded-lg bg-card sm:h-16">
                      <img
                        src={p.image}
                        alt={p.name}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    <span className="line-clamp-1 text-[11px] font-semibold text-foreground">{p.name}</span>
                    {isChosen && (
                      <span className="absolute right-1.5 top-1.5 rounded-full bg-primary p-0.5 text-primary-foreground shadow-sm">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              className="hidden"
              onChange={onImageFileUpload}
            />

            <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                className="h-9 shrink-0 cursor-pointer gap-1.5 rounded-xl border-dashed border-primary/50 bg-primary/[0.04] px-3.5 text-xs font-semibold text-primary hover:border-primary hover:bg-primary/10"
              >
                <Upload className="h-3.5 w-3.5" />
                Tải ảnh từ máy tính
              </Button>
              <div className="relative flex min-w-0 flex-1 items-center gap-1.5">
                <Input
                  type="url"
                  value={manualForm.customImageUrl}
                  onChange={(e) => onChangeCustomImageUrl(e.target.value)}
                  placeholder="Hoặc dán URL hình ảnh (https://...)"
                  className="h-9 min-w-0 flex-1 rounded-xl text-[13px]"
                />
                {manualForm.customImageUrl && (
                  <button
                    type="button"
                    onClick={onClearCustomImageUrl}
                    title="Xóa ảnh tùy chỉnh"
                    className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border bg-surface-raised text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
