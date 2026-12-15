import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CircleDashed,
  ImagePlus,
  Loader2,
  Maximize2,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import { cn } from '@/lib/utils';
import {
  computeReferenceCoverage,
  validateProductStep,
} from '../model/planner';
import {
  PRODUCT_REFERENCE_ROLE_LABELS,
  type ProductReference,
  type ProductReferenceRole,
} from '../model/types';
import { useDesignGenerationStore } from '../store/useDesignGenerationStore';

const ALL_REFERENCE_ROLES: ProductReferenceRole[] = [
  'front',
  'alternate',
  'packaging',
  'rear',
  'applicator',
  'texture',
  'human-scale',
];

export interface ProductReferenceStepProps {
  showValidationErrors: boolean;
}

export function ProductReferenceStep({
  showValidationErrors,
}: ProductReferenceStepProps) {
  const product = useDesignGenerationStore((s) => s.product);
  const references = useDesignGenerationStore((s) => s.references);
  const selectedReferenceId = useDesignGenerationStore((s) => s.selectedReferenceId);
  const analyzingProduct = useDesignGenerationStore((s) => s.analyzingProduct);
  const analysisNotice = useDesignGenerationStore((s) => s.analysisNotice);

  const updateProduct = useDesignGenerationStore((s) => s.updateProduct);
  const addProductBenefit = useDesignGenerationStore((s) => s.addProductBenefit);
  const removeProductBenefit = useDesignGenerationStore((s) => s.removeProductBenefit);
  const addVisualAttribute = useDesignGenerationStore((s) => s.addVisualAttribute);
  const removeVisualAttribute = useDesignGenerationStore((s) => s.removeVisualAttribute);
  const selectReference = useDesignGenerationStore((s) => s.selectReference);
  const setPrimaryReference = useDesignGenerationStore((s) => s.setPrimaryReference);
  const setReferenceRole = useDesignGenerationStore((s) => s.setReferenceRole);
  const removeReference = useDesignGenerationStore((s) => s.removeReference);
  const addReferenceFiles = useDesignGenerationStore((s) => s.addReferenceFiles);
  const restoreDemoReferences = useDesignGenerationStore((s) => s.restoreDemoReferences);
  const analyzeProductMock = useDesignGenerationStore((s) => s.analyzeProductMock);
  const dismissAnalysisNotice = useDesignGenerationStore((s) => s.dismissAnalysisNotice);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [previewRef, setPreviewRef] = useState<ProductReference | null>(null);
  const [benefitDraft, setBenefitDraft] = useState('');
  const [attributeDraft, setAttributeDraft] = useState('');

  const coverage = useMemo(() => computeReferenceCoverage(references), [references]);
  const coveredCount = useMemo(
    () => coverage.filter((item) => item.covered).length,
    [coverage],
  );
  const validation = useMemo(
    () => validateProductStep(product, references),
    [product, references],
  );
  const missingRecommendations = useMemo(
    () => coverage.filter((item) => !item.covered),
    [coverage],
  );

  const handleIncomingFiles = (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    const outcome = addReferenceFiles(files);
    setUploadErrors(outcome.rejected);

    if (outcome.added.length > 0) {
      toast.success(
        outcome.added.length === 1
          ? `Added "${outcome.added[0].name}" to Reference Library.`
          : `Added ${outcome.added.length} product references.`,
      );
    }
    if (outcome.rejected.length > 0) {
      toast.error(outcome.rejected[0]);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      handleIncomingFiles(event.target.files);
    }
    event.target.value = '';
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files?.length) {
      handleIncomingFiles(event.dataTransfer.files);
    }
  };

  const handleBenefitSubmit = () => {
    if (!benefitDraft.trim()) return;
    addProductBenefit(benefitDraft);
    setBenefitDraft('');
  };

  const handleAttributeSubmit = () => {
    if (!attributeDraft.trim()) return;
    addVisualAttribute(attributeDraft);
    setAttributeDraft('');
  };

  return (
    <div
      data-testid="step-product-studio"
      className="flex min-h-0 flex-1 flex-col lg:flex-row"
    >
      {/* Hidden native file input */}
      <input
        ref={fileInputRef}
        type="file"
        data-testid="reference-file-input"
        accept="image/jpeg,image/png,image/webp"
        multiple
        onChange={handleFileChange}
        className="sr-only"
        aria-label="Upload product reference images"
      />

      {/* LEFT / MAIN WORKSPACE: Product Reference Library */}
      <section
        aria-label="Product Reference Library"
        onDragOver={(event) => {
          event.preventDefault();
          if (!isDragging) setIsDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setIsDragging(false);
          }
        }}
        onDrop={handleDrop}
        className={cn(
          'relative flex min-w-0 flex-1 flex-col p-4 sm:p-6 transition-colors',
          isDragging && 'bg-surface-selected/50',
        )}
      >
        {/* Drag overlay */}
        {isDragging && (
          <div className="pointer-events-none absolute inset-3 z-20 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border-selected bg-card/90 backdrop-blur-xs">
            <Upload className="h-8 w-8 text-foreground" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-foreground">
              Drop product images to add to Reference Library
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              JPG, PNG, or WebP up to 10 MB each
            </p>
          </div>
        )}

        {/* Workspace Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div className="min-w-0">
            <h1 className="font-heading text-lg font-bold tracking-tight text-foreground sm:text-xl">
              Product Reference Studio
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Prepare product angles, packaging, and texture references before choosing campaign art direction.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span
              data-testid="reference-count-badge"
              className="rounded-lg border border-border bg-surface-raised px-2.5 py-1.5 text-xs font-semibold tabular-nums text-foreground-secondary"
            >
              {references.length} {references.length === 1 ? 'reference' : 'references'}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="add-reference-button"
              onClick={() => fileInputRef.current?.click()}
              className="h-8 gap-1.5 rounded-lg text-xs font-semibold"
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Images
            </Button>
          </div>
        </div>

        {/* Upload / Validation Feedback */}
        {uploadErrors.length > 0 && (
          <div
            role="alert"
            data-testid="reference-upload-errors"
            className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="space-y-0.5">
                {uploadErrors.map((err, idx) => (
                  <p key={idx}>{err}</p>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setUploadErrors([])}
              aria-label="Dismiss upload error"
              className="rounded-md p-1 hover:bg-destructive/15 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {showValidationErrors && validation.errors.references && (
          <div
            role="alert"
            data-testid="product-references-error"
            className="mb-4 flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{validation.errors.references}</span>
          </div>
        )}

        {/* Reference Gallery or Empty State */}
        {references.length === 0 ? (
          <div
            data-testid="reference-empty-state"
            className="flex min-h-[380px] flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong bg-card px-6 py-12 text-center"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-surface-raised text-foreground">
              <Upload className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-4 font-heading text-base font-semibold text-foreground">
              No product references yet
            </h2>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-muted-foreground">
              Upload at least one clear product photo (front view, packaging, dropper, or on-skin scale) to begin art direction.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                className="h-9 gap-1.5 rounded-lg text-xs font-semibold"
              >
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                Upload Product Images
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="restore-demo-references"
                onClick={() => {
                  restoreDemoReferences();
                  toast.success('Restored Good Molecules demo product references.');
                }}
                className="h-9 gap-1.5 rounded-lg text-xs font-medium"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Load Good Molecules Demo
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col gap-4">
            {/* Media-First Reference Grid */}
            <div
              data-testid="reference-gallery-grid"
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
            >
              {references.map((ref) => {
                const isSelected = selectedReferenceId === ref.id;
                return (
                  <article
                    key={ref.id}
                    data-testid={`reference-card-${ref.id}`}
                    data-primary={ref.isPrimary ? 'true' : 'false'}
                    className={cn(
                      'group flex flex-col overflow-hidden rounded-xl border bg-card transition-colors',
                      isSelected
                        ? 'border-border-selected bg-surface-selected/35 ring-1 ring-border-selected'
                        : 'border-border hover:border-border-strong',
                    )}
                  >
                    {/* Large Media Frame */}
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-raised">
                      <button
                        type="button"
                        onClick={() => selectReference(ref.id)}
                        aria-pressed={isSelected}
                        aria-label={`Select reference ${ref.name}`}
                        className="block h-full w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer"
                      >
                        <img
                          src={ref.imageUrl}
                          alt={`${ref.name} — ${PRODUCT_REFERENCE_ROLE_LABELS[ref.role]}`}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                      </button>

                      {/* Top Badges Overlay */}
                      <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {ref.isPrimary && (
                            <span
                              data-testid="primary-reference-badge"
                              className="inline-flex items-center gap-1 rounded-md bg-foreground/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-background shadow-xs"
                            >
                              <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                              Primary
                            </span>
                          )}
                          <span className="rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                            {ref.source === 'demo' ? 'Demo ref' : 'Local upload'}
                          </span>
                        </div>

                        {isSelected && (
                          <span
                            aria-hidden="true"
                            className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs"
                          >
                            <Check className="h-3 w-3 stroke-[2.75]" />
                          </span>
                        )}
                      </div>

                      {/* Top-Right Quick Zoom on hover/focus */}
                      <button
                        type="button"
                        onClick={() => setPreviewRef(ref)}
                        aria-label={`Inspect ${ref.name} full size`}
                        title="Full preview"
                        className="absolute bottom-2.5 right-2.5 flex h-7 w-7 items-center justify-center rounded-lg bg-black/65 text-white opacity-90 transition-opacity hover:bg-black/85 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    {/* Metadata & Controls Footer */}
                    <div className="flex flex-col gap-2.5 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className="min-w-0 truncate text-xs font-semibold text-foreground"
                          title={ref.name}
                        >
                          {ref.name}
                        </p>
                        <button
                          type="button"
                          data-testid={`remove-reference-${ref.id}`}
                          onClick={() => {
                            removeReference(ref.id);
                            toast('Removed reference from library.');
                          }}
                          aria-label={`Remove ${ref.name}`}
                          title="Remove reference"
                          className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="flex min-w-0 items-center gap-1.5">
                        <Select
                          value={ref.role}
                          onValueChange={(value) =>
                            setReferenceRole(ref.id, value as ProductReferenceRole)
                          }
                        >
                          <SelectTrigger
                            aria-label={`Semantic role for ${ref.name}`}
                            className="h-8 min-w-0 flex-1 rounded-lg border-border bg-surface-raised px-2 text-xs shadow-none"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {ALL_REFERENCE_ROLES.map((roleKey) => (
                              <SelectItem key={roleKey} value={roleKey} className="text-xs">
                                {PRODUCT_REFERENCE_ROLE_LABELS[roleKey]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        {!ref.isPrimary ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            data-testid={`set-primary-${ref.id}`}
                            onClick={() => {
                              setPrimaryReference(ref.id);
                              toast.success(`"${ref.name}" set as primary reference.`);
                            }}
                            className="h-8 shrink-0 rounded-lg px-2 text-[11px] font-semibold"
                          >
                            Set Primary
                          </Button>
                        ) : (
                          <span className="shrink-0 px-1.5 text-[11px] font-medium text-muted-foreground">
                            Primary
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}

              {/* Compact Dropzone Tile Inside Gallery */}
              <button
                type="button"
                data-testid="gallery-dropzone-tile"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-border-strong bg-surface-raised/60 p-5 text-center transition-colors hover:border-border-selected hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-foreground-secondary">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="mt-3 text-xs font-semibold text-foreground">
                  Drop or browse images
                </span>
                <span className="mt-1 text-[11px] text-muted-foreground">
                  JPG, PNG, WebP · up to 10 MB
                </span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* RIGHT PANEL: Contextual Product Inspector */}
      <aside
        aria-label="Product Inspector"
        className="w-full shrink-0 border-t border-border/80 bg-card lg:w-[340px] lg:border-l lg:border-t-0 xl:w-[360px]"
      >
        <div className="flex flex-col divide-y divide-border/70">
          {/* Section 1: Reference Coverage */}
          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
                Reference Coverage
              </h2>
              <span
                data-testid="coverage-summary-count"
                className="text-xs font-semibold tabular-nums text-foreground"
              >
                {coveredCount} / {coverage.length}
              </span>
            </div>

            <ul className="mt-3 space-y-1.5" data-testid="reference-coverage-list">
              {coverage.map((item) => (
                <li
                  key={item.key}
                  data-testid={`coverage-item-${item.key}`}
                  data-covered={item.covered ? 'true' : 'false'}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-surface-raised px-2.5 py-1.5 text-xs"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {item.covered ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0 text-success"
                        aria-hidden="true"
                      />
                    ) : (
                      <CircleDashed
                        className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={cn(
                        'truncate',
                        item.covered ? 'font-medium text-foreground' : 'text-muted-foreground',
                      )}
                    >
                      {item.label}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'shrink-0 text-[11px] font-medium tabular-nums',
                      item.covered ? 'text-success' : 'text-muted-foreground',
                    )}
                  >
                    {item.covered ? `${item.count} ready` : 'Missing'}
                  </span>
                </li>
              ))}
            </ul>

            {missingRecommendations.length > 0 && (
              <div
                data-testid="coverage-recommendation"
                className="mt-3 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-[11px] leading-relaxed text-foreground-secondary"
              >
                <p className="font-semibold text-warning">Optional recommendation</p>
                <p className="mt-0.5 text-foreground/90">
                  {missingRecommendations[0].recommendation}
                </p>
              </div>
            )}
          </div>

          {/* Section 2: Editable Product Profile */}
          <div className="p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
                  Product Inspector
                </h2>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {product.confirmed ? 'Profile confirmed' : 'Draft product identity'}
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                data-testid="analyze-product-button"
                disabled={analyzingProduct}
                onClick={() => void analyzeProductMock()}
                className="h-7 gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold"
              >
                {analyzingProduct ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3 w-3 text-primary" aria-hidden="true" />
                )}
                {analyzingProduct ? 'Analyzing…' : 'Analyze Product'}
              </Button>
            </div>

            {analysisNotice && (
              <div
                role="status"
                data-testid="product-analysis-notice"
                className="flex items-start justify-between gap-2 rounded-lg border border-border-strong bg-surface-raised px-3 py-2 text-[11px] leading-relaxed text-foreground-secondary"
              >
                <span>{analysisNotice}</span>
                <button
                  type="button"
                  onClick={dismissAnalysisNotice}
                  aria-label="Dismiss analysis note"
                  className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="design-product-brand"
                  className="mb-1 block text-[11px] font-semibold text-foreground-secondary"
                >
                  Brand <span className="text-primary">*</span>
                </label>
                <Input
                  id="design-product-brand"
                  data-testid="design-product-brand"
                  value={product.brand}
                  onChange={(e) => updateProduct({ brand: e.target.value })}
                  placeholder="e.g. Good Molecules"
                  className={cn(
                    'h-8 text-xs',
                    showValidationErrors && validation.errors.brand && 'border-destructive',
                  )}
                />
                {showValidationErrors && validation.errors.brand && (
                  <p role="alert" className="mt-1 text-[11px] text-destructive">
                    {validation.errors.brand}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="design-product-name"
                  className="mb-1 block text-[11px] font-semibold text-foreground-secondary"
                >
                  Product Name <span className="text-primary">*</span>
                </label>
                <Input
                  id="design-product-name"
                  data-testid="design-product-name"
                  value={product.name}
                  onChange={(e) => updateProduct({ name: e.target.value })}
                  placeholder="e.g. Discoloration Correcting Serum"
                  className={cn(
                    'h-8 text-xs',
                    showValidationErrors && validation.errors.name && 'border-destructive',
                  )}
                />
                {showValidationErrors && validation.errors.name && (
                  <p role="alert" className="mt-1 text-[11px] text-destructive">
                    {validation.errors.name}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="design-product-category"
                  className="mb-1 block text-[11px] font-semibold text-foreground-secondary"
                >
                  Category <span className="text-primary">*</span>
                </label>
                <Input
                  id="design-product-category"
                  data-testid="design-product-category"
                  value={product.category}
                  onChange={(e) => updateProduct({ category: e.target.value })}
                  placeholder="e.g. Serum"
                  className={cn(
                    'h-8 text-xs',
                    showValidationErrors && validation.errors.category && 'border-destructive',
                  )}
                />
                {showValidationErrors && validation.errors.category && (
                  <p role="alert" className="mt-1 text-[11px] text-destructive">
                    {validation.errors.category}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="design-product-description"
                  className="mb-1 block text-[11px] font-semibold text-foreground-secondary"
                >
                  Description
                </label>
                <Textarea
                  id="design-product-description"
                  data-testid="design-product-description"
                  value={product.description}
                  onChange={(e) => updateProduct({ description: e.target.value })}
                  rows={3}
                  className="min-h-[72px] resize-none text-xs leading-relaxed"
                  placeholder="Factual description of formula, routine use, and bottle appearance…"
                />
              </div>
            </div>

            {/* Approved Product Benefits */}
            <div>
              <span className="block text-[11px] font-semibold text-foreground-secondary">
                Approved Product Benefits
              </span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {product.benefits.map((benefit, index) => (
                  <span
                    key={`${benefit}-${index}`}
                    className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-surface-raised px-2 py-0.5 text-[11px] text-foreground"
                  >
                    <span className="truncate">{benefit}</span>
                    <button
                      type="button"
                      onClick={() => removeProductBenefit(index)}
                      aria-label={`Remove benefit ${benefit}`}
                      className="shrink-0 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="mt-2 flex gap-1.5">
                <Input
                  value={benefitDraft}
                  onChange={(e) => setBenefitDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleBenefitSubmit();
                    }
                  }}
                  placeholder="Add confirmed benefit…"
                  aria-label="Add product benefit"
                  className="h-7 text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleBenefitSubmit}
                  aria-label="Confirm add benefit"
                  className="h-7 w-7 shrink-0 p-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* Visual Attributes */}
            <div>
              <span className="block text-[11px] font-semibold text-foreground-secondary">
                Visual Attributes
              </span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {product.visualAttributes.map((attr, index) => (
                  <span
                    key={`${attr}-${index}`}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-interactive px-2 py-0.5 text-[11px] font-medium text-foreground"
                  >
                    <span>{attr}</span>
                    <button
                      type="button"
                      onClick={() => removeVisualAttribute(index)}
                      aria-label={`Remove visual attribute ${attr}`}
                      className="text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="mt-2 flex gap-1.5">
                <Input
                  value={attributeDraft}
                  onChange={(e) => setAttributeDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAttributeSubmit();
                    }
                  }}
                  placeholder="e.g. Frosted dropper collar…"
                  aria-label="Add visual attribute"
                  className="h-7 text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAttributeSubmit}
                  aria-label="Confirm add visual attribute"
                  className="h-7 w-7 shrink-0 p-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* Product Color Palette */}
            <div>
              <span className="block text-[11px] font-semibold text-foreground-secondary">
                Product Color Palette
              </span>
              <div className="mt-2 grid grid-cols-5 gap-1.5">
                {product.colorPalette.map((swatch) => (
                  <div
                    key={swatch.name}
                    className="flex flex-col items-center gap-1"
                    title={`${swatch.name} (${swatch.hex})`}
                  >
                    <span
                      className="h-6 w-full rounded-md border border-border-strong/70"
                      style={{ backgroundColor: swatch.hex }}
                    />
                    <span className="w-full truncate text-center text-[10px] text-muted-foreground">
                      {swatch.name.split(' ')[0]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Full-Size Reference Lightbox Dialog */}
      <Dialog open={previewRef !== null} onOpenChange={(open) => !open && setPreviewRef(null)}>
        {previewRef && (
          <DialogContent className="max-w-2xl border-border bg-card p-4 sm:p-5">
            <DialogHeader className="text-left">
              <DialogTitle className="text-base font-bold text-foreground">
                {previewRef.name}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Role: {PRODUCT_REFERENCE_ROLE_LABELS[previewRef.role]}
                {previewRef.isPrimary ? ' · Primary Reference' : ''}
              </DialogDescription>
            </DialogHeader>
            <div className="flex max-h-[68vh] items-center justify-center overflow-hidden rounded-xl border border-border bg-surface-raised p-2">
              <img
                src={previewRef.imageUrl}
                alt={previewRef.name}
                className="max-h-[64vh] w-auto max-w-full rounded-lg object-contain"
              />
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
