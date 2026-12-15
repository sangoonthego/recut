import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  Info,
  Layers,
  Pencil,
  SlidersHorizontal,
  Sparkles,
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
import { useDesignGenerationStore } from '../store/useDesignGenerationStore';

const COLLECTION_PRESETS: Array<{ value: CollectionSizePreset; label: string; hint: string }> = [
  { value: 1, label: '1 image', hint: 'Hero only' },
  { value: 3, label: '3 images', hint: 'Core set' },
  { value: 5, label: '5 images', hint: 'Full campaign' },
];

export interface ArtDirectionStepProps {
  onBackToProduct: () => void;
}

export function ArtDirectionStep({ onBackToProduct }: ArtDirectionStepProps) {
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

  const [customizeRolesOpen, setCustomizeRolesOpen] = useState(false);
  const [simulationOpen, setSimulationOpen] = useState(false);
  const [moodboardLightboxOpen, setMoodboardLightboxOpen] = useState(false);

  const activeTheme = useMemo(
    () => getCreativeThemeById(selectedThemeId),
    [selectedThemeId],
  );

  const primaryRef = useMemo(
    () => references.find((ref) => ref.isPrimary) ?? references[0] ?? null,
    [references],
  );

  const hasPackagingRef = useMemo(
    () => references.some((ref) => ref.role === 'packaging'),
    [references],
  );

  const plan = useMemo(
    () => planSemanticAssets(spec, references),
    [spec, references],
  );

  const activeRoleIds = useMemo(
    () => new Set(plan.plannedAssets.map((item) => item.roleId)),
    [plan.plannedAssets],
  );

  const handleThemeKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') {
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
        aria-label="Theme Library"
        className="w-full shrink-0 border-b border-border/80 bg-card lg:w-[236px] lg:border-b-0 lg:border-r xl:w-[248px]"
      >
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
              Theme Library
            </h2>
            <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
              {CREATIVE_THEME_REGISTRY.length} styles
            </span>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Choose one visual theme for the entire campaign.
          </p>

          <div
            role="radiogroup"
            aria-label="Creative theme selection"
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
                      alt={`${theme.displayName} style thumbnail`}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>
                  <div className="min-w-0 flex-1 pr-3">
                    <p
                      className={cn(
                        'truncate text-xs leading-tight',
                        isSelected ? 'font-bold text-foreground' : 'font-semibold text-foreground/90',
                      )}
                    >
                      {theme.displayName}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-muted-foreground">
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
        aria-label="Creative Moodboard"
        data-testid="creative-moodboard"
        className="flex min-w-0 flex-1 flex-col p-4 sm:p-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Art Direction Studio · Creative Moodboard
            </p>
            <h1
              data-testid="moodboard-theme-title"
              className="mt-0.5 font-heading text-xl font-bold tracking-tight text-foreground sm:text-2xl"
            >
              {activeTheme.displayName}
            </h1>
          </div>
          <span className="rounded-lg border border-border bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-foreground-secondary">
            {activeTheme.mood}
          </span>
        </div>

        {/* Single Large Authoritative Reference Image Frame */}
        <div className="relative overflow-hidden rounded-2xl border border-border bg-card">
          <div className="relative flex h-[320px] w-full items-center justify-center bg-surface-raised p-4 sm:h-[400px] xl:h-[440px]">
            <img
              data-testid="moodboard-hero-image"
              src={activeTheme.thumbnailUrl}
              alt={`${activeTheme.displayName} static visual direction reference`}
              className="max-h-full max-w-full rounded-xl object-contain shadow-theme-soft"
            />
            <button
              type="button"
              onClick={() => setMoodboardLightboxOpen(true)}
              aria-label={`View ${activeTheme.displayName} reference full screen`}
              className="absolute bottom-3 right-3 inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-black/65 px-2.5 text-[11px] font-medium text-white backdrop-blur-xs transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Inspect reference
            </button>
          </div>

          {/* Mandatory Style-Reference Honesty Strip */}
          <div
            data-testid="style-reference-disclaimer"
            className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-card px-4 py-2.5"
          >
            <p className="flex items-center gap-2 text-xs font-medium text-foreground-secondary">
              <Info className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>Style reference only. Final visuals will adapt to your product.</span>
            </p>
            <span className="text-[11px] text-muted-foreground">
              Static moodboard preview · No inference run
            </span>
          </div>
        </div>

        {/* Editorial Brief, Palette Swatches & Visual Grammar */}
        <div className="mt-4 space-y-4">
          {/* Editorial Description + Palette */}
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-card p-4 sm:grid-cols-12">
            <div className="sm:col-span-7">
              <h2 className="font-heading text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                Editorial Direction
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-foreground-secondary sm:text-[13px]">
                {activeTheme.description}
              </p>
            </div>

            <div className="border-t border-border/70 pt-3 sm:col-span-5 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
              <span className="block font-heading text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                Illustrative Palette
              </span>
              <div className="mt-2 grid grid-cols-5 gap-1.5">
                {activeTheme.illustrativePalette.map((swatch) => (
                  <div key={swatch.name} className="min-w-0">
                    <div
                      className="h-7 w-full rounded-md border border-border-strong/60"
                      style={{ backgroundColor: swatch.hex }}
                      title={`${swatch.name} (${swatch.hex})`}
                    />
                    <p className="mt-1 truncate text-[10px] font-medium text-foreground">
                      {swatch.name.split(' ')[0]}
                    </p>
                    <p className="truncate font-mono text-[9px] text-muted-foreground">
                      {swatch.hex}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Material / Lighting / Composition Attributes */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-3.5">
              <h3 className="font-heading text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                Materials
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
              <h3 className="font-heading text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                Lighting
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
              <h3 className="font-heading text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                Composition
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
        </div>
      </section>

      {/* RIGHT REGION: Campaign Inspector */}
      <aside
        aria-label="Campaign Inspector"
        className="w-full shrink-0 border-t border-border/80 bg-card lg:w-[320px] lg:border-l lg:border-t-0 xl:w-[336px]"
      >
        <div className="flex flex-col divide-y divide-border/70">
          {/* Selected Product Summary */}
          <div className="p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
                Selected Product
              </h2>
              <button
                type="button"
                onClick={onBackToProduct}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
                Edit
              </button>
            </div>
            <div className="mt-2.5 flex items-center gap-3 rounded-xl border border-border bg-surface-raised p-2.5">
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-border/70 bg-background">
                {primaryRef ? (
                  <img
                    src={primaryRef.imageUrl}
                    alt={product.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[10px] text-muted-foreground">
                    No ref
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {product.brand}
                </p>
                <p className="truncate text-xs font-bold text-foreground">
                  {product.name}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {product.category} · {references.length}{' '}
                  {references.length === 1 ? 'ref' : 'refs'}
                </p>
              </div>
            </div>
          </div>

          {/* Collection Size & Output Format */}
          <div className="space-y-4 p-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">
                  Collection Size
                </span>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {plan.plannedAssets.length}{' '}
                  {plan.plannedAssets.length === 1 ? 'shot' : 'shots'}
                </span>
              </div>
              <div
                role="group"
                aria-label="Campaign collection size presets"
                className="mt-2 grid grid-cols-3 gap-1.5"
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

            {/* Output Format — Verified 1024x1024 Square Baseline */}
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">
                  Output Format
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  1024 × 1024
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                <div
                  data-testid="output-format-1-1"
                  className="flex flex-col items-center rounded-lg border border-border-selected bg-surface-selected px-2 py-1.5 text-center"
                >
                  <span className="text-xs font-bold text-foreground">1:1</span>
                  <span className="text-[10px] text-foreground-secondary">Square</span>
                </div>
                <div
                  aria-disabled="true"
                  title="4:5 vertical format is planned for a future release"
                  className="flex flex-col items-center rounded-lg border border-border/60 bg-surface-raised px-2 py-1.5 text-center opacity-50"
                >
                  <span className="text-xs font-medium text-muted-foreground">4:5</span>
                  <span className="text-[9px] uppercase tracking-wide text-muted-foreground">
                    Future
                  </span>
                </div>
                <div
                  aria-disabled="true"
                  title="9:16 stories format is planned for a future release"
                  className="flex flex-col items-center rounded-lg border border-border/60 bg-surface-raised px-2 py-1.5 text-center opacity-50"
                >
                  <span className="text-xs font-medium text-muted-foreground">9:16</span>
                  <span className="text-[9px] uppercase tracking-wide text-muted-foreground">
                    Future
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Planned Semantic Asset Roles */}
          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 font-heading text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                Planned Assets
              </h2>
              <span className="text-[11px] font-medium text-muted-foreground">
                1 Theme · {plan.plannedAssets.length} Roles
              </span>
            </div>

            <ol
              data-testid="planned-assets-list"
              className="space-y-1.5"
            >
              {plan.plannedAssets.map((assetSpec, index) => (
                <li
                  key={assetSpec.id}
                  data-testid={`planned-asset-${assetSpec.roleId}`}
                  className="flex items-start gap-2.5 rounded-lg border border-border/70 bg-surface-raised px-2.5 py-2"
                >
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-border bg-card font-mono text-[10px] font-bold text-foreground-secondary">
                    0{index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-xs font-semibold text-foreground">
                        {assetSpec.title}
                      </p>
                      {assetSpec.isFallback && (
                        <span className="shrink-0 rounded bg-warning/15 px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wide text-warning">
                          Fallback
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                      {assetSpec.isFallback
                        ? assetSpec.fallbackReason
                        : assetSpec.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>

            {/* Honest Coverage Warning */}
            {plan.packagingFallbackApplied && (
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
                  <p className="font-semibold text-warning">
                    Packaging reference missing
                  </p>
                  <p className="mt-0.5 text-foreground-secondary">
                    Switched to Alternate Product View instead of fabricating unseen carton design.{' '}
                    <button
                      type="button"
                      onClick={onBackToProduct}
                      className="font-semibold text-foreground underline underline-offset-2 cursor-pointer"
                    >
                      Add packaging reference
                    </button>
                  </p>
                </div>
              </div>
            )}

            {/* Collapsible Role Customization (Progressive Disclosure) */}
            <Collapsible
              open={customizeRolesOpen}
              onOpenChange={setCustomizeRolesOpen}
            >
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  data-testid="toggle-customize-roles"
                  className="flex w-full items-center justify-between rounded-lg border border-border/70 bg-surface-interactive/60 px-2.5 py-2 text-xs font-medium text-foreground-secondary transition-colors hover:bg-surface-hover hover:text-foreground cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    Customize semantic roles
                  </span>
                  {customizeRolesOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-2 space-y-2 rounded-lg border border-border/70 bg-surface-raised p-2.5">
                {CUSTOMIZABLE_ROLES.map((roleId) => {
                  const def = SEMANTIC_ROLE_CATALOG[roleId];
                  const isChecked =
                    roleId === 'packaging'
                      ? activeRoleIds.has('packaging') || activeRoleIds.has('alternate-hero')
                      : activeRoleIds.has(roleId);
                  return (
                    <label
                      key={roleId}
                      className="flex cursor-pointer items-center justify-between gap-2 text-xs"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={() => toggleCustomAssetRole(roleId)}
                          aria-label={`Include ${def.title}`}
                        />
                        <span className="truncate text-foreground">{def.title}</span>
                      </span>
                      {roleId === 'packaging' && !hasPackagingRef && (
                        <span className="text-[10px] text-warning">Fallback</span>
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
                    Reset to preset roles
                  </Button>
                )}
              </CollapsibleContent>
            </Collapsible>
          </div>

          {/* Marketing Content Inclusion & Discreet Mock Simulation Drawer */}
          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <label
                  htmlFor="include-marketing-switch"
                  className="block text-xs font-semibold text-foreground"
                >
                  Marketing Content
                </label>
                <p className="text-[11px] text-muted-foreground">
                  Generate separate headline, caption, CTA & hashtags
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

            <Collapsible open={simulationOpen} onOpenChange={setSimulationOpen}>
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  data-testid="toggle-simulation-options"
                  className="flex w-full items-center justify-between rounded-lg border border-dashed border-border px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    Demo Simulation Controls
                  </span>
                  {simulationOpen ? (
                    <ChevronUp className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3 w-3" aria-hidden="true" />
                  )}
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-2 space-y-2 rounded-lg border border-border/70 bg-surface-raised p-2.5">
                <p className="text-[11px] leading-snug text-muted-foreground">
                  Optional deterministic failure hook to verify partial completion and selective retry in Step 03.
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
              </CollapsibleContent>
            </Collapsible>
          </div>
        </div>
      </aside>

      {/* Full-Screen Moodboard Reference Modal */}
      <Dialog open={moodboardLightboxOpen} onOpenChange={setMoodboardLightboxOpen}>
        <DialogContent className="max-w-3xl border-border bg-card p-4 sm:p-5">
          <DialogHeader className="text-left">
            <DialogTitle className="text-base font-bold text-foreground">
              {activeTheme.displayName} — Style Reference
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Style reference only. Final visuals will adapt to your product.
            </DialogDescription>
          </DialogHeader>
          <div className="flex max-h-[72vh] items-center justify-center overflow-hidden rounded-xl border border-border bg-surface-raised p-3">
            <img
              src={activeTheme.thumbnailUrl}
              alt={`${activeTheme.displayName} full style reference`}
              className="max-h-[68vh] w-auto max-w-full rounded-lg object-contain"
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
