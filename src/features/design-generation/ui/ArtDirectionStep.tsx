import { useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Droplets,
  Eye,
  Info,
  Layers,
  Package,
  Palette,
  Pencil,
  SlidersHorizontal,
  Sparkles,
  User,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { DesignCampaignDto } from '@/api/design-generation';
import { cn } from '@/lib/utils';
import {
  CUSTOMIZABLE_ROLES,
  planSemanticAssets,
  SEMANTIC_ROLE_CATALOG,
} from '../model/planner';
import {
  CREATIVE_THEME_REGISTRY,
  getCreativeThemeById,
} from '../model/theme-registry';
import type {
  CollectionSizePreset,
  CreativeThemeId,
  SemanticAssetRoleId,
} from '../model/types';
import { useStudio as useDesignGenerationStore } from '../store/studio-context';

const COLLECTION_PRESETS: Array<{ value: CollectionSizePreset; label: string; hint: string }> = [
  { value: 1, label: '1 ảnh', hint: 'Chủ đạo' },
  { value: 3, label: '3 ảnh', hint: 'Bộ cơ bản' },
  { value: 5, label: '5 ảnh', hint: 'Trọn bộ' },
];

const ROLE_ICONS: Record<SemanticAssetRoleId, ComponentType<{ className?: string }>> = {
  hero: Camera,
  packaging: Package,
  lifestyle: User,
  artistic: Palette,
  texture: Droplets,
  'alternate-hero': Layers,
};

export interface ArtDirectionStepLiveMode {
  readonly isBackendMode: boolean;
  readonly eligibility?: DesignCampaignDto['eligibility'] | null;
  readonly eligibilityPanel: ReactNode;
}

export interface ArtDirectionStepProps {
  onBackToProduct: () => void;
  liveMode?: ArtDirectionStepLiveMode;
}

export function ArtDirectionStep({ onBackToProduct, liveMode }: ArtDirectionStepProps) {
  const [searchParams] = useSearchParams();
  const showDevSimControls = searchParams.get('simDebug') === '1';

  const product = useDesignGenerationStore((s) => s.product);
  const references = useDesignGenerationStore((s) => s.references);
  const selectedThemeId = useDesignGenerationStore((s) => s.selectedThemeId);
  const spec = useDesignGenerationStore((s) => s.spec);
  const simulatedFailureRole = useDesignGenerationStore((s) => s.simulatedFailureRole);

  const selectTheme = useDesignGenerationStore((s) => s.selectTheme);
  const setCollectionSize = useDesignGenerationStore((s) => s.setCollectionSize);
  const toggleCustomAssetRole = useDesignGenerationStore((s) => s.toggleCustomAssetRole);
  const resetCustomAssetRoles = useDesignGenerationStore((s) => s.resetCustomAssetRoles);
  const setIncludeMarketingContent = useDesignGenerationStore(
    (s) => s.setIncludeMarketingContent,
  );
  const setSimulatedFailureRole = useDesignGenerationStore(
    (s) => s.setSimulatedFailureRole,
  );

  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [moodboardLightboxOpen, setMoodboardLightboxOpen] = useState(false);

  const activeTheme = useMemo(
    () => getCreativeThemeById(selectedThemeId),
    [selectedThemeId],
  );

  const primaryRef = useMemo(
    () => references.find((ref) => ref.isPrimary) ?? references[0] ?? null,
    [references],
  );

  const backendAssignments = liveMode?.isBackendMode ? liveMode.eligibility?.assignments ?? null : null;

  const hasPackagingRef = useMemo(() => {
    if (backendAssignments) {
      return backendAssignments.some(
        (item) => item.requestedRole === 'packaging' && item.status === 'ELIGIBLE',
      );
    }
    return references.some((ref) => ref.role === 'packaging');
  }, [backendAssignments, references]);

  const plan = useMemo(
    () => planSemanticAssets(spec, references),
    [spec, references],
  );

  // In backend mode, synchronize planned asset roles & packaging fallback directly with
  // authoritative server eligibility instead of client-side mock role guesses.
  const displayPlannedAssets = useMemo(() => {
    if (!backendAssignments) {
      return plan.plannedAssets.map((item) => ({
        id: item.id,
        roleId: item.roleId,
        title: item.title,
        isFallback: item.isFallback,
        isIneligible: false,
      }));
    }
    const byRequested = new Map(backendAssignments.map((item) => [item.requestedRole, item]));
    return plan.plannedAssets.map((item) => {
      const requestedRole = item.roleId === 'alternate-hero' ? 'packaging' : item.roleId;
      const server = byRequested.get(requestedRole);
      if (!server) {
        return {
          id: item.id,
          roleId: item.roleId,
          title: item.title,
          isFallback: false,
          isIneligible: false,
        };
      }
      if (server.status === 'ELIGIBLE') {
        const effectiveRole = server.effectiveRole as SemanticAssetRoleId;
        return {
          id: item.id,
          roleId: effectiveRole,
          title: SEMANTIC_ROLE_CATALOG[effectiveRole].title,
          isFallback: false,
          isIneligible: false,
        };
      }
      if (server.status === 'FALLBACK') {
        const effectiveRole = server.effectiveRole as SemanticAssetRoleId;
        return {
          id: item.id,
          roleId: effectiveRole,
          title: SEMANTIC_ROLE_CATALOG[effectiveRole].title,
          isFallback: true,
          isIneligible: false,
        };
      }
      const fallbackRole = requestedRole as SemanticAssetRoleId;
      return {
        id: item.id,
        roleId: fallbackRole,
        title: SEMANTIC_ROLE_CATALOG[fallbackRole].title,
        isFallback: false,
        isIneligible: true,
      };
    });
  }, [backendAssignments, plan.plannedAssets]);

  const showPackagingFallbackWarning = backendAssignments
    ? backendAssignments.some(
      (item) => item.requestedRole === 'packaging' && item.status === 'FALLBACK',
    )
    : plan.packagingFallbackApplied;

  const activeRoleIds = useMemo(
    () => new Set(displayPlannedAssets.map((item) => item.roleId)),
    [displayPlannedAssets],
  );

  const handleThemeKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp' &&
      event.key !== 'ArrowRight' &&
      event.key !== 'ArrowLeft'
    ) {
      return;
    }
    event.preventDefault();
    const delta = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
    const nextIndex =
      (index + delta + CREATIVE_THEME_REGISTRY.length) %
      CREATIVE_THEME_REGISTRY.length;
    const nextTheme = CREATIVE_THEME_REGISTRY[nextIndex];
    selectTheme(nextTheme.id);
    const nextButton = document.querySelector<HTMLButtonElement>(
      `[data-testid="theme-option-${nextTheme.id}"]`,
    );
    nextButton?.focus();
  };

  return (
    <div
      data-testid="step-direction-studio"
      className="flex min-h-0 flex-1 flex-col lg:flex-row"
    >
      {/* LEFT REGION: Static Theme Library */}
      <aside
        aria-label="Phong cách thiết kế"
        className="w-full shrink-0 border-b border-border/80 bg-card lg:w-[224px] lg:border-b-0 lg:border-r xl:w-[248px]"
      >
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="whitespace-nowrap font-heading text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
              Phong cách thiết kế
            </h2>
            <span className="shrink-0 whitespace-nowrap text-[11px] font-medium tabular-nums text-muted-foreground">
              {CREATIVE_THEME_REGISTRY.length} mẫu
            </span>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Chọn một phong cách thống nhất cho toàn bộ chiến dịch.
          </p>

          <div
            role="radiogroup"
            aria-label="Chọn phong cách sáng tạo"
            data-testid="theme-library-list"
            className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-1"
          >
            {CREATIVE_THEME_REGISTRY.map((theme, index) => {
              const isSelected = theme.id === selectedThemeId;
              return (
                <button
                  key={theme.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  data-testid={`theme-option-${theme.id}`}
                  onClick={() => selectTheme(theme.id as CreativeThemeId)}
                  onKeyDown={(event) => handleThemeKeyDown(event, index)}
                  className={cn(
                    'group relative flex items-center gap-2.5 rounded-xl border p-2 text-left transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer',
                    isSelected
                      ? 'border-border-selected bg-surface-selected text-foreground shadow-2xs'
                      : 'border-border/70 bg-surface-raised/60 text-foreground-secondary hover:border-border-strong hover:bg-surface-hover hover:text-foreground',
                  )}
                >
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-background">
                    <img
                      src={theme.thumbnailUrl}
                      alt={`Ảnh mẫu phong cách ${theme.displayName}`}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>
                  <div className="min-w-0 flex-1 pr-3">
                    <p
                      className={cn(
                        'truncate text-[11.5px] leading-tight xl:text-xs',
                        isSelected
                          ? 'font-bold text-foreground'
                          : 'font-semibold text-foreground/90',
                      )}
                      title={`${theme.displayName} (${theme.englishName})`}
                    >
                      {theme.displayName}
                    </p>
                    <p className="mt-0.5 truncate text-[10px] font-medium text-muted-foreground/85">
                      {theme.englishName}
                    </p>
                    <p className="mt-0.5 line-clamp-1 text-[10px] leading-snug text-muted-foreground">
                      {theme.shortTagline}
                    </p>
                  </div>
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-2xs"
                    >
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* CENTER REGION: Creative Moodboard */}
      <section
        aria-label="Cảm hứng thiết kế"
        data-testid="creative-moodboard"
        className="flex min-w-0 flex-1 flex-col p-4 sm:p-6"
      >
        {liveMode?.eligibilityPanel}
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              Phong cách sáng tạo · Cảm hứng thiết kế
            </p>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h1
                data-testid="moodboard-theme-title"
                className="font-heading text-xl font-bold tracking-tight text-foreground sm:text-2xl"
              >
                {activeTheme.displayName}
              </h1>
              <span className="text-xs font-medium text-muted-foreground">
                {activeTheme.englishName}
              </span>
            </div>
          </div>
          <span className="rounded-lg border border-border bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-foreground-secondary">
            {activeTheme.mood}
          </span>
        </div>

        {/* Main Static Visual Reference Frame */}
        <div className="relative overflow-hidden rounded-2xl border border-border bg-card">
          <div className="relative flex h-[320px] w-full items-center justify-center bg-surface-raised p-4 sm:h-[390px] xl:h-[430px]">
            <img
              data-testid="moodboard-hero-image"
              src={activeTheme.thumbnailUrl}
              alt={`Ảnh tham khảo phong cách ${activeTheme.displayName}`}
              className="max-h-full max-w-full rounded-xl object-contain shadow-theme-soft"
            />
            <button
              type="button"
              onClick={() => setMoodboardLightboxOpen(true)}
              aria-label={`Xem toàn màn hình ảnh tham khảo ${activeTheme.displayName}`}
              className="absolute bottom-3 right-3 inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-black/65 px-2.5 text-[11px] font-medium text-white backdrop-blur-xs transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Xem ảnh tham khảo
            </button>
          </div>

          {/* Style-Reference Honesty Strip */}
          <div
            data-testid="style-reference-disclaimer"
            className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-card px-4 py-2.5"
          >
            <p className="flex items-center gap-2 text-xs font-medium text-foreground-secondary">
              <Info className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>
                Hình ảnh chỉ mang tính tham khảo phong cách. AI sẽ điều chỉnh thiết kế để phù hợp với sản phẩm của bạn.
              </span>
            </p>
            <span className="shrink-0 text-[11px] text-muted-foreground">
              {activeTheme.id === 'botanical-editorial'
                ? 'Có sẵn bộ ảnh Demo'
                : 'Phong cách minh họa Demo'}
            </span>
          </div>
        </div>

        {/* Editorial Direction + Palette */}
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-card p-4 sm:grid-cols-12">
            <div className="sm:col-span-7">
              <h2 className="font-heading text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                Định hướng thẩm mỹ
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-foreground-secondary sm:text-[13px]">
                {activeTheme.description}
              </p>
            </div>

            <div className="border-t border-border/70 pt-3 sm:col-span-5 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
              <span className="block font-heading text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                Bảng màu tham khảo
              </span>
              <div className="mt-2 grid grid-cols-5 gap-1.5">
                {activeTheme.illustrativePalette.map((swatch) => (
                  <div key={swatch.name} className="min-w-0">
                    <div
                      className="h-7 w-full rounded-md border border-border-strong/60"
                      style={{ backgroundColor: swatch.hex }}
                      title={`${swatch.name} (${swatch.hex})`}
                    />
                    <p
                      className="mt-1 truncate text-[10px] font-medium text-foreground"
                      title={swatch.name}
                    >
                      {swatch.name}
                    </p>
                    <p className="truncate font-mono text-[9px] text-muted-foreground">
                      {swatch.hex}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Temporarily hidden: Materials / Lighting / Composition
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-3.5">
              <h3 className="font-heading text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                Chất liệu
              </h3>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {activeTheme.materialKeywords.map((keyword) => (
                  <li
                    key={keyword}
                    className="rounded-md border border-border/60 bg-surface-raised px-2 py-1 text-[11px] text-foreground"
                  >
                    {keyword}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-border bg-card p-3.5">
              <h3 className="font-heading text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                Ánh sáng
              </h3>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {activeTheme.lightingKeywords.map((keyword) => (
                  <li
                    key={keyword}
                    className="rounded-md border border-border/60 bg-surface-raised px-2 py-1 text-[11px] text-foreground"
                  >
                    {keyword}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-border bg-card p-3.5">
              <h3 className="font-heading text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                Bố cục
              </h3>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {activeTheme.compositionKeywords.map((keyword) => (
                  <li
                    key={keyword}
                    className="rounded-md border border-border/60 bg-surface-raised px-2 py-1 text-[11px] text-foreground"
                  >
                    {keyword}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          */}
        </div>
      </section>

      {/* RIGHT REGION: Simplified Campaign Inspector */}
      <aside
        aria-label="Thiết lập chiến dịch"
        className="w-full shrink-0 border-t border-border/80 bg-card lg:w-[288px] lg:border-l lg:border-t-0 xl:w-[324px]"
      >
        <div className="flex flex-col divide-y divide-border/70">
          {/* Selected Product */}
          <div className="p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground">
                Sản phẩm đã chọn
              </h2>
              <button
                type="button"
                onClick={onBackToProduct}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
                Chỉnh sửa
              </button>
            </div>
            <div className="mt-2.5 flex items-center gap-3 rounded-xl border border-border bg-surface-raised p-2.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/70 bg-white p-1 dark:bg-[#171717]">
                {primaryRef?.imageUrl ? (
                  <img
                    src={primaryRef.imageUrl}
                    alt={product.name}
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[10px] text-muted-foreground">Chưa có ảnh</span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {product.brand}
                </p>
                <p className="truncate text-xs font-bold text-foreground">
                  {product.name}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {product.category} · {references.length} ảnh
                </p>
              </div>
            </div>
          </div>

          {/* Campaign Collection Size */}
          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">
                Bộ ảnh quảng cáo
              </span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                1:1 · 1024 × 1024 px
              </span>
            </div>
            <div
              role="group"
              aria-label="Chọn số lượng ảnh quảng cáo"
              className="grid grid-cols-3 gap-1.5"
            >
              {COLLECTION_PRESETS.map((preset) => {
                const isActive =
                  spec.customRoleIds === null && spec.collectionSize === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    data-testid={`collection-size-${preset.value}`}
                    aria-pressed={isActive}
                    onClick={() => setCollectionSize(preset.value)}
                    className={cn(
                      'flex flex-col items-center rounded-lg border px-2 py-2 text-center transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer',
                      isActive
                        ? 'border-border-selected bg-surface-selected text-foreground font-semibold'
                        : 'border-border bg-surface-raised text-muted-foreground hover:border-border-strong hover:bg-surface-hover hover:text-foreground',
                    )}
                  >
                    <span className="text-xs font-bold tabular-nums">
                      {preset.label}
                    </span>
                    <span className="mt-0.5 text-[10px] text-muted-foreground">
                      {preset.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Compact Visual Planned Photo Types */}
          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground">
                Các loại ảnh dự kiến
              </h2>
              <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                {displayPlannedAssets.length} ảnh
              </span>
            </div>

            <ol data-testid="planned-assets-list" className="space-y-1.5">
              {displayPlannedAssets.map((assetSpec, index) => {
                const Icon = ROLE_ICONS[assetSpec.roleId];
                return (
                  <li
                    key={assetSpec.id}
                    data-testid={`planned-asset-${assetSpec.roleId}`}
                    className="flex items-center gap-2.5 rounded-lg border border-border/70 bg-surface-raised px-2.5 py-2"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-card text-foreground-secondary">
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-muted-foreground">
                          0{index + 1}
                        </span>
                        <p className="truncate text-xs font-semibold text-foreground">
                          {assetSpec.title}
                        </p>
                      </div>
                      {assetSpec.roleId === 'lifestyle' && !assetSpec.isIneligible && (
                        <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                          Ảnh sản phẩm trong bối cảnh đời sống.
                        </p>
                      )}
                      {assetSpec.isFallback && (
                        <p className="mt-0.5 text-[10px] text-warning">
                          Thay thế · Chưa có ảnh bao bì
                        </p>
                      )}
                      {assetSpec.isIneligible && (
                        <p className="mt-0.5 text-[10px] text-destructive">
                          Chưa đủ ảnh tham chiếu
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>

            {/* Reference-Aware Packaging Warning */}
            {showPackagingFallbackWarning && (
              <div
                role="status"
                data-testid="packaging-fallback-warning"
                className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 p-2.5 text-[11px] leading-relaxed text-foreground"
              >
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-warning">Chưa có ảnh bao bì</p>
                  <p className="mt-0.5 text-foreground-secondary">
                    Đã chuyển sang Góc nhìn khác để không suy đoán thiết kế hộp sản phẩm.{' '}
                    <button
                      type="button"
                      onClick={onBackToProduct}
                      className="font-semibold text-foreground underline underline-offset-2 cursor-pointer"
                    >
                      Thêm ảnh bao bì
                    </button>
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Marketing Copy Switch + Collapsible Customize Campaign */}
          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <label
                  htmlFor="include-marketing-switch"
                  className="block text-xs font-semibold text-foreground"
                >
                  Tạo kèm nội dung quảng cáo
                </label>
                <p className="text-[11px] text-muted-foreground">
                  Gồm tiêu đề, nội dung bài viết, CTA & Hashtag
                </p>
              </div>
              <Switch
                id="include-marketing-switch"
                data-testid="include-marketing-switch"
                checked={spec.includeMarketingContent}
                onCheckedChange={setIncludeMarketingContent}
                className="data-[state=checked]:bg-foreground data-[state=unchecked]:bg-surface-interactive"
              />
            </div>

            {/* Progressive Disclosure: Customize Campaign */}
            <Collapsible open={customizeOpen} onOpenChange={setCustomizeOpen}>
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  data-testid="toggle-customize-campaign"
                  className="flex w-full items-center justify-between rounded-lg border border-border/70 bg-surface-interactive/60 px-2.5 py-2 text-xs font-medium text-foreground-secondary transition-colors hover:bg-surface-hover hover:text-foreground cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    Tùy chỉnh chiến dịch
                  </span>
                  {customizeOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </CollapsibleTrigger>

              <CollapsibleContent className="mt-2.5 space-y-3.5 rounded-lg border border-border/70 bg-surface-raised p-3">
                {/* Individual Photo Type Selection */}
                <div className="space-y-2">
                  <span className="block text-[11px] font-semibold text-foreground-secondary">
                    Loại ảnh trong chiến dịch
                  </span>
                  {CUSTOMIZABLE_ROLES.map((roleId) => {
                    const def = SEMANTIC_ROLE_CATALOG[roleId];
                    const isChecked =
                      roleId === 'packaging'
                        ? activeRoleIds.has('packaging') ||
                        activeRoleIds.has('alternate-hero')
                        : activeRoleIds.has(roleId);
                    return (
                      <label
                        key={roleId}
                        className="flex cursor-pointer items-center justify-between gap-2 text-xs"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Checkbox
                            checked={isChecked}
                            onCheckedChange={() => toggleCustomAssetRole(roleId)}
                            aria-label={`Chọn loại ảnh ${def.title}`}
                          />
                          <span className="truncate text-foreground">{def.title}</span>
                        </span>
                        {roleId === 'packaging' && !hasPackagingRef && (
                          <span className="text-[10px] text-warning">Dự phòng</span>
                        )}
                      </label>
                    );
                  })}
                  {spec.customRoleIds !== null && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={resetCustomAssetRoles}
                      className="h-7 w-full text-[11px]"
                    >
                      Đặt lại theo gói mặc định
                    </Button>
                  )}
                </div>

                {/* Output Format (Verified 1:1 Baseline + Future Options) */}
                <div className="border-t border-border/60 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-foreground-secondary">
                      Định dạng đầu ra
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      1024 × 1024 px
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    <div
                      data-testid="output-format-1-1"
                      className="flex flex-col items-center rounded-lg border border-border-selected bg-surface-selected px-2 py-1.5 text-center"
                    >
                      <span className="text-xs font-bold text-foreground">1:1</span>
                      <span className="text-[10px] text-foreground-secondary">Vuông</span>
                    </div>
                    <div
                      aria-disabled="true"
                      title="Tỷ lệ dọc 4:5 sẽ hỗ trợ trong phiên bản tiếp theo"
                      className="flex flex-col items-center rounded-lg border border-border/60 bg-card px-2 py-1.5 text-center opacity-50"
                    >
                      <span className="text-xs font-medium text-muted-foreground">4:5</span>
                      <span className="text-[9px] uppercase tracking-wide text-muted-foreground">
                        Sắp ra mắt
                      </span>
                    </div>
                    <div
                      aria-disabled="true"
                      title="Tỷ lệ dọc 9:16 sẽ hỗ trợ trong phiên bản tiếp theo"
                      className="flex flex-col items-center rounded-lg border border-border/60 bg-card px-2 py-1.5 text-center opacity-50"
                    >
                      <span className="text-xs font-medium text-muted-foreground">9:16</span>
                      <span className="text-[9px] uppercase tracking-wide text-muted-foreground">
                        Sắp ra mắt
                      </span>
                    </div>
                  </div>
                </div>
              </CollapsibleContent>
            </Collapsible>

            {/* Dev/QA-only failure trigger — hidden from normal marketer workflow unless ?simDebug=1 */}
            {!liveMode && showDevSimControls && (
              <div
                data-testid="dev-simulation-controls"
                className="space-y-2 rounded-lg border border-dashed border-border-strong bg-surface-raised p-2.5"
              >
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Developer Simulation Hook (?simDebug=1)
                </p>
                <Select
                  value={simulatedFailureRole ?? 'none'}
                  onValueChange={(value) =>
                    setSimulatedFailureRole(
                      value === 'none' ? null : (value as SemanticAssetRoleId),
                    )
                  }
                >
                  <SelectTrigger
                    data-testid="simulate-failure-select"
                    aria-label="Simulate single asset failure"
                    className="h-8 text-xs"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none" className="text-xs">
                      Happy path (no failure)
                    </SelectItem>
                    {plan.plannedAssets.map((item) => (
                      <SelectItem
                        key={item.roleId}
                        value={item.roleId}
                        className="text-xs"
                      >
                        Fail: {item.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Full-Screen Moodboard Reference Modal */}
      <Dialog open={moodboardLightboxOpen} onOpenChange={setMoodboardLightboxOpen}>
        <DialogContent className="max-w-3xl border-border bg-card p-4 sm:p-5">
          <DialogHeader className="text-left">
            <DialogTitle className="text-base font-bold text-foreground">
              {activeTheme.displayName} — Ảnh tham khảo phong cách
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Hình ảnh chỉ mang tính tham khảo phong cách. AI sẽ điều chỉnh thiết kế để phù hợp với sản phẩm của bạn.
            </DialogDescription>
          </DialogHeader>
          <div className="flex max-h-[72vh] items-center justify-center overflow-hidden rounded-xl border border-border bg-surface-raised p-3">
            <img
              src={activeTheme.thumbnailUrl}
              alt={`Ảnh tham khảo đầy đủ của phong cách ${activeTheme.displayName}`}
              className="max-h-[68vh] w-auto max-w-full rounded-lg object-contain"
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
