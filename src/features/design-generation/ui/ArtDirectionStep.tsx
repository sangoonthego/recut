import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Eye,
  Info,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Save,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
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
import type {
  DesignAdaptiveCampaignPlanDto,
  DesignAdaptiveConfigurationDto,
} from '@/api/design-generation';
import { AdaptivePlanReviewPanel } from './AdaptivePlanReviewPanel';
import { cn } from '@/lib/utils';
import { planSemanticAssets } from '../model/planner';
import {
  CREATIVE_THEME_REGISTRY,
  getCreativeThemeById,
} from '../model/theme-registry';
import type {
  CreativeThemeId,
  HumanPresencePreference,
  SemanticAssetRoleId,
} from '../model/types';
import { useStudio as useDesignGenerationStore } from '../store/studio-context';

const MIN_IMAGE_COUNT = 1;
const MAX_IMAGE_COUNT = 5;
const MAX_CREATIVE_BRIEF_LENGTH = 500;

const HUMAN_PRESENCE_OPTIONS: ReadonlyArray<{
  readonly value: HumanPresencePreference;
  readonly label: string;
  readonly collapsedSummary: string;
  readonly hint: string;
}> = [
    {
      value: 'AUTO',
      label: 'AI tự đề xuất',
      collapsedSummary: 'AI tự đề xuất concept',
      hint: 'AI sẽ tự cân bằng bố cục chỉ sản phẩm hoặc có yếu tố con người phù hợp với phong cách đã chọn.',
    },
    {
      value: 'PRODUCT_ONLY',
      label: 'Chỉ sản phẩm',
      collapsedSummary: 'Chỉ sản phẩm',
      hint: 'Tập trung hoàn toàn vào sản phẩm và bối cảnh nghệ thuật, không có người mẫu hay bàn tay.',
    },
    {
      value: 'INCLUDE_HANDS',
      label: 'Có tương tác bàn tay',
      collapsedSummary: 'Có tương tác bàn tay',
      hint: 'Ưu tiên thêm concept cầm nắm, nhỏ giọt hoặc thoa sản phẩm tự nhiên bằng bàn tay.',
    },
    {
      value: 'INCLUDE_MODEL',
      label: 'Có người mẫu AI',
      collapsedSummary: 'Có người mẫu AI',
      hint: 'Ưu tiên concept có người mẫu AI phù hợp phong cách — không cần tải ảnh người mẫu riêng.',
    },
  ];

function getHumanPresenceOption(value: HumanPresencePreference) {
  return (
    HUMAN_PRESENCE_OPTIONS.find((item) => item.value === value)
    ?? HUMAN_PRESENCE_OPTIONS[0]
  );
}

export interface ArtDirectionStepLiveMode {
  readonly isBackendMode: boolean;
  readonly adaptiveConfig: DesignAdaptiveConfigurationDto | null;
  readonly adaptiveLoading: boolean;
  readonly adaptiveSaving: boolean;
  readonly adaptiveDirty: boolean;
  readonly canSaveAdaptiveConfiguration: boolean;
  readonly approvedProfileVersion: number | null;
  readonly hasApprovedProfile: boolean;
  readonly activeJobRunning: boolean;
  readonly onSaveConfiguration: () => void;
  readonly onCreateCampaignPlan: () => void;
  readonly onApproveAndGenerate?: () => void;
  readonly adaptivePlan?: DesignAdaptiveCampaignPlanDto | null;
  readonly adaptivePlanning?: boolean;
  readonly adaptivePlanConfirming?: boolean;
  readonly adaptiveGenerating?: boolean;
  readonly planReadyForApproval?: boolean;
  readonly planIsStale?: boolean;
  readonly step2Error?: string | null;
  readonly planDialogOpen?: boolean;
  readonly onPlanDialogOpenChange?: (open: boolean) => void;
  readonly onRunAdaptivePlanner?: () => void;
  readonly onConfirmAdaptivePlan?: () => void;
}

export interface ArtDirectionPrimaryAction {
  readonly label: string;
  readonly disabled: boolean;
  readonly loading: boolean;
  readonly onAction: () => void;
}

export interface ArtDirectionStepProps {
  onBackToProduct: () => void;
  onViewProductProfile?: () => void;
  primaryAction?: ArtDirectionPrimaryAction;
  liveMode?: ArtDirectionStepLiveMode;
}

export function ArtDirectionStep({
  onBackToProduct,
  onViewProductProfile,
  primaryAction,
  liveMode,
}: ArtDirectionStepProps) {
  const [searchParams] = useSearchParams();
  const showDevSimControls = searchParams.get('simDebug') === '1';

  const product = useDesignGenerationStore((s) => s.product);
  const references = useDesignGenerationStore((s) => s.references);
  const selectedThemeId = useDesignGenerationStore((s) => s.selectedThemeId);
  const spec = useDesignGenerationStore((s) => s.spec);
  const simulatedFailureRole = useDesignGenerationStore((s) => s.simulatedFailureRole);

  const selectTheme = useDesignGenerationStore((s) => s.selectTheme);
  const setImageCount = useDesignGenerationStore((s) => s.setImageCount);
  const setHumanPresence = useDesignGenerationStore((s) => s.setHumanPresence);
  const setCreativeBrief = useDesignGenerationStore((s) => s.setCreativeBrief);
  const setIncludeMarketingContent = useDesignGenerationStore(
    (s) => s.setIncludeMarketingContent,
  );
  const setSimulatedFailureRole = useDesignGenerationStore(
    (s) => s.setSimulatedFailureRole,
  );

  const [moodboardLightboxOpen, setMoodboardLightboxOpen] = useState(false);
  const [customizationOpen, setCustomizationOpen] = useState(false);

  const selectedHumanPresence = getHumanPresenceOption(spec.humanPresence);

  const clampImageCount = (next: number) => {
    const bounded = Math.max(MIN_IMAGE_COUNT, Math.min(MAX_IMAGE_COUNT, next));
    setImageCount(bounded as 1 | 2 | 3 | 4 | 5);
  };

  const handleStepperKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
      event.preventDefault();
      clampImageCount(spec.imageCount + 1);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
      event.preventDefault();
      clampImageCount(spec.imageCount - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      clampImageCount(MIN_IMAGE_COUNT);
    } else if (event.key === 'End') {
      event.preventDefault();
      clampImageCount(MAX_IMAGE_COUNT);
    }
  };

  const activeTheme = useMemo(
    () => getCreativeThemeById(selectedThemeId),
    [selectedThemeId],
  );

  const primaryRef = useMemo(
    () => references.find((ref) => ref.isPrimary) ?? references[0] ?? null,
    [references],
  );

  const plan = useMemo(
    () => planSemanticAssets(spec, references),
    [spec, references],
  );

  const briefLength = spec.creativeBrief.trim().length;
  const briefTooLong = briefLength > MAX_CREATIVE_BRIEF_LENGTH;
  const isBackendMode = Boolean(liveMode?.isBackendMode);
  const adaptiveConfig = liveMode?.adaptiveConfig ?? null;
  const adaptivePlan = liveMode?.adaptivePlan ?? null;
  const hasActivePlan = Boolean(
    adaptivePlan
    && adaptivePlan.status !== 'NOT_PLANNED'
    && adaptivePlan.status !== 'PLAN_FAILED'
    && Array.isArray(adaptivePlan.imagePlans)
    && adaptivePlan.imagePlans.length > 0,
  );
  const allPromptsCompiled = Boolean(
    hasActivePlan
    && adaptivePlan!.imagePlans.every((img) => {
      const compiled = adaptivePlan!.compiledPrompts?.find((item) => item.imageId === img.id);
      return Boolean(compiled && typeof compiled.prompt === 'string' && compiled.prompt.trim().length > 0);
    }),
  );
  const isPlanStale = liveMode?.planIsStale ?? Boolean(
    hasActivePlan
    && (adaptivePlan?.compatibilityStatus === 'STALE' || liveMode?.adaptiveDirty),
  );
  const isPlanConfirmed = Boolean(
    hasActivePlan && adaptivePlan?.status === 'PLAN_CONFIRMED' && !isPlanStale,
  );
  const isPlanReview = Boolean(
    hasActivePlan && adaptivePlan?.status === 'PLAN_REVIEW' && !isPlanStale,
  );
  const isPlanReadyForApproval = liveMode?.planReadyForApproval ?? Boolean(
    hasActivePlan
    && allPromptsCompiled
    && !isPlanStale
    && (adaptivePlan?.status === 'PLAN_REVIEW' || adaptivePlan?.status === 'PLAN_CONFIRMED'),
  );

  const disabledReason = useMemo(() => {
    if (!isBackendMode || !liveMode) return null;
    if (!liveMode.hasApprovedProfile) {
      return 'Cần xác nhận hồ sơ sản phẩm ở Bước 01 trước khi lưu cấu hình.';
    }
    if (references.length < 1) {
      return 'Cần ít nhất 1 ảnh tham chiếu hợp lệ để thiết lập chiến dịch.';
    }
    if (briefTooLong) {
      return `Mô tả sáng tạo vượt quá giới hạn ${MAX_CREATIVE_BRIEF_LENGTH} ký tự.`;
    }
    if (liveMode.activeJobRunning) {
      return 'Đang có tác vụ xử lý trên máy chủ — vui lòng chờ hoàn tất.';
    }
    return null;
  }, [isBackendMode, liveMode, references.length, briefTooLong]);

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

  const resolvedPrimaryAction = useMemo<ArtDirectionPrimaryAction | null>(() => {
    if (primaryAction) return primaryAction;
    if (!isBackendMode || !liveMode) return null;
    const isBusyStep2 =
      liveMode.adaptiveSaving
      || Boolean(liveMode.adaptivePlanning)
      || Boolean(liveMode.adaptivePlanConfirming)
      || Boolean(liveMode.adaptiveGenerating);
    const readyToGenerate = isPlanReadyForApproval && Boolean(liveMode.onApproveAndGenerate);
    const countForApproval = adaptivePlan?.imagePlans.length ?? spec.imageCount;
    return {
      label: liveMode.adaptiveSaving
        ? 'Đang lưu cấu hình...'
        : liveMode.adaptivePlanning
          ? 'Đang xây dựng kế hoạch...'
          : liveMode.adaptivePlanConfirming
            ? 'Đang xác nhận kế hoạch...'
            : liveMode.adaptiveGenerating
              ? 'Đang gửi yêu cầu tạo ảnh...'
              : readyToGenerate
                ? `Xác nhận và tạo ${countForApproval} ảnh`
                : 'Xây dựng kế hoạch sáng tạo',
      disabled:
        !liveMode.canSaveAdaptiveConfiguration
        || isBusyStep2
        || Boolean(liveMode.activeJobRunning),
      loading: isBusyStep2,
      onAction: readyToGenerate
        ? liveMode.onApproveAndGenerate!
        : liveMode.onCreateCampaignPlan,
    };
  }, [primaryAction, isBackendMode, liveMode, isPlanReadyForApproval, adaptivePlan?.imagePlans.length, spec.imageCount]);

  return (
    <div
      data-testid="step-direction-studio"
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      {/* LEFT COLUMN: Six Creative Themes */}
      <aside
        aria-label="Phong cách thiết kế"
        className="w-full shrink-0 border-b border-border/80 bg-card lg:w-[256px] lg:border-b-0 lg:border-r xl:w-[280px]"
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
          <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
            Chọn một định hướng thẩm mỹ thống nhất cho toàn bộ chiến dịch.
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
                      ? 'border-primary/60 bg-surface-selected text-foreground shadow-2xs'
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
                  <div className="min-w-0 flex-1 pr-4">
                    <p
                      className={cn(
                        'truncate text-xs leading-tight',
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

      {/* RIGHT COLUMN: Theme Moodboard + Adaptive Campaign Configuration */}
      <section
        aria-label="Cảm hứng thiết kế và cấu hình chiến dịch"
        data-testid="creative-moodboard"
        className="flex min-w-0 flex-1 flex-col gap-6 p-4 sm:p-6"
      >
        {/* 1. Theme Moodboard Header + Aspect-Ratio-Aware Bento Grid */}
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3.5">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                Phong cách sáng tạo · Moodboard tham khảo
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
            <span
              data-testid="moodboard-theme-mood"
              className="rounded-lg border border-border bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-foreground-secondary"
            >
              {activeTheme.mood}
            </span>
          </div>

          {/* Aspect-Ratio-Aware Bento Grid (~55:45 Desktop Ratio, decoupled vertical alignment) */}
          <div
            data-testid="moodboard-bento-grid"
            data-orientation={activeTheme.imageDimensions?.orientation ?? 'square'}
            className="grid grid-cols-1 gap-3.5 md:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] md:items-start"
          >
            {/* Left Bento Cell (55%): Main Moodboard Image preserving natural aspect ratio */}
            <div
              data-testid="moodboard-bento-hero"
              className="group relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-border bg-surface-raised p-2.5 sm:p-3"
            >
              <img
                data-testid="moodboard-hero-image"
                src={activeTheme.thumbnailUrl}
                width={activeTheme.imageDimensions?.width}
                height={activeTheme.imageDimensions?.height}
                alt={`Ảnh tham khảo phong cách ${activeTheme.displayName}`}
                className={cn(
                  'rounded-xl object-contain shadow-theme-soft transition-transform duration-300',
                  activeTheme.imageDimensions?.orientation === 'portrait'
                    ? 'max-h-[420px] w-auto max-w-full xl:max-h-[460px]'
                    : activeTheme.imageDimensions?.orientation === 'landscape'
                      ? 'h-auto max-h-[380px] w-full'
                      : 'max-h-[410px] w-auto max-w-full xl:max-h-[440px]',
                )}
              />
              <button
                type="button"
                data-testid="moodboard-preview-button"
                onClick={() => setMoodboardLightboxOpen(true)}
                aria-label={`Xem toàn màn hình ảnh tham khảo ${activeTheme.displayName}`}
                className="absolute bottom-3.5 right-3.5 inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-black/65 px-2.5 text-[11px] font-medium text-white backdrop-blur-xs transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Xem ảnh tham khảo
              </button>
            </div>

            {/* Right Bento Column (45%): Aesthetic Direction + Color Palette */}
            <div
              data-testid="moodboard-bento-details"
              className="flex min-w-0 flex-col gap-3.5"
            >
              {/* Top Bento Card: Aesthetic Direction */}
              <div
                data-testid="moodboard-direction-card"
                className="rounded-2xl border border-border bg-card p-4"
              >
                <h2 className="font-heading text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  Định hướng thẩm mỹ
                </h2>
                <p
                  data-testid="moodboard-theme-description"
                  className="mt-2 text-xs leading-relaxed text-foreground-secondary sm:text-[13px]"
                >
                  {activeTheme.description}
                </p>
              </div>

              {/* Bottom Bento Card: Content-Driven Color Palette (decoupled from image height) */}
              <div
                data-testid="moodboard-palette-card"
                className="w-full flex-none self-start h-auto rounded-2xl border border-border bg-card p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-heading text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                    Bảng màu tham khảo
                  </h2>
                  <span className="text-[10.5px] font-medium tabular-nums text-muted-foreground">
                    {activeTheme.illustrativePalette.length} sắc độ
                  </span>
                </div>
                <ul
                  data-testid="moodboard-color-palette"
                  className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-1 xl:grid-cols-2"
                >
                  {activeTheme.illustrativePalette.map((swatch) => (
                    <li
                      key={swatch.name}
                      className="flex items-center gap-2.5 rounded-xl border border-border/60 bg-surface-raised/70 px-2.5 py-2"
                    >
                      <span
                        aria-hidden="true"
                        data-testid="palette-swatch"
                        className="h-6 w-6 shrink-0 rounded-md border border-border-strong/60 shadow-2xs"
                        style={{ backgroundColor: swatch.hex }}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-xs font-medium leading-snug text-foreground">
                          {swatch.name}
                        </p>
                        <p className="font-mono text-[10.5px] leading-tight text-muted-foreground">
                          {swatch.hex}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Compact Full-Width Style-Reference & Theme-Safety Footer */}
          <div
            data-testid="style-reference-disclaimer"
            className="mt-3 flex items-center gap-2 rounded-xl border border-border/80 bg-card/85 px-3.5 py-2"
          >
            <Info className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <p className="text-[11.5px] leading-snug text-foreground-secondary">
              Hình ảnh chỉ mang tính tham khảo phong cách. AI sẽ điều chỉnh thiết kế để phù hợp với sản phẩm của bạn. Các yếu tố bối cảnh không thay đổi nhận diện hay công dụng thực tế của sản phẩm.
            </p>
          </div>
        </div>

        {/* 2. Compact Adaptive Campaign Configuration Section */}
        <div
          data-testid="adaptive-campaign-config"
          className="rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5"
        >
          <div className="border-b border-border/70 pb-3">
            <h2 className="font-heading text-sm font-semibold text-foreground">
              Thiết lập bộ ảnh
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Chọn số lượng, định dạng và tùy chỉnh sáng tạo — AI sẽ tự xử lý chi tiết chụp ảnh.
            </p>
          </div>

          {/* Stale Profile Binding Warning (SG06) */}
          {isBackendMode && adaptiveConfig?.profileBindingStatus === 'STALE' && (
            <div
              role="status"
              data-testid="stale-profile-binding-alert"
              className="mt-3.5 flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs text-foreground"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-warning">
                  Hồ sơ sản phẩm đã được cập nhật sau lần lưu cấu hình trước
                </p>
                <p className="mt-0.5 text-foreground-secondary">
                  Hãy bấm lưu cấu hình để gắn chiến dịch với phiên bản hồ sơ sản phẩm đã xác nhận mới nhất.
                </p>
              </div>
            </div>
          )}

          {/* Compact Approved Product Summary Strip */}
          <div
            data-testid="adaptive-product-summary"
            className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-surface-raised/85 px-3 py-2.5"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/70 bg-white p-0.5 dark:bg-[#171717]">
                {primaryRef?.imageUrl ? (
                  <img
                    src={primaryRef.imageUrl}
                    alt={product.name}
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[9px] text-muted-foreground">Ảnh SP</span>
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="truncate text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {product.brand || 'Chưa có thương hiệu'}
                  </span>
                  <span className="truncate text-xs font-bold text-foreground">
                    {product.name || 'Sản phẩm chưa đặt tên'}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span>{product.category || 'Skincare'}</span>
                  <span aria-hidden="true">·</span>
                  <span data-testid="adaptive-reference-count">
                    {references.length} ảnh tham chiếu
                  </span>
                  {isBackendMode && liveMode?.approvedProfileVersion && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-emerald-700 dark:text-emerald-400">
                        Hồ sơ v{liveMode.approvedProfileVersion}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              {onViewProductProfile && (
                <button
                  type="button"
                  data-testid="step2-open-profile-viewer"
                  onClick={onViewProductProfile}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border/70 bg-card px-2.5 py-1 text-[11px] font-medium text-foreground-secondary transition-colors hover:border-border-strong hover:text-foreground cursor-pointer"
                >
                  <Eye className="h-3 w-3" aria-hidden="true" />
                  Xem hồ sơ sản phẩm
                </button>
              )}
              <button
                type="button"
                data-testid="edit-product-step-link"
                onClick={onBackToProduct}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border/70 bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground cursor-pointer"
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
                Chỉnh sửa
              </button>
            </div>
          </div>

          {/* Compact Primary Controls Row: Quantity Stepper + Image Format */}
          <div className="mt-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {/* Compact Quantity Stepper (1–5) */}
            <div className="flex flex-col justify-between rounded-xl border border-border bg-surface-raised p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  Số lượng ảnh
                </span>
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  Tối đa {MAX_IMAGE_COUNT} ảnh
                </span>
              </div>
              <div
                data-testid="image-count-stepper"
                className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-1"
              >
                <button
                  type="button"
                  data-testid="image-count-decrement"
                  aria-label="Giảm số lượng ảnh"
                  disabled={spec.imageCount <= MIN_IMAGE_COUNT}
                  onClick={() => clampImageCount(spec.imageCount - 1)}
                  className={cn(
                    'flex h-9 w-10 shrink-0 items-center justify-center rounded-lg border border-transparent text-foreground transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    spec.imageCount <= MIN_IMAGE_COUNT
                      ? 'cursor-not-allowed opacity-40'
                      : 'cursor-pointer hover:border-border hover:bg-surface-hover',
                  )}
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <div
                  role="spinbutton"
                  tabIndex={0}
                  data-testid="image-count-value"
                  aria-label="Số lượng ảnh quảng cáo"
                  aria-valuemin={MIN_IMAGE_COUNT}
                  aria-valuemax={MAX_IMAGE_COUNT}
                  aria-valuenow={spec.imageCount}
                  onKeyDown={handleStepperKeyDown}
                  className="flex flex-1 items-baseline justify-center gap-1 rounded-md py-1 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="font-heading text-lg font-bold leading-none tabular-nums text-foreground">
                    {spec.imageCount}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground">ảnh</span>
                </div>
                <button
                  type="button"
                  data-testid="image-count-increment"
                  aria-label="Tăng số lượng ảnh"
                  disabled={spec.imageCount >= MAX_IMAGE_COUNT}
                  onClick={() => clampImageCount(spec.imageCount + 1)}
                  className={cn(
                    'flex h-9 w-10 shrink-0 items-center justify-center rounded-lg border border-transparent text-foreground transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    spec.imageCount >= MAX_IMAGE_COUNT
                      ? 'cursor-not-allowed opacity-40'
                      : 'cursor-pointer hover:border-border hover:bg-surface-hover',
                  )}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
                Chọn 1–5 ảnh độc lập với số ảnh tham chiếu hiện có.
              </p>
            </div>

            {/* Supported Image Format */}
            <div className="flex flex-col justify-between rounded-xl border border-border bg-surface-raised p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  Định dạng ảnh
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  1024 × 1024 px
                </span>
              </div>
              <div
                role="group"
                aria-label="Chọn định dạng ảnh"
                data-testid="aspect-ratio-group"
                className="mt-2.5 grid grid-cols-3 gap-1.5"
              >
                <button
                  type="button"
                  data-testid="aspect-ratio-1-1"
                  aria-pressed="true"
                  className="flex h-11 flex-col items-center justify-center rounded-lg border border-primary bg-primary/10 px-2 text-center text-foreground shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <span className="text-xs font-bold leading-none">1:1</span>
                  <span className="mt-0.5 text-[9.5px] text-foreground-secondary">Vuông</span>
                </button>
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  data-testid="aspect-ratio-4-5"
                  title="Định dạng dọc 4:5 đang chờ mở rộng cấu hình Worker FLUX"
                  className="flex h-11 flex-col items-center justify-center rounded-lg border border-border/60 bg-card px-2 text-center opacity-55 cursor-not-allowed"
                >
                  <span className="text-xs font-medium leading-none text-muted-foreground">4:5</span>
                  <span className="mt-0.5 text-[9px] text-muted-foreground">Chờ Worker</span>
                </button>
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  data-testid="aspect-ratio-9-16"
                  title="Định dạng dọc 9:16 đang chờ mở rộng cấu hình Worker FLUX"
                  className="flex h-11 flex-col items-center justify-center rounded-lg border border-border/60 bg-card px-2 text-center opacity-55 cursor-not-allowed"
                >
                  <span className="text-xs font-medium leading-none text-muted-foreground">9:16</span>
                  <span className="mt-0.5 text-[9px] text-muted-foreground">Chờ Worker</span>
                </button>
              </div>
              <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
                Hỗ trợ ảnh vuông 1:1; định dạng dọc sẽ mở khi nâng cấp Worker.
              </p>
            </div>
          </div>

          {/* Progressive Disclosure: Collapsed-by-Default Creative Customization */}
          <Collapsible
            open={customizationOpen}
            onOpenChange={setCustomizationOpen}
            data-testid="creative-customization-section"
            className="mt-3.5 overflow-hidden rounded-xl border border-border bg-surface-raised"
          >
            <CollapsibleTrigger asChild>
              <button
                type="button"
                data-testid="creative-customization-toggle"
                aria-expanded={customizationOpen}
                className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-hover/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <SlidersHorizontal
                    className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold text-foreground">
                    Tùy chỉnh sáng tạo
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span
                    data-testid="creative-customization-summary"
                    className={cn(
                      'rounded-md border px-2 py-0.5 text-[11px] font-medium',
                      spec.humanPresence === 'AUTO'
                        ? 'border-border/70 bg-card text-muted-foreground'
                        : 'border-primary/40 bg-primary/10 text-foreground',
                    )}
                  >
                    {selectedHumanPresence.collapsedSummary}
                  </span>
                  <ChevronDown
                    className={cn(
                      'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150',
                      customizationOpen && 'rotate-180 text-foreground',
                    )}
                    aria-hidden="true"
                  />
                </span>
              </button>
            </CollapsibleTrigger>

            <CollapsibleContent
              data-testid="creative-customization-content"
              className="border-t border-border/70 bg-card/65 px-3.5 py-3"
            >
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_240px] sm:items-center sm:gap-4">
                <div className="min-w-0">
                  <label
                    htmlFor="human-presence-select"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Sự xuất hiện của con người
                  </label>
                  <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                    {selectedHumanPresence.hint}
                  </p>
                </div>
                <Select
                  value={spec.humanPresence}
                  onValueChange={(value) =>
                    setHumanPresence(value as HumanPresencePreference)
                  }
                >
                  <SelectTrigger
                    id="human-presence-select"
                    data-testid="human-presence-select"
                    aria-label="Sự xuất hiện của con người"
                    className="h-9 bg-surface-raised text-xs font-medium"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {HUMAN_PRESENCE_OPTIONS.map((option) => (
                      <SelectItem
                        key={option.value}
                        value={option.value}
                        data-testid={`human-presence-option-${option.value}`}
                        className="text-xs"
                      >
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CollapsibleContent>
          </Collapsible>

          {/* Optional Creative Brief (Visible Outside Customization) + Marketing Copy Toggle */}
          <div className="mt-3.5 grid grid-cols-1 gap-3.5 xl:grid-cols-12">
            <div className="xl:col-span-8">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="adaptive-creative-brief"
                  className="text-xs font-semibold text-foreground"
                >
                  Ý tưởng bổ sung{' '}
                  <span className="font-normal text-muted-foreground">(không bắt buộc)</span>
                </label>
                <span
                  data-testid="creative-brief-counter"
                  className={cn(
                    'text-[11px] tabular-nums',
                    briefTooLong ? 'font-semibold text-destructive' : 'text-muted-foreground',
                  )}
                >
                  {briefLength} / {MAX_CREATIVE_BRIEF_LENGTH}
                </span>
              </div>
              <Textarea
                id="adaptive-creative-brief"
                data-testid="creative-brief-input"
                rows={2}
                value={spec.creativeBrief}
                onChange={(event) => setCreativeBrief(event.target.value)}
                placeholder="Ví dụ: Ưu tiên phong cách tự nhiên, có người mẫu cầm sản phẩm bên cạnh khuôn mặt..."
                aria-invalid={briefTooLong}
                className={cn(
                  'mt-1.5 min-h-[60px] resize-none bg-surface-raised text-xs leading-relaxed',
                  briefTooLong && 'border-destructive focus-visible:ring-destructive',
                )}
              />
              {briefTooLong && (
                <p
                  role="alert"
                  data-testid="creative-brief-error"
                  className="mt-1 text-[11px] text-destructive"
                >
                  Ý tưởng bổ sung không được vượt quá {MAX_CREATIVE_BRIEF_LENGTH} ký tự.
                </p>
              )}
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface-raised p-3.5 xl:col-span-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <label
                    htmlFor="include-marketing-switch"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Tạo kèm nội dung quảng cáo
                  </label>
                  <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                    Tiêu đề, nội dung bài viết, CTA và hashtag tách biệt với hình ảnh.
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

              {/* Dev/QA-only failure trigger — hidden from normal marketer workflow unless ?simDebug=1 */}
              {!liveMode && showDevSimControls && (
                <div
                  data-testid="dev-simulation-controls"
                  className="space-y-2 rounded-lg border border-dashed border-border-strong bg-card p-2.5"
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

          {/* Secondary Status / Save Bar & Compact Campaign Plan Summary (Live Backend Mode) */}
          {isBackendMode && liveMode && (
            <div className="mt-4 space-y-3.5 border-t border-border/70 pt-3.5">
              {(disabledReason || isPlanStale || liveMode.adaptiveDirty) && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 text-xs text-muted-foreground">
                    {disabledReason ? (
                      <span className="text-destructive" role="status">
                        {disabledReason}
                      </span>
                    ) : isPlanStale ? (
                      <span data-testid="stale-plan-guidance" className="text-warning" role="status">
                        Bạn đã thay đổi cấu hình. Hãy tạo lại kế hoạch để cập nhật ý tưởng cho bộ ảnh.
                      </span>
                    ) : liveMode.adaptiveDirty ? (
                      <span>Có thay đổi chưa lưu.</span>
                    ) : null}
                  </div>

                  {liveMode.adaptiveDirty && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid="save-adaptive-config-button"
                        disabled={!liveMode.canSaveAdaptiveConfiguration || liveMode.adaptiveSaving}
                        onClick={liveMode.onSaveConfiguration}
                        className="gap-1.5"
                      >
                        {liveMode.adaptiveSaving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Save className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        Lưu cấu hình
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {liveMode.step2Error && (
                <div
                  role="alert"
                  data-testid="step2-action-error"
                  className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{liveMode.step2Error}</span>
                </div>
              )}

              {(liveMode.adaptivePlan || liveMode.adaptivePlanning || liveMode.adaptiveSaving) && (
                <AdaptivePlanReviewPanel
                  plan={liveMode.adaptivePlan ?? null}
                  themeDisplayName={activeTheme.displayName}
                  references={references}
                  canRunPlanner={liveMode.canSaveAdaptiveConfiguration}
                  configDirty={liveMode.adaptiveDirty}
                  isStaleOverride={isPlanStale}
                  planning={Boolean(liveMode.adaptivePlanning || liveMode.adaptiveSaving)}
                  planningStageLabel={
                    liveMode.adaptiveSaving
                      ? 'Đang lưu cấu hình sáng tạo…'
                      : 'AI đang xây dựng kế hoạch sáng tạo và biên dịch prompt cho từng ảnh…'
                  }
                  confirming={Boolean(liveMode.adaptivePlanConfirming || liveMode.adaptiveGenerating)}
                  dialogOpen={liveMode.planDialogOpen}
                  onDialogOpenChange={liveMode.onPlanDialogOpenChange}
                  onRunPlanner={() => (liveMode.onRunAdaptivePlanner ?? liveMode.onCreateCampaignPlan)()}
                  onConfirmPlan={liveMode.onConfirmAdaptivePlan}
                />
              )}
            </div>
          )}
        </div>
      </section>
      </div>

      {/* Canonical Sticky Bottom Action Bar (Single Primary CTA for Step 02) */}
      {resolvedPrimaryAction && (
        <div
          data-testid="step-direction-action-bar"
          className="sticky bottom-0 z-20 mt-auto border-t border-border/80 bg-card/95 backdrop-blur-md"
        >
          <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2 text-xs">
              {disabledReason ? (
                <>
                  <AlertCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                  <span className="truncate font-medium text-destructive">{disabledReason}</span>
                </>
              ) : isPlanStale ? (
                <>
                  <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  <span className="truncate font-medium text-warning">
                    Cấu hình đã thay đổi — cần xây dựng lại kế hoạch trước khi tạo ảnh
                  </span>
                </>
              ) : isPlanConfirmed ? (
                <>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span className="truncate font-medium text-foreground">
                    Kế hoạch đã xác nhận · {activeTheme.displayName} · {adaptivePlan?.imagePlans.length ?? spec.imageCount} ảnh
                  </span>
                </>
              ) : isPlanReview ? (
                <>
                  <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="truncate font-medium text-foreground">
                    Đã biên dịch {adaptivePlan?.imagePlans.length ?? spec.imageCount} prompt — hãy duyệt trước khi xác nhận tạo ảnh
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span className="truncate font-medium text-foreground">
                    {activeTheme.displayName} · {spec.imageCount} ảnh · 1:1
                  </span>
                  {spec.includeMarketingContent && (
                    <span className="hidden text-muted-foreground sm:inline">
                      · Kèm nội dung quảng cáo
                    </span>
                  )}
                </>
              )}
            </div>

            <Button
              type="button"
              size="sm"
              data-testid="design-primary-action"
              disabled={resolvedPrimaryAction.disabled || resolvedPrimaryAction.loading}
              onClick={resolvedPrimaryAction.onAction}
              className="h-9 gap-1.5 rounded-lg bg-primary px-5 text-xs font-bold text-primary-foreground shadow-theme-action hover:bg-primary-hover active:bg-primary-active"
            >
              {resolvedPrimaryAction.loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{resolvedPrimaryAction.label}</span>
            </Button>
          </div>
        </div>
      )}

      {/* Full-Screen Moodboard Reference Modal */}
      <Dialog open={moodboardLightboxOpen} onOpenChange={setMoodboardLightboxOpen}>
        <DialogContent className="max-w-3xl border-border bg-card p-4 sm:p-5">
          <DialogHeader className="text-left">
            <DialogTitle className="text-base font-bold text-foreground">
              {activeTheme.displayName} — Ảnh tham khảo phong cách
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Hình ảnh chỉ mang tính cảm hứng bối cảnh. AI sẽ điều chỉnh thiết kế để giữ nguyên nhận diện sản phẩm đã xác nhận.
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
