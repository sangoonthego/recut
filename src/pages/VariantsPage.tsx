import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Clock,
  Tag,
  Globe,
  Smartphone,
  Target,
  Check,
  CheckCircle2,
  Lock,
  ArrowLeft,
  ArrowRight,
  Play,
  Pause,
  Edit2,
  FileText,
  Gem,
  Plus,
  Volume2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  demoGenerationVariants,
  demoContentAngles,
  type GenerationVariant,
} from '@/data/demoGeneration';
import { useReCutStore } from '@/store/useReCutStore';

export function VariantsPage() {
  const navigate = useNavigate();
  const { projectId = 'demo' } = useParams();
  const isDemo = !projectId || projectId === 'demo';
  const setProjectMode = useReCutStore((state) => state.setProjectMode);
  const setCurrentStep = useReCutStore((state) => state.setCurrentStep);
  const creativeSettings = useReCutStore((state) => state.creativeSettings);
  const selectedContentAngle = useReCutStore((state) => state.selectedContentAngle);
  const selectedTestVariantIds = useReCutStore((state) => state.selectedTestVariantIds);
  const toggleTestVariantId = useReCutStore((state) => state.toggleTestVariantId);

  // Set mode to generation & step 6
  useEffect(() => {
    setProjectMode('Generation');
    setCurrentStep(6);
  }, [setProjectMode, setCurrentStep]);

  const activeAngle = demoContentAngles.find((a) => a.id === selectedContentAngle) || demoContentAngles[0];

  // Video preview player modal state
  const [activePreviewVariant, setActivePreviewVariant] = useState<GenerationVariant | null>(null);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [previewSeconds, setPreviewSeconds] = useState(0);
  const playerTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Advanced axis settings modal state
  const [isAxisModalOpen, setIsAxisModalOpen] = useState(false);

  // Handle play/pause in video preview modal
  const handleTogglePreviewPlay = () => {
    if (isPreviewPlaying) {
      if (playerTimerRef.current) clearInterval(playerTimerRef.current);
      setIsPreviewPlaying(false);
    } else {
      setIsPreviewPlaying(true);
      playerTimerRef.current = setInterval(() => {
        setPreviewSeconds((prev) => {
          if (prev >= 15) {
            if (playerTimerRef.current) clearInterval(playerTimerRef.current);
            setIsPreviewPlaying(false);
            return 0;
          }
          return prev + 1;
        });
      }, 1000);
    }
  };

  // Reset player when modal closes or opens
  useEffect(() => {
    if (!activePreviewVariant) {
      if (playerTimerRef.current) clearInterval(playerTimerRef.current);
      setIsPreviewPlaying(false);
      setPreviewSeconds(0);
    }
    return () => {
      if (playerTimerRef.current !== null) clearInterval(playerTimerRef.current);
      playerTimerRef.current = null;
    };
  }, [activePreviewVariant]);

  const handleToggleSelect = (variantId: string, variantTitle: string) => {
    const isCurrentlySelected = selectedTestVariantIds.includes(variantId);
    if (isCurrentlySelected && selectedTestVariantIds.length <= 1) {
      toast.warning('Bạn cần chọn ít nhất 1 biến thể để tiếp tục sang bước Test');
      return;
    }
    toggleTestVariantId(variantId);
    if (isCurrentlySelected) {
      toast.info(`Đã bỏ chọn biến thể ${variantTitle}`);
    } else {
      toast.success(`Đã chọn biến thể ${variantTitle} để test`);
    }
  };

  const handleContinue = () => {
    if (selectedTestVariantIds.length === 0) {
      toast.error('Vui lòng chọn ít nhất 1 biến thể để test');
      return;
    }
    toast.success(`Mở thử nghiệm demo (${selectedTestVariantIds.length} biến thể)`);
    navigate('/app/projects/demo/test');
  };

  const selectedCount = selectedTestVariantIds.length;

  return (
    <div className="min-h-screen bg-transparent pb-16">
      <div className="mx-auto max-w-5xl px-4 pt-4 sm:px-6 lg:px-8">

        {/* ======================================================== */}
        {/* TOP HEADER                                               */}
        {/* ======================================================== */}
        <div className="pb-3">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Bước 5 / 5 · Demo
          </span>
          <h1 className="mt-0.5 text-2xl font-bold text-foreground sm:text-3xl">
            So sánh biến thể
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground max-w-2xl">
            ReCut tạo các execution khác nhau từ cùng một kịch bản để bạn chọn trước khi test.
          </p>
        </div>

        {/* ======================================================== */}
        {/* CONTEXT CHIPS STRIP                                      */}
        {/* ======================================================== */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {/* Chip 1: Angle */}
          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-interactive px-2.5 py-1 text-xs font-medium text-foreground shadow-xs">
            <Tag className="h-3.5 w-3.5 text-muted-foreground" />
            <span>{activeAngle?.title || 'Proof-first Demo'}</span>
          </div>

          {/* Chip 2: Tone */}
          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-interactive px-2.5 py-1 text-xs font-medium text-foreground shadow-xs">
            <Gem className="h-3.5 w-3.5 text-muted-foreground" />
            <span>{creativeSettings.tone}</span>
          </div>

          {/* Chip 3: Duration */}
          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-interactive px-2.5 py-1 text-xs font-medium text-foreground shadow-xs">
            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
            <span>{creativeSettings.duration}</span>
          </div>

          {/* Chip 4: Language */}
          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-interactive px-2.5 py-1 text-xs font-medium text-foreground shadow-xs">
            <Globe className="h-3.5 w-3.5 text-muted-foreground" />
            <span>{creativeSettings.language}</span>
          </div>

          {/* Chip 5: Format */}
          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-interactive px-2.5 py-1 text-xs font-medium text-foreground shadow-xs">
            <Smartphone className="h-3.5 w-3.5 text-muted-foreground" />
            <span>{creativeSettings.format}</span>
          </div>

          {/* Chip 6: Objective */}
          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-interactive px-2.5 py-1 text-xs font-medium text-foreground shadow-xs">
            <Target className="h-3.5 w-3.5 text-muted-foreground" />
            <span>{creativeSettings.objective}</span>
          </div>
        </div>

        {/* ======================================================== */}
        {/* TWO CONFIGURATION / CONSTRAINT CARDS                     */}
        {/* ======================================================== */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">

          {/* Card 1 (Left): Biến đang thử nghiệm */}
          <div className="rounded-2xl border border-border bg-surface p-4 shadow-xs">
            <div className="flex items-center justify-between pb-2">
              <h3 className="text-xs font-bold text-foreground">Biến đang thử nghiệm</h3>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsAxisModalOpen(true)}
                className="h-7 gap-1.5 rounded-lg border-border text-[11px] font-semibold text-foreground hover:bg-surface-hover px-2.5"
              >
                <Edit2 className="h-3 w-3 text-muted-foreground" />
                Thay đổi
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground font-medium">Thay đổi duy nhất</span>
              <span className="rounded-md bg-surface-interactive border border-border px-2 py-0.5 text-xs font-semibold text-foreground">
                Hook execution
              </span>
            </div>

            <div className="mt-3 flex items-center gap-3 pt-2 border-t border-border text-xs">
              <div className="flex items-center gap-1.5">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-surface-raised border border-border text-[10px] font-bold text-foreground">
                  A
                </span>
                <span className="font-semibold text-foreground">Outcome Hook</span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-surface-raised border border-border text-[10px] font-bold text-foreground">
                  B
                </span>
                <span className="font-semibold text-foreground">Question Hook</span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-surface-raised border border-border text-[10px] font-bold text-foreground">
                  C
                </span>
                <span className="font-semibold text-foreground">Proof Preview</span>
              </div>
            </div>
          </div>

          {/* Card 2 (Right): Giữ nguyên (không thay đổi) */}
          <div className="rounded-2xl border border-border bg-surface p-4 shadow-xs">
            <h3 className="text-xs font-bold text-foreground mb-2">Giữ nguyên (không thay đổi)</h3>

            <div className="flex flex-wrap gap-2">
              <div className="flex items-center gap-1.5 rounded-lg bg-surface-interactive border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground">
                <Lock className="h-3 w-3 text-muted-foreground" />
                <span>Proof-first Demo</span>
              </div>

              <div className="flex items-center gap-1.5 rounded-lg bg-surface-interactive border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground">
                <Lock className="h-3 w-3 text-muted-foreground" />
                <span>Ceramide + review</span>
              </div>

              <div className="flex items-center gap-1.5 rounded-lg bg-surface-interactive border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground">
                <Lock className="h-3 w-3 text-muted-foreground" />
                <span>CTA mua ngay</span>
              </div>

              <div className="flex items-center gap-1.5 rounded-lg bg-surface-interactive border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground">
                <Lock className="h-3 w-3 text-muted-foreground" />
                <span>15s</span>
              </div>

              <div className="flex items-center gap-1.5 rounded-lg bg-surface-interactive border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground">
                <Lock className="h-3 w-3 text-muted-foreground" />
                <span>9:16</span>
              </div>
            </div>
          </div>

        </div>

        {/* ======================================================== */}
        {/* 3 MEDIA-FIRST VARIANT CARDS (A, B, C)                    */}
        {/* ======================================================== */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
          {demoGenerationVariants.map((variant) => {
            const isSelected = selectedTestVariantIds.includes(variant.id);

            return (
              <div
                key={variant.id}
                className={cn(
                  'flex flex-col rounded-2xl border p-4 shadow-sm transition-all',
                  isSelected
                    ? 'bg-surface-selected border-border-selected ring-1 ring-border-selected'
                    : 'bg-surface border-border opacity-90 hover:opacity-100 hover:border-border-strong'
                )}
              >
                {/* Top Section: Split into 9:16 Preview + Info */}
                <div className="grid grid-cols-12 gap-3 pb-3">

                  {/* Left (col-span-5): 9:16 Video Player Box */}
                  <div className="col-span-5 relative aspect-[9/16] rounded-xl overflow-hidden bg-black border border-border shadow-xs group">
                    <img
                      src={variant.thumbnailSrc}
                      alt={variant.title}
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />

                    {/* Dark gradient overlay for text readability */}
                    <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/70" />

                    {/* Top-left Badge */}
                    <div className="absolute top-2 left-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded-md text-[11px] font-bold text-white bg-black/70 border border-white/20 shadow-sm">
                        {variant.letter}
                      </span>
                    </div>

                    {/* On-screen bold overlay text */}
                    <div className="absolute top-8 left-2 right-2">
                      <p className="text-[10px] sm:text-[11px] font-black text-white uppercase leading-tight drop-shadow-md">
                        {variant.onScreenText}
                      </p>
                    </div>

                    {/* Center Play Button */}
                    <button
                      type="button"
                      onClick={() => setActivePreviewVariant(variant)}
                      className="absolute inset-0 m-auto flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs shadow-md group-hover:scale-110 group-hover:bg-primary transition-all"
                      title="Xem video preview"
                    >
                      <Play className="h-4 w-4 fill-current ml-0.5" />
                    </button>

                    {/* Bottom Progress Bar */}
                    <div className="absolute bottom-2 left-2 right-2">
                      <div className="flex items-center justify-between text-[9px] font-bold text-white/90 mb-1 drop-shadow-xs">
                        <span>0:00 / 0:15</span>
                      </div>
                      <div className="h-1 w-full rounded-full bg-white/30 overflow-hidden">
                        <div className="h-full w-1/4 bg-white rounded-full" />
                      </div>
                    </div>
                  </div>

                  {/* Right (col-span-7): Details */}
                  <div className="col-span-7 flex flex-col justify-between">
                    <div>
                      {/* Title & Tag */}
                      <div className="flex items-start gap-1.5">
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-[10px] font-bold bg-surface-interactive border border-border text-foreground mt-0.5">
                          {variant.letter}
                        </span>
                        <div>
                          <h4 className={cn("text-xs font-bold leading-snug", isSelected ? "text-foreground font-bold" : "text-foreground")}>
                            {variant.title}
                          </h4>
                          <span className="text-[10px] font-medium text-muted-foreground">
                            {variant.tag}
                          </span>
                        </div>
                      </div>

                      {/* Thay đổi */}
                      <div className="mt-2 text-[11px]">
                        <span className="font-bold text-foreground">Thay đổi</span>
                        <p className="text-muted-foreground mt-0.5 font-medium leading-tight">
                          {variant.changeDescription}
                        </p>
                      </div>

                      {/* Spoken Quote Box */}
                      <div className="mt-2 rounded-xl bg-surface-raised border border-border p-2 text-[11px] font-medium text-foreground leading-relaxed">
                        <span className="text-muted-foreground font-bold text-sm leading-none mr-1">“</span>
                        {variant.voiceoverQuote}
                        <span className="text-muted-foreground font-bold text-sm leading-none ml-1">”</span>
                      </div>
                    </div>

                    {/* Locked items */}
                    <div className="mt-2 pt-2 border-t border-border space-y-1 text-[10px] text-muted-foreground font-medium">
                      <div className="flex items-center gap-1.5">
                        <FileText className="h-3 w-3 text-muted-foreground" />
                        <span>Kịch bản: Giống nhau</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Target className="h-3 w-3 text-muted-foreground" />
                        <span>Góc nội dung: Giống nhau</span>
                      </div>
                    </div>
                  </div>

                </div>

                {/* Bottom: Selection Button */}
                <div className="mt-auto pt-2 border-t border-border">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleToggleSelect(variant.id, variant.title)}
                    className={cn(
                      'w-full h-9 rounded-xl text-xs font-semibold transition-all',
                      isSelected
                        ? 'border-border-selected bg-surface-selected text-foreground hover:bg-surface-hover font-bold'
                        : 'border-border bg-surface text-muted-foreground hover:bg-surface-hover hover:text-foreground'
                    )}
                  >
                    {isSelected ? (
                      <div className="flex items-center justify-center gap-1.5">
                        <Check className="h-3.5 w-3.5 stroke-[3] text-primary" />
                        <span>Đã chọn để test</span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-1.5 text-muted-foreground">
                        <Plus className="h-3.5 w-3.5" />
                        <span>Chọn để test</span>
                      </div>
                    )}
                  </Button>
                </div>

              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-2">
          <Button
            variant="outline"
            onClick={() => navigate(isDemo ? '/app/projects/demo/script' : `/app/projects/${projectId}/script`)}
            className="h-10 gap-2 rounded-xl border-border bg-surface px-5 text-xs font-semibold text-foreground shadow-sm hover:bg-surface-hover"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại
          </Button>

          <div className="flex items-center gap-1.5 text-xs text-emerald-500 font-medium">
            <CheckCircle2 className="h-4 w-4" />
            <span>Đã lưu 1 phút trước</span>
          </div>

          <Button
            onClick={handleContinue}
            className="h-10 gap-2 rounded-xl bg-primary hover:bg-primary/90 px-6 text-xs font-bold text-primary-foreground shadow-md shadow-primary/20 transition-all active:scale-95 cursor-pointer"
          >
            Tiếp tục với {selectedCount} biến thể
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>

      </div>

      {/* ======================================================== */}
      {/* MODAL 1: VIDEO PREVIEW MODAL                             */}
      {/* ======================================================== */}
      <Dialog open={activePreviewVariant !== null} onOpenChange={(open) => !open && setActivePreviewVariant(null)}>
        <DialogContent className="sm:max-w-md bg-surface border-border rounded-2xl p-5">
          {activePreviewVariant && (
            <div>
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded bg-surface-interactive border border-border text-foreground text-xs font-bold">
                    {activePreviewVariant.letter}
                  </span>
                  <DialogTitle className="text-base font-bold text-foreground">
                    {activePreviewVariant.title} · Xem trước
                  </DialogTitle>
                </div>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Mô phỏng video 15s với hook mở đầu thay đổi (0–3s) và phần thân 3–15s giữ nguyên.
                </DialogDescription>
              </DialogHeader>

              <div className="mt-4 relative aspect-[9/16] w-full max-w-[260px] mx-auto rounded-2xl overflow-hidden bg-black shadow-lg border border-border">
                <img
                  src={activePreviewVariant.thumbnailSrc}
                  alt={activePreviewVariant.title}
                  className="h-full w-full object-cover"
                />

                <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/80" />

                {/* Opening Overlay Text */}
                <div className="absolute top-6 left-4 right-4">
                  <span className="rounded bg-surface-interactive border border-border text-foreground text-[10px] font-semibold px-1.5 py-0.5 uppercase">
                    {previewSeconds <= 3 ? '0–3s Hook' : '3–15s Body'}
                  </span>
                  <p className="mt-1.5 text-xs font-black text-white uppercase leading-tight drop-shadow-md">
                    {previewSeconds <= 3 ? activePreviewVariant.onScreenText : 'NUVIA CERAMIDE BARRIER CREAM · 60H LOCK'}
                  </p>
                </div>

                {/* Spoken Voice Subtitle Box */}
                <div className="absolute bottom-12 left-3 right-3 rounded-xl bg-black/70 backdrop-blur-xs p-2.5 border border-white/10 text-white">
                  <div className="flex items-center gap-1 text-[10px] text-muted-foreground font-bold mb-0.5">
                    <Volume2 className="h-3 w-3" />
                    <span>Lời thoại Voice-over:</span>
                  </div>
                  <p className="text-xs font-medium leading-snug">
                    {previewSeconds <= 3 ? `“${activePreviewVariant.voiceoverQuote}”` : '“Chất kem mịn, thấm nhanh, dễ tán và không bí da. Phù hợp dùng mỗi ngày.”'}
                  </p>
                </div>

                {/* Player Play Button */}
                <button
                  type="button"
                  onClick={handleTogglePreviewPlay}
                  className="absolute inset-0 m-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary hover:bg-primary/90 text-primary-foreground shadow-xl hover:scale-105 transition-all"
                >
                  {isPreviewPlaying ? (
                    <Pause className="h-5 w-5 fill-current" />
                  ) : (
                    <Play className="h-5 w-5 fill-current ml-0.5" />
                  )}
                </button>

                {/* Bottom Timeline */}
                <div className="absolute bottom-3 left-3 right-3">
                  <div className="flex justify-between text-[10px] font-bold text-white/90 mb-1">
                    <span>00:{String(previewSeconds).padStart(2, '0')}</span>
                    <span>00:15</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/20 overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-300"
                      style={{ width: `${(previewSeconds / 15) * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              <DialogFooter className="mt-4">
                <Button
                  onClick={() => setActivePreviewVariant(null)}
                  className="w-full rounded-xl bg-surface-interactive text-foreground hover:bg-surface-hover border border-border text-xs font-semibold"
                >
                  Đóng
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 2: THAY ĐỔI BIẾN THỬ NGHIỆM MODAL                  */}
      {/* ======================================================== */}
      <Dialog open={isAxisModalOpen} onOpenChange={setIsAxisModalOpen}>
        <DialogContent className="sm:max-w-md bg-surface border-border rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground">
              Thiết lập trục biến thể (Variation Axis)
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              ReCut áp dụng nguyên tắc kiểm soát 1 biến duy nhất để đảm bảo kết quả thử nghiệm đáng tin cậy.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="rounded-xl border-2 border-border-selected bg-surface-selected p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-foreground">Hook execution (Khuyên dùng)</span>
                <span className="rounded bg-surface-interactive border border-border text-foreground px-1.5 py-0.5 text-[10px] font-bold">Mặc định</span>
              </div>
              <p className="mt-1 text-muted-foreground leading-relaxed text-[11px]">
                Chỉ thay đổi cách mở đầu 0–3s (Voice, overlay text & visual mở đầu). Phần thân 3–15s giữ nguyên 100%.
              </p>
            </div>

            <div className="rounded-xl border border-border bg-surface-raised p-3.5 opacity-60">
              <div className="flex items-center justify-between">
                <span className="font-bold text-foreground">CTA & Offer variation</span>
                <span className="text-[10px] text-muted-foreground">Sắp ra mắt</span>
              </div>
              <p className="mt-1 text-muted-foreground leading-relaxed text-[11px]">
                Giữ nguyên hook và thân kịch bản, chỉ thử nghiệm các lời kêu gọi hành động khác nhau ở 11–15s.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button
              onClick={() => setIsAxisModalOpen(false)}
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-xs font-bold shadow-md shadow-primary/20"
            >
              Giữ cấu hình Hook execution
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
