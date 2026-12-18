import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Play, Sparkles, Loader2, Check, Wand2 } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { MockAdPlayer } from '@/components/media/MockAdPlayer';
import { SceneSVG } from '@/components/media/SceneSVG';
import { useReCutStore } from '@/store/useReCutStore';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

type SceneThumb = 'hook' | 'problem' | 'reveal' | 'demo' | 'proof' | 'cta';

export function RemakePage() {
  const navigate = useNavigate();
  const variants = useReCutStore((s) => s.variants);
  const lockedVariables = useReCutStore((s) => s.lockedVariables);
  const remakeSettings = useReCutStore((s) => s.remakeSettings);
  const selectedIntervention = useReCutStore((s) => s.selectedIntervention);
  const scenes = useReCutStore((s) => s.scenes);
  const generateVariants = useReCutStore((s) => s.generateVariants);
  const selectVariant = useReCutStore((s) => s.selectVariant);
  const selectedVariant = useReCutStore((s) => s.selectedVariant);

  const [isGenerating, setIsGenerating] = useState(false);
  const [previewVariantId, setPreviewVariantId] = useState<string>('control');

  const previewVariant = variants.find((v) => v.id === previewVariantId) || variants[0];

  useEffect(() => {
    if (!isGenerating) return;
    const timer = setTimeout(() => {
      generateVariants();
      setIsGenerating(false);
      toast.success('Đã tạo 3 biến thể.');
    }, 1800);
    return () => clearTimeout(timer);
  }, [generateVariants, isGenerating]);

  const handleContinue = () => {
    if (selectedVariant) {
      navigate('/app/projects/demo/test');
    } else {
      toast.error('Vui lòng chọn một biến thể để tiếp tục.');
    }
  };

  const handleSelectVariant = (variantId: string) => {
    const v = variants.find((v) => v.id === variantId);
    if (v) {
      selectVariant(v);
      setPreviewVariantId(variantId);
      toast.success(`Đã chọn ${v.label}.`);
    }
  };

  if (scenes.length === 0) {
    return (
      <div className="mx-auto max-w-[800px] px-6 py-16 text-center">
        <p className="text-muted-foreground">Chưa có dữ liệu để tái tạo. Vui lòng chọn can thiệp trước.</p>
        <Button onClick={() => navigate('/app/projects/demo/hypothesis')} className="mt-4 bg-primary hover:bg-primary-hover text-white">
          Quay lại giả thuyết
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1140px] px-6 py-8">
      <PageHeader
        title="Tái tạo thông minh cục bộ"
        subtitle="Chỉ thay đổi đúng một biến để kiểm chứng giả thuyết."
      >
        <Button
          onClick={handleContinue}
          disabled={!selectedVariant}
          className="bg-primary hover:bg-primary-hover active:bg-primary-active text-white disabled:opacity-50 cursor-pointer"
        >
          Tiếp tục đến Thử nghiệm
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </PageHeader>

      {/* Top: Dual players */}
      <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <span className="text-sm font-semibold text-foreground">Bản gốc (Control)</span>
            <StatusBadge variant="muted">Không thay đổi</StatusBadge>
          </div>
          <MockAdPlayer scenes={scenes} variant="control" compact />
        </div>
        <div>
          <div className="mb-2 flex items-center gap-2">
            <span className="text-sm font-semibold text-foreground">Xem trước biến thể</span>
            <span className="inline-flex items-center rounded-full border border-border bg-surface-interactive px-2.5 py-0.5 text-xs font-semibold text-foreground">
              {previewVariant ? previewVariant.label : 'Chưa chọn'}
            </span>
          </div>
          {previewVariant ? (
            <MockAdPlayer
              scenes={previewVariant.scenes}
              variant={previewVariant.id === 'control' ? 'control' : previewVariant.id === 'variant-A' ? 'A' : previewVariant.id === 'variant-B' ? 'B' : 'C'}
              compact
            />
          ) : (
            <MockAdPlayer scenes={scenes} variant="control" compact />
          )}
        </div>
      </div>

      {/* Timeline with locked/editable segments */}
      <div className="mt-6 rounded-xl border border-border bg-surface p-5">
        <h3 className="text-sm font-semibold text-foreground">Dòng thời gian tái tạo</h3>
        <p className="mt-1 text-xs text-muted-foreground">Chỉ đoạn Bằng chứng là có thể chỉnh sửa. Các đoạn khác bị khóa.</p>
        <div className="mt-4 flex h-14 w-full overflow-hidden rounded-lg border border-border">
          {[
            { name: 'Móc câu', time: '0–7s', locked: true, color: 'bg-surface-raised' },
            { name: 'Bằng chứng', time: '8–15s', locked: false, color: 'bg-surface-interactive' },
            { name: 'Lợi ích', time: '16–22s', locked: true, color: 'bg-surface-raised' },
            { name: 'Vượt phản đối', time: '23–27s', locked: true, color: 'bg-surface-raised' },
            { name: 'CTA', time: '28–30s', locked: true, color: 'bg-surface-raised' },
          ].map((seg, i) => (
            <div
              key={i}
              className={cn(
                'flex flex-col items-center justify-center border-r border-border/50 px-2 last:border-r-0',
                seg.color,
                !seg.locked && 'ring-2 ring-inset ring-border-selected'
              )}
              style={{ flex: seg.name === 'Bằng chứng' ? 1.5 : 1 }}
            >
              <div className="flex items-center gap-1">
                {seg.locked && <Lock className="h-3 w-3 text-muted-foreground" />}
                <span className="text-xs font-semibold text-foreground">{seg.name}</span>
              </div>
              <span className="text-[10px] text-muted-foreground">{seg.time}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Three-column panels */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Locked variables */}
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">Biến khóa</h3>
          </div>
          <div className="mt-3 space-y-2">
            {lockedVariables.map((v) => (
              <div key={v.label} className="rounded-lg bg-surface-interactive border border-border px-3 py-2">
                <p className="text-xs text-muted-foreground">{v.label}</p>
                <p className="text-sm font-semibold text-foreground">{v.value}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Selected intervention */}
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">Can thiệp đã chọn</h3>
          </div>
          {selectedIntervention ? (
            <div className="mt-3 space-y-3">
              <div>
                <p className="text-xs text-muted-foreground">Thay đổi gì</p>
                <p className="text-sm font-semibold text-foreground">{selectedIntervention.label}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Vì sao</p>
                <p className="text-sm text-foreground">{selectedIntervention.description}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Phần nào vẫn giữ nguyên</p>
                <p className="text-sm text-muted-foreground">Sản phẩm, ưu đãi, khán giả, URL đích, thông điệp thương hiệu, thời lượng</p>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">Chưa chọn can thiệp.</p>
          )}
        </div>

        {/* Remake settings */}
        <div className="rounded-xl border border-border bg-surface p-5">
          <h3 className="text-sm font-semibold text-foreground">Cài đặt tái tạo</h3>
          {remakeSettings ? (
            <div className="mt-3 space-y-2">
              {Object.entries(remakeSettings).map(([key, value]) => (
                <div key={key} className="rounded-lg bg-surface-interactive border border-border px-3 py-2">
                  <p className="text-xs text-muted-foreground">{settingsLabels[key] || key}</p>
                  <p className="text-sm font-semibold text-foreground">{value}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">Chưa có cài đặt.</p>
          )}
        </div>
      </div>

      {/* Variant grid */}
      <div className="mt-8">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">Lưới biến thể</h2>
          <Button
            onClick={() => setIsGenerating(true)}
            disabled={isGenerating || variants.length > 0}
            className="bg-primary hover:bg-primary/90 text-primary-foreground disabled:opacity-50 cursor-pointer font-bold"
          >
            {isGenerating ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Đang tạo biến thể...
              </>
            ) : variants.length > 0 ? (
              <>
                <Check className="mr-2 h-4 w-4" />
                Đã tạo biến thể
              </>
            ) : (
              <>
                <Wand2 className="mr-2 h-4 w-4" />
                Tạo các biến thể có kiểm soát
              </>
            )}
          </Button>
        </div>

        {isGenerating ? (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="animate-pulse rounded-xl border border-border bg-surface p-4">
                <div className="mx-auto h-40 w-24 rounded-lg bg-surface-raised" />
                <div className="mt-3 h-4 w-3/4 rounded bg-surface-raised" />
                <div className="mt-2 h-3 w-full rounded bg-surface-raised" />
              </div>
            ))}
          </div>
        ) : variants.length > 0 ? (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {variants.map((v) => {
              const variantLetter = v.id === 'control' ? 'control' : v.id === 'variant-A' ? 'A' : v.id === 'variant-B' ? 'B' : 'C';
              const isSelected = selectedVariant?.id === v.id;
              return (
                <button
                  key={v.id}
                  onClick={() => handleSelectVariant(v.id)}
                  className={cn(
                    'overflow-hidden rounded-xl border text-left transition-all',
                    isSelected
                      ? 'bg-surface-selected border-border-selected ring-1 ring-border-selected shadow-sm'
                      : 'border-border bg-surface hover:border-border-strong hover:bg-surface-hover'
                  )}
                >
                  <div className="relative mx-auto mt-3 h-40 w-24 overflow-hidden rounded-lg bg-black border border-border">
                    <SceneSVG type={v.scenes[0].thumbnail as SceneThumb} variant={variantLetter as 'control' | 'A' | 'B' | 'C'} className="h-full w-full" />
                    {v.isWinner && (
                      <div className="absolute right-1 top-1 rounded bg-emerald-500 px-1.5 py-0.5 text-[9px] font-bold text-white shadow-sm">
                        WINNER
                      </div>
                    )}
                    <div className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-opacity hover:bg-black/30 hover:opacity-100">
                      <Play className="h-8 w-8 fill-white text-white" />
                    </div>
                  </div>
                  <div className="p-3">
                    <div className="flex items-center justify-between">
                      <p className={cn("text-sm font-semibold", isSelected ? "text-white" : "text-foreground")}>{v.label}</p>
                      {isSelected && (
                        <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary shadow-sm">
                          <Check className="h-3 w-3 text-primary-foreground stroke-[3]" />
                        </div>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground line-clamp-2">{v.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-6 rounded-xl border border-dashed border-border bg-surface-raised py-12 text-center">
            <Wand2 className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="mt-2 text-sm text-muted-foreground">Chưa có biến thể nào. Bấm "Tạo các biến thể có kiểm soát" để bắt đầu.</p>
          </div>
        )}
      </div>
    </div>
  );
}

const settingsLabels: Record<string, string> = {
  hookType: 'Kiểu móc câu',
  pacing: 'Nhịp dựng',
  proofPosition: 'Vị trí bằng chứng',
  textOverlay: 'Text overlay',
  creatorAngle: 'Góc quay creator',
  ctaTone: 'Sắc thái CTA',
};
