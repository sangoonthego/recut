import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sliders,
  Info,
  Check,
  CheckCircle2,
  Sparkles,
  Shield,
  Star,
  Smile,
  Heart,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  demoProductDnaSummary,
  type CreativeSettings,
} from '@/data/demoGeneration';
import { useReCutStore } from '@/store/useReCutStore';

// Platform icons
function TikTokIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M19.589 6.686a4.793 4.793 0 0 1-3.77-4.245V2h-3.445v13.672a2.896 2.896 0 0 1-2.887 2.887 2.896 2.896 0 0 1-2.887-2.887 2.896 2.896 0 0 1 2.887-2.887c.294 0 .573.045.836.126V9.421a6.347 6.347 0 0 0-.836-.056A6.34 6.34 0 0 0 3.14 15.704a6.34 6.34 0 0 0 6.347 6.348 6.34 6.34 0 0 0 6.347-6.348V8.307a8.212 8.212 0 0 0 4.755 1.503v-3.124h-1z" />
    </svg>
  );
}

function MetaReelsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="2" width="20" height="20" rx="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  );
}

function YouTubeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  );
}

const TONE_OPTIONS: Array<CreativeSettings['tone']> = [
  'Chuyên nghiệp',
  'Luxury',
  'Thân thiện',
  'Clinical',
  'Năng động',
  'Tối giản',
];

const DURATION_OPTIONS: Array<CreativeSettings['duration']> = ['15s', '30s', '45s'];
const FORMAT_OPTIONS: Array<CreativeSettings['format']> = ['9:16', '1:1', '16:9'];
const OBJECTIVE_OPTIONS: Array<CreativeSettings['objective']> = ['Chuyển đổi', 'Nhận biết', 'Click'];

export function CreativeSettingsPage() {
  const navigate = useNavigate();
  const setProjectMode = useReCutStore((state) => state.setProjectMode);
  const setCurrentStep = useReCutStore((state) => state.setCurrentStep);
  const creativeSettings = useReCutStore((state) => state.creativeSettings);
  const setCreativeSettings = useReCutStore((state) => state.setCreativeSettings);

  // Set mode to generation & step 3
  useEffect(() => {
    setProjectMode('Generation');
    setCurrentStep(3);
  }, [setProjectMode, setCurrentStep]);

  const [settings, setSettings] = useState<CreativeSettings>(creativeSettings);

  const handleUpdateSetting = <K extends keyof CreativeSettings>(key: K, val: CreativeSettings[K]) => {
    const updated = { ...settings, [key]: val };
    setSettings(updated);
    setCreativeSettings({ [key]: val });
  };

  const handleContinue = () => {
    setCreativeSettings(settings);
    toast.success('Chuyển sang bước 4: Chọn góc nội dung');
    navigate('/app/projects/demo/angles');
  };

  return (
    <div className="min-h-screen bg-transparent pb-16">
      <div className="mx-auto max-w-[1140px] px-4 pt-4 sm:px-6 lg:px-10">

        {/* Stage Eyebrow & Title Area */}
        <div className="pb-5">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground bg-surface-raised px-3 py-1 rounded-full border border-border">
            Bước 3 / 7 · Generation
          </span>
          <h1 className="mt-2 text-2xl font-bold text-foreground sm:text-3xl">
            Thiết lập creative
          </h1>
          <p className="mt-1 text-sm text-muted-foreground max-w-2xl">
            Chọn tone, thời lượng và đầu ra phù hợp trước khi ReCut xây góc nội dung.
          </p>
        </div>

        {/* 2-Column Main Workspace */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">

          {/* ======================================================== */}
          {/* LEFT COLUMN (lg:col-span-7): Cấu hình creative          */}
          {/* ======================================================== */}
          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <div className="flex items-center gap-2 pb-4 border-b border-border/80">
                <Sliders className="h-5 w-5 text-foreground" />
                <h2 className="text-base font-bold text-foreground">Cấu hình creative</h2>
              </div>

              <div className="space-y-4 pt-4">

                {/* 1. Tone giọng & Ngôn ngữ */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  {/* Tone giọng (col-span-7) */}
                  <div className="md:col-span-7">
                    <div className="flex items-center gap-1.5 mb-2.5">
                      <label className="text-xs font-bold text-foreground">Tone giọng</label>
                      <Info className="h-3.5 w-3.5 text-muted-foreground/60" />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {TONE_OPTIONS.map((tone) => {
                        const isSelected = settings.tone === tone;
                        return (
                          <button
                            key={tone}
                            type="button"
                            onClick={() => handleUpdateSetting('tone', tone)}
                            className={cn(
                              'relative flex h-11 items-center justify-center rounded-xl border text-xs font-semibold transition-all',
                              isSelected
                                ? 'border-2 border-border-selected bg-surface-selected text-foreground shadow-xs font-bold'
                                : 'border-border bg-surface text-foreground-secondary hover:border-border-strong hover:bg-surface-interactive hover:text-foreground'
                            )}
                          >
                            {tone}
                            {isSelected && (
                              <div className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Ngôn ngữ & Thời lượng (col-span-5) */}
                  <div className="md:col-span-5 space-y-4">
                    {/* Ngôn ngữ */}
                    <div>
                      <div className="flex items-center gap-1.5 mb-2.5">
                        <label className="text-xs font-bold text-foreground">Ngôn ngữ</label>
                        <Info className="h-3.5 w-3.5 text-muted-foreground/60" />
                      </div>
                      <div className="relative">
                        <div className="flex h-11 w-full items-center justify-between rounded-xl border border-border bg-surface px-3.5 text-xs font-semibold text-foreground shadow-sm">
                          <div className="flex items-center gap-2">
                            <span className="flex h-4 w-5 items-center justify-center rounded text-sm">🇻🇳</span>
                            <span>{settings.language}</span>
                          </div>
                          <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        </div>
                      </div>
                    </div>

                    {/* Thời lượng video */}
                    <div>
                      <div className="flex items-center gap-1.5 mb-2.5">
                        <label className="text-xs font-bold text-foreground">Thời lượng video</label>
                        <Info className="h-3.5 w-3.5 text-muted-foreground/60" />
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {DURATION_OPTIONS.map((dur) => {
                          const isSelected = settings.duration === dur;
                          return (
                            <button
                              key={dur}
                              type="button"
                              onClick={() => handleUpdateSetting('duration', dur)}
                              className={cn(
                                'relative flex h-11 items-center justify-center rounded-xl border text-xs font-semibold transition-all',
                                isSelected
                                  ? 'border-2 border-border-selected bg-surface-selected text-foreground shadow-xs font-bold'
                                  : 'border-border bg-surface text-foreground-secondary hover:border-border-strong hover:bg-surface-interactive hover:text-foreground'
                              )}
                            >
                              {dur}
                              {isSelected && (
                                <div className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. Định dạng & Mục tiêu */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  {/* Định dạng */}
                  <div>
                    <div className="flex items-center gap-1.5 mb-2.5">
                      <label className="text-xs font-bold text-foreground">Định dạng</label>
                      <Info className="h-3.5 w-3.5 text-muted-foreground/60" />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {FORMAT_OPTIONS.map((fmt) => {
                        const isSelected = settings.format === fmt;
                        return (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => handleUpdateSetting('format', fmt)}
                            className={cn(
                              'relative flex h-11 items-center justify-center rounded-xl border text-xs font-semibold transition-all',
                              isSelected
                                ? 'border-2 border-border-selected bg-surface-selected text-foreground shadow-xs font-bold'
                                : 'border-border bg-surface text-foreground-secondary hover:border-border-strong hover:bg-surface-interactive hover:text-foreground'
                            )}
                          >
                            {fmt}
                            {isSelected && (
                              <div className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Mục tiêu */}
                  <div>
                    <div className="flex items-center gap-1.5 mb-2.5">
                      <label className="text-xs font-bold text-foreground">Mục tiêu</label>
                      <Info className="h-3.5 w-3.5 text-muted-foreground/60" />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {OBJECTIVE_OPTIONS.map((obj) => {
                        const isSelected = settings.objective === obj;
                        return (
                          <button
                            key={obj}
                            type="button"
                            onClick={() => handleUpdateSetting('objective', obj)}
                            className={cn(
                              'relative flex h-11 items-center justify-center rounded-xl border text-xs font-semibold transition-all',
                              isSelected
                                ? 'border-2 border-border-selected bg-surface-selected text-foreground shadow-xs font-bold'
                                : 'border-border bg-surface text-foreground-secondary hover:border-border-strong hover:bg-surface-interactive hover:text-foreground'
                            )}
                          >
                            {obj}
                            {isSelected && (
                              <div className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 3. Nền tảng */}
                <div className="pt-1">
                  <div className="flex items-center gap-1.5 mb-2.5">
                    <label className="text-xs font-bold text-foreground">Nền tảng</label>
                    <Info className="h-3.5 w-3.5 text-muted-foreground/60" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {/* TikTok */}
                    <button
                      type="button"
                      onClick={() => handleUpdateSetting('platform', 'TikTok')}
                      className={cn(
                        'relative flex h-13 items-center justify-center gap-2.5 rounded-xl border font-semibold transition-all py-3',
                        settings.platform === 'TikTok'
                          ? 'border-2 border-border-selected bg-surface-selected text-foreground shadow-xs font-bold'
                          : 'border-border bg-surface text-foreground-secondary hover:border-border-strong hover:bg-surface-interactive hover:text-foreground'
                      )}
                    >
                      <TikTokIcon className="h-5 w-5 text-foreground" />
                      <span className="text-xs font-bold">TikTok</span>
                      {settings.platform === 'TikTok' && (
                        <div className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </div>
                      )}
                    </button>

                    {/* Meta Reels */}
                    <button
                      type="button"
                      onClick={() => handleUpdateSetting('platform', 'Meta Reels')}
                      className={cn(
                        'relative flex h-13 items-center justify-center gap-2.5 rounded-xl border font-semibold transition-all py-3',
                        settings.platform === 'Meta Reels'
                          ? 'border-2 border-border-selected bg-surface-selected text-foreground shadow-xs font-bold'
                          : 'border-border bg-surface text-foreground-secondary hover:border-border-strong hover:bg-surface-interactive hover:text-foreground'
                      )}
                    >
                      <MetaReelsIcon className="h-5 w-5 text-foreground" />
                      <span className="text-xs font-bold">Meta Reels</span>
                      {settings.platform === 'Meta Reels' && (
                        <div className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </div>
                      )}
                    </button>

                    {/* YouTube Shorts */}
                    <button
                      type="button"
                      onClick={() => handleUpdateSetting('platform', 'YouTube Shorts')}
                      className={cn(
                        'relative flex h-13 items-center justify-center gap-2.5 rounded-xl border font-semibold transition-all py-3',
                        settings.platform === 'YouTube Shorts'
                          ? 'border-2 border-border-selected bg-surface-selected text-foreground shadow-xs font-bold'
                          : 'border-border bg-surface text-foreground-secondary hover:border-border-strong hover:bg-surface-interactive hover:text-foreground'
                      )}
                    >
                      <YouTubeIcon className="h-5 w-5 text-foreground" />
                      <span className="text-xs font-bold">YouTube Shorts</span>
                      {settings.platform === 'YouTube Shorts' && (
                        <div className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </div>
                      )}
                    </button>
                  </div>
                </div>

              </div>
            </div>
          </div>

          {/* ======================================================== */}
          {/* RIGHT COLUMN (lg:col-span-5): Tóm tắt insight sản phẩm  */}
          {/* ======================================================== */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <div className="flex items-center justify-between pb-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  <h2 className="text-base font-bold text-ink">Tóm tắt insight sản phẩm</h2>
                </div>
                <span className="rounded-md bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-muted-foreground border border-border">
                  Powered by Product DNA
                </span>
              </div>

              {/* Product Preview Box */}
              <div className="flex items-center gap-3.5 rounded-xl bg-surface-alt/60 p-3 mb-4 border border-border/60">
                <div className="h-14 w-14 overflow-hidden rounded-xl bg-surface-raised border border-border shrink-0">
                  <img
                    src={demoProductDnaSummary.image}
                    alt={demoProductDnaSummary.productName}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-ink">{demoProductDnaSummary.productName}</h3>
                  <p className="text-sm font-bold text-ink mt-0.5">{demoProductDnaSummary.price}</p>
                </div>
              </div>

              {/* 4 Insight Rows */}
              <div className="space-y-2">
                {/* Benefit chính */}
                <div className="flex items-center gap-2.5 rounded-xl bg-surface-raised border border-border p-2.5 text-xs">
                  <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-surface-elevated text-primary shrink-0">
                    <Shield className="h-3.5 w-3.5" />
                  </div>
                  <div className="flex flex-1 items-center justify-between">
                    <span className="text-muted-foreground font-medium">Benefit chính:</span>
                    <span className="font-semibold text-ink">{demoProductDnaSummary.benefit}</span>
                  </div>
                </div>

                {/* Proof mạnh */}
                <div className="flex items-center gap-2.5 rounded-xl bg-surface-raised border border-border p-2.5 text-xs">
                  <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-surface-elevated text-primary shrink-0">
                    <Star className="h-3.5 w-3.5" />
                  </div>
                  <div className="flex flex-1 items-center justify-between">
                    <span className="text-muted-foreground font-medium">Proof mạnh:</span>
                    <span className="font-semibold text-ink">{demoProductDnaSummary.proof}</span>
                  </div>
                </div>

                {/* Tone gợi ý */}
                <div className="flex items-center gap-2.5 rounded-xl bg-surface-raised border border-border p-2.5 text-xs">
                  <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-surface-elevated text-primary shrink-0">
                    <Smile className="h-3.5 w-3.5" />
                  </div>
                  <div className="flex flex-1 items-center justify-between">
                    <span className="text-muted-foreground font-medium">Tone gợi ý:</span>
                    <span className="font-semibold text-ink">{demoProductDnaSummary.suggestedTone}</span>
                  </div>
                </div>

                {/* Audience cue */}
                <div className="flex items-center gap-2.5 rounded-xl bg-surface-raised border border-border p-2.5 text-xs">
                  <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-surface-elevated text-primary shrink-0">
                    <Heart className="h-3.5 w-3.5" />
                  </div>
                  <div className="flex flex-1 items-center justify-between">
                    <span className="text-muted-foreground font-medium">Audience cue:</span>
                    <span className="font-semibold text-ink">{demoProductDnaSummary.audienceCue}</span>
                  </div>
                </div>
              </div>

              {/* ReCut gợi ý */}
              <div className="mt-4 pt-4 border-t border-border/80">
                <div className="flex items-center gap-2 mb-2.5">
                  <Sparkles className="h-4 w-4 text-primary" />
                  <h4 className="text-xs font-bold text-ink">ReCut gợi ý</h4>
                </div>
                <div className="space-y-1.5 text-xs">
                  {demoProductDnaSummary.recutSuggestions.map((sug, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-ink/80 font-medium">
                      <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                      <span>{sug}</span>
                    </div>
                  ))}
                </div>
              </div>

            </div>
          </div>

        </div>

        {/* ======================================================== */}
        {/* BOTTOM ACTIONS (In-flow directly on the page canvas)    */}
        {/* ======================================================== */}
        <div className="mt-6 flex items-center justify-between">
          <Button
            variant="outline"
            onClick={() => navigate('/app/projects/demo/analyze')}
            className="h-10 gap-2 rounded-xl border-border bg-surface px-5 text-xs font-semibold text-ink shadow-sm hover:bg-surface-alt"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại
          </Button>

          <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Đã lưu 1 phút trước
          </div>

          <Button
            onClick={handleContinue}
            className="h-10 gap-2 rounded-xl bg-primary hover:bg-primary-hover active:bg-primary-active px-6 text-xs font-bold text-white shadow-md shadow-primary/20 cursor-pointer"
          >
            Tiếp tục đến Góc nội dung
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>

      </div>
    </div>
  );
}
