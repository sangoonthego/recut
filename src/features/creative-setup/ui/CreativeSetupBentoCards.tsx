import {
  Check,
  ChevronDown,
  Clock,
  Plus,
  Shield,
  Sliders,
  Smartphone,
  Tag,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { CreativeSetupWorkspaceModel } from '../model/setup-draft';
import { SETUP_NOTES_MAX_LENGTH } from '../api/creative-setup';

const TONE_OPTIONS: Array<CreativeSetupWorkspaceModel['tone']> = [
  'Chuyên nghiệp',
  'Luxury',
  'Thân thiện',
  'Clinical',
  'Năng động',
  'Tối giản',
];
const DURATION_OPTIONS: Array<CreativeSetupWorkspaceModel['duration']> = ['15s'];
const FORMAT_OPTIONS: Array<CreativeSetupWorkspaceModel['format']> = ['9:16'];
const OBJECTIVE_OPTIONS: Array<CreativeSetupWorkspaceModel['objective']> = ['Chuyển đổi', 'Nhận biết', 'Click'];

const OPTION_SELECTED_CLASS =
  'border-[1.5px] border-primary bg-primary/[0.08] dark:bg-primary/[0.12] text-primary shadow-xs font-bold';
const OPTION_IDLE_CLASS =
  'border-border/80 bg-surface-raised/40 dark:bg-card text-foreground-secondary hover:border-primary/40 hover:text-foreground';

function SelectedCheckDot() {
  return (
    <span className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
      <Check className="h-2.5 w-2.5 stroke-[3]" />
    </span>
  );
}

interface CreativeConfigCardProps {
  model: CreativeSetupWorkspaceModel;
  isServerSetup: boolean;
  fieldErrors: Partial<Record<'duration' | 'objective' | 'platform' | 'notes', string>>;
  onUpdate: <K extends keyof CreativeSetupWorkspaceModel>(
    field: K,
    value: CreativeSetupWorkspaceModel[K],
  ) => void;
}

export function CreativeConfigCard({
  model,
  isServerSetup,
  fieldErrors,
  onUpdate,
}: CreativeConfigCardProps) {
  const toneChoices = [
    ...TONE_OPTIONS,
    ...(TONE_OPTIONS.includes(model.tone as CreativeSetupWorkspaceModel['tone']) ? [] : [model.tone]),
  ];
  const durationChoices = [
    ...DURATION_OPTIONS,
    ...(!model.duration || DURATION_OPTIONS.includes(model.duration) ? [] : [model.duration]),
  ];
  const formatChoices = [
    ...FORMAT_OPTIONS,
    ...(!model.format || FORMAT_OPTIONS.includes(model.format) ? [] : [model.format]),
  ];

  return (
    <div
      data-testid="setup-config-card"
      className="flex h-full flex-col justify-between gap-5 rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6"
    >
      <div className="space-y-5">
        {/* Card Header + Active Summary */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 pb-3.5">
          <div className="flex items-center gap-2.5">
            <Sliders className="h-[18px] w-[18px] text-foreground" />
            <h2 className="text-base font-bold text-foreground">Cấu hình video &amp; CTA</h2>
          </div>
          <span className="truncate rounded-full border border-border/70 bg-surface-raised/60 px-3 py-1 text-xs font-medium text-text-secondary dark:bg-card">
            {[model.tone, model.duration || '—', model.format].join(' · ')}
          </span>
        </div>

        {/* 1. Tone giọng */}
        <div>
          <label className="mb-2.5 block text-sm font-bold text-foreground">Tone giọng</label>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {toneChoices.map((tone) => {
              const isSelected = model.tone === tone;
              return (
                <button
                  key={tone}
                  type="button"
                  aria-pressed={isSelected}
                  data-testid={isSelected ? 'setup-tone-current' : undefined}
                  onClick={() => onUpdate('tone', tone)}
                  className={cn(
                    'relative flex min-h-11 min-w-0 cursor-pointer items-center justify-center whitespace-normal [overflow-wrap:anywhere] rounded-xl border px-3 py-2 text-center text-sm font-semibold leading-tight transition-all',
                    isSelected ? OPTION_SELECTED_CLASS : OPTION_IDLE_CLASS,
                  )}
                >
                  {tone}
                  {isSelected ? <SelectedCheckDot /> : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Mục tiêu */}
        <div>
          <div className="mb-2.5 flex items-center gap-2">
            <label id="setup-objective-label" className="text-sm font-bold text-foreground">Mục tiêu</label>
            {isServerSetup && (
              <button
                type="button"
                data-testid="setup-objective-clear"
                aria-label="Bỏ chọn mục tiêu"
                disabled={!model.objective}
                onClick={() => onUpdate('objective', '')}
                className="ml-auto text-xs text-text-secondary underline underline-offset-2 transition-colors hover:text-foreground disabled:opacity-50"
              >
                Bỏ chọn
              </button>
            )}
          </div>
          <div
            role="group"
            data-testid="setup-objective-group"
            aria-labelledby="setup-objective-label"
            aria-invalid={Boolean(fieldErrors.objective)}
            aria-describedby={fieldErrors.objective ? 'setup-objective-error' : undefined}
            className={cn('grid grid-cols-3 gap-2.5', fieldErrors.objective && 'rounded-xl ring-1 ring-destructive')}
          >
            {OBJECTIVE_OPTIONS.map((obj) => {
              const isSelected = model.objective === obj;
              return (
                <button
                  key={obj}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onUpdate('objective', obj)}
                  className={cn(
                    'relative flex h-11 cursor-pointer items-center justify-center rounded-xl border px-3 text-sm font-semibold transition-all',
                    isSelected ? OPTION_SELECTED_CLASS : OPTION_IDLE_CLASS,
                  )}
                >
                  <span className="truncate">{obj}</span>
                  {isSelected ? <SelectedCheckDot /> : null}
                </button>
              );
            })}
          </div>
          {fieldErrors.objective && (
            <p id="setup-objective-error" data-testid="setup-objective-error" role="alert" className="mt-2 text-xs text-destructive">
              {fieldErrors.objective}
            </p>
          )}
        </div>

        {/* 3. Thời lượng video, Định dạng & Ngôn ngữ */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label id="setup-duration-label" className="mb-2.5 block text-sm font-bold text-foreground">
              Thời lượng video
            </label>
            <div
              role="group"
              data-testid="setup-duration-group"
              aria-labelledby="setup-duration-label"
              aria-invalid={Boolean(fieldErrors.duration)}
              aria-describedby={fieldErrors.duration ? 'setup-duration-error' : undefined}
              className={cn(
                'grid gap-2',
                durationChoices.length > 1 ? 'grid-cols-2' : 'grid-cols-1',
                fieldErrors.duration && 'rounded-xl ring-1 ring-destructive',
              )}
            >
              {durationChoices.map((dur) => {
                const isSelected = model.duration === dur;
                return (
                  <button
                    key={dur}
                    type="button"
                    aria-pressed={isSelected}
                    data-testid={isSelected ? 'setup-duration-current' : undefined}
                    onClick={() => onUpdate('duration', dur)}
                    className={cn(
                      'relative flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-all',
                      isSelected ? OPTION_SELECTED_CLASS : OPTION_IDLE_CLASS,
                    )}
                  >
                    <Clock className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
                    {dur}
                    {isSelected ? <SelectedCheckDot /> : null}
                  </button>
                );
              })}
            </div>
            {fieldErrors.duration && (
              <p id="setup-duration-error" data-testid="setup-duration-error" role="alert" className="mt-2 text-xs text-destructive">
                {fieldErrors.duration}
              </p>
            )}
          </div>

          <div>
            <label className="mb-2.5 block text-sm font-bold text-foreground">Định dạng</label>
            <div className={cn('grid gap-2', formatChoices.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
              {formatChoices.map((fmt) => {
                const isSelected = model.format === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    aria-pressed={isSelected}
                    data-testid={isSelected ? 'setup-format-current' : undefined}
                    onClick={() => onUpdate('format', fmt)}
                    className={cn(
                      'relative flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-all',
                      isSelected ? OPTION_SELECTED_CLASS : OPTION_IDLE_CLASS,
                    )}
                  >
                    <Smartphone className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
                    {fmt}
                    {isSelected ? <SelectedCheckDot /> : null}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-2.5 block text-sm font-bold text-foreground">Ngôn ngữ</label>
            <div className="flex h-11 w-full items-center justify-between rounded-xl border border-border bg-surface-raised/40 px-3.5 text-sm font-semibold text-foreground dark:bg-card">
              <div className="flex items-center gap-2 truncate">
                <span className="text-xs font-bold text-text-secondary">VN</span>
                <span className="truncate">{model.language || 'Tiếng Việt'}</span>
              </div>
              <ChevronDown className="h-4 w-4 shrink-0 text-text-secondary" />
            </div>
          </div>
        </div>

        {/* 4. Call to Action (CTA) */}
        <div className="border-t border-border/80 pt-4">
          <label className="mb-2.5 block text-sm font-bold text-foreground">
            Lời kêu gọi hành động (CTA)
          </label>
          <Input
            data-testid="setup-cta-input"
            value={model.cta ?? ''}
            onChange={(e) => onUpdate('cta', e.target.value)}
            placeholder="Ví dụ: Mua ngay để nhận ưu đãi 30%..."
            className="h-11 rounded-xl px-3.5 text-sm"
          />
        </div>
      </div>
    </div>
  );
}

interface CreativeConstraintsCardProps {
  model: CreativeSetupWorkspaceModel;
  fieldErrors: Partial<Record<'duration' | 'objective' | 'platform' | 'notes', string>>;
  newCreativeConstraint: string;
  setNewCreativeConstraint: (val: string) => void;
  newClaimConstraint: string;
  setNewClaimConstraint: (val: string) => void;
  onAddCreative: () => void;
  onRemoveCreative: (index: number) => void;
  onAddClaim: () => void;
  onRemoveClaim: (index: number) => void;
  onNotesChange: (value: string) => void;
}

export function CreativeConstraintsCard({
  model,
  fieldErrors,
  newCreativeConstraint,
  setNewCreativeConstraint,
  newClaimConstraint,
  setNewClaimConstraint,
  onAddCreative,
  onRemoveCreative,
  onAddClaim,
  onRemoveClaim,
  onNotesChange,
}: CreativeConstraintsCardProps) {
  return (
    <div
      data-testid="setup-constraints-card"
      className="flex h-full flex-col justify-between gap-5 rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6"
    >
      {/* 1. Ràng buộc sáng tạo */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-sm font-bold text-foreground">Ràng buộc sáng tạo</label>
          <span className="shrink-0 whitespace-nowrap text-xs text-text-secondary">
            {model.creativeConstraints?.length ?? 0} ràng buộc
          </span>
        </div>
        {(model.creativeConstraints?.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-2">
            {(model.creativeConstraints ?? []).map((constraint, idx) => (
              <span
                key={`${constraint}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-raised px-3 py-1.5 text-[13px] font-medium text-foreground"
              >
                <Tag className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span>{constraint}</span>
                <button
                  type="button"
                  aria-label={`Xóa ${constraint}`}
                  onClick={() => onRemoveCreative(idx)}
                  className="ml-0.5 cursor-pointer text-text-secondary hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <Input
            value={newCreativeConstraint}
            onChange={(e) => setNewCreativeConstraint(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onAddCreative();
              }
            }}
            placeholder="Thêm ràng buộc sáng tạo mới..."
            className="h-10 rounded-xl px-3 text-sm"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onAddCreative}
            className="h-10 shrink-0 gap-1.5 rounded-xl px-3.5 text-sm font-medium"
          >
            <Plus className="h-4 w-4" /> Thêm
          </Button>
        </div>
      </div>

      {/* 2. Ràng buộc tuyên bố & an toàn (Claim Safety) */}
      <div className="space-y-2.5 border-t border-border/80 pt-4">
        <div className="flex items-center justify-between gap-2">
          <label className="text-sm font-bold text-foreground">
            Ràng buộc tuyên bố &amp; an toàn (Claim Safety)
          </label>
          <span className="shrink-0 whitespace-nowrap text-xs text-text-secondary">
            {model.claimSafetyConstraints?.length ?? 0} ràng buộc
          </span>
        </div>
        {(model.claimSafetyConstraints?.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-2">
            {(model.claimSafetyConstraints ?? []).map((claim, idx) => (
              <span
                key={`${claim}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-raised px-3 py-1.5 text-[13px] font-medium text-foreground"
              >
                <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                <span>{claim}</span>
                <button
                  type="button"
                  aria-label={`Xóa ${claim}`}
                  onClick={() => onRemoveClaim(idx)}
                  className="ml-0.5 cursor-pointer text-text-secondary hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <Input
            value={newClaimConstraint}
            onChange={(e) => setNewClaimConstraint(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onAddClaim();
              }
            }}
            placeholder="Thêm ràng buộc an toàn/tuyên bố..."
            className="h-10 rounded-xl px-3 text-sm"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onAddClaim}
            className="h-10 shrink-0 gap-1.5 rounded-xl px-3.5 text-sm font-medium"
          >
            <Plus className="h-4 w-4" /> Thêm
          </Button>
        </div>
      </div>

      {/* 3. Ghi chú & Yêu cầu định hướng */}
      <div className="flex flex-1 flex-col space-y-2.5 border-t border-border/80 pt-4">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="setup-notes-input" className="text-sm font-bold text-foreground">
            Ghi chú &amp; Yêu cầu định hướng
          </label>
          <p id="setup-notes-count" className="text-xs tabular-nums text-text-secondary">
            {[...(model.notes ?? '')].length.toLocaleString('vi-VN')} / {SETUP_NOTES_MAX_LENGTH.toLocaleString('vi-VN')} ký tự
          </p>
        </div>
        <Textarea
          id="setup-notes-input"
          data-testid="setup-notes-input"
          aria-invalid={Boolean(fieldErrors.notes)}
          aria-describedby={fieldErrors.notes ? 'setup-notes-count setup-notes-error' : 'setup-notes-count'}
          value={model.notes ?? ''}
          onChange={(e) => onNotesChange(e.target.value)}
          placeholder="Ví dụ: Tập trung vào hiệu quả cấp ẩm mùa hanh khô, nhấn mạnh chất kem thẩm thấu nhanh..."
          className={cn(
            'min-h-[136px] flex-1 resize-none rounded-xl px-3.5 py-2.5 text-sm leading-relaxed',
            fieldErrors.notes && 'border-destructive focus-visible:ring-destructive',
          )}
        />
        {fieldErrors.notes && (
          <p id="setup-notes-error" data-testid="setup-notes-error" role="alert" className="text-xs text-destructive">
            {fieldErrors.notes}
          </p>
        )}
      </div>
    </div>
  );
}
