import { useState, useEffect } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  ChevronDown,
  TrendingUp,
  Sparkles,
} from 'lucide-react';

export function HeroVisualShowcase() {
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [progressSec, setProgressSec] = useState(24);
  const totalSec = 58;

  // Gentle time counter progression when playing
  useEffect(() => {
    if (!isPlaying) return;
    const interval = setInterval(() => {
      setProgressSec((prev) => (prev >= totalSec ? 0 : prev + 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [isPlaying]);

  const formatTime = (s: number) => {
    const secs = s % 60;
    return `00:${secs < 10 ? '0' : ''}${secs}`;
  };

  const progressPercent = (progressSec / totalSec) * 100;

  return (
    <div className="relative flex justify-start">
      {/* Soft Burgundy Ambient Light Accents */}
      <div className="pointer-events-none absolute -top-10 -right-10 h-56 w-56 rounded-full bg-burgundy-100/35 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-10 right-16 h-52 w-52 rounded-full bg-burgundy-100/40 blur-3xl" />

      {/* Main Internal Grid: Height-Aware Media + Side Rail */}
      <div className="relative grid grid-cols-1 md:grid-cols-[auto_minmax(270px,295px)] gap-3.5 lg:gap-4 items-start max-w-full">

        {/* ======================================================== */}
        {/* 1. MAIN MEDIA CARD (Height-Aware 4:5 Aspect Ratio)       */}
        {/* ======================================================== */}
        <div className="hero-main-media relative rounded-[22px] sm:rounded-[26px] overflow-hidden border border-stone-200/80 bg-stone-100 shadow-xl shadow-stone-900/6 flex flex-col justify-between group shrink-0 self-start">

          {/* Background Image: Skincare Model cropped in 4:5 frame */}
          <div className="absolute inset-0 z-0">
            <img
              src="/images/hero/hero-skincare-model.jpg"
              alt="Skincare creator applying serum"
              className="h-full w-full object-cover object-center transition-transform duration-700 group-hover:scale-[1.015]"
            />
            {/* Subtle warm ambient vignette */}
            <div className="absolute inset-0 bg-gradient-to-b from-stone-950/20 via-transparent to-stone-950/75 pointer-events-none" />
          </div>

          {/* Top Badges: Creator tag + Single Subtle ReCut Intelligence Glass Chip */}
          <div className="relative z-10 p-3 sm:p-3.5 flex flex-col items-start gap-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[10.5px] font-medium text-stone-900 shadow-md backdrop-blur-md border border-stone-200/50">
              <span className="h-1.5 w-1.5 rounded-full bg-burgundy-600 animate-pulse" />
              <span>Nội dung từ nhà sáng tạo</span>
            </div>

            {/* Subtle Intelligence Glass Overlay */}
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.85] backdrop-blur-[16px] px-2.5 py-0.5 text-[10px] font-medium text-stone-800 shadow-xs border border-white/60">
              <span className="text-burgundy-600 font-semibold">✦ Hook detected</span>
              <span className="text-stone-300">·</span>
              <span className="text-stone-600 font-mono text-[9.5px]">15s</span>
            </div>
          </div>

          {/* Cursive Handwriting Script */}
          <div className="relative z-10 px-4 pt-2 my-auto select-none pointer-events-none">
            <div className="transform -rotate-6 max-w-[190px]">
              <p className="font-script text-xl sm:text-2xl text-stone-800/90 font-bold leading-tight drop-shadow-[0_1px_2px_rgba(255,255,255,0.8)]">
                Làn da đẹp
                <br />
                là một hành trình
              </p>
              <span className="block text-lg text-stone-800 font-script ml-8">♡</span>
            </div>
          </div>

          {/* Bottom Player Overlay Bar */}
          <div className="relative z-10 p-3.5 sm:p-4 bg-gradient-to-t from-black/85 via-black/50 to-transparent pt-6 text-white space-y-2">
            {/* Scrub line */}
            <div
              className="relative h-1 w-full bg-white/30 rounded-full cursor-pointer overflow-visible"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const clickX = e.clientX - rect.left;
                const ratio = Math.max(0, Math.min(1, clickX / rect.width));
                setProgressSec(Math.round(ratio * totalSec));
              }}
            >
              <div
                className="h-full bg-burgundy-500 rounded-full transition-all duration-200 relative"
                style={{ width: `${progressPercent}%` }}
              >
                <span className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 h-2.5 w-2.5 bg-white rounded-full shadow-md" />
              </div>
            </div>

            {/* Play Controls Row */}
            <div className="flex items-center justify-between text-xs text-white/90">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPlaying(!isPlaying)}
                  className="h-6 w-6 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur-sm flex items-center justify-center transition-colors text-white"
                  aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
                >
                  {isPlaying ? (
                    <Pause className="h-3 w-3 fill-current" />
                  ) : (
                    <Play className="h-3 w-3 fill-current ml-0.5" />
                  )}
                </button>
                <span className="font-mono text-[10.5px] tracking-wider text-white/85">
                  {formatTime(progressSec)} / 00:58
                </span>
              </div>

              <div className="flex items-center gap-2 text-white/80">
                <button
                  type="button"
                  onClick={() => setIsMuted(!isMuted)}
                  className="hover:text-white transition-colors"
                  aria-label={isMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
                >
                  {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  className="hover:text-white transition-colors"
                  aria-label="Toàn màn hình"
                >
                  <Maximize2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 2. SIDE RAIL: METRICS + TESTIMONIAL + JAR PEDESTAL       */}
        {/* ======================================================== */}
        <div
          className="flex flex-col w-full max-w-[295px]"
          style={{ gap: 'var(--hero-rail-gap, 11px)' }}
        >

          {/* A. CONTENT PERFORMANCE METRIC CARD (translateY(0)) */}
          <div
            className="rounded-[20px] border border-stone-200/80 bg-white/95 shadow-lg shadow-stone-900/4 backdrop-blur-md hover:shadow-xl hover:border-burgundy-100 transition-all flex flex-col justify-between translate-y-0"
            style={{
              height: 'var(--hero-card-perf-h, 138px)',
              padding: 'var(--hero-card-padding, 15px)',
            }}
          >
            {/* Card Header (Borderline removed) */}
            <div className="flex items-center justify-between pb-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[12px] sm:text-[12.5px] font-semibold text-stone-900">
                  Hiệu suất nội dung
                </span>
                <span className="text-[9px] text-stone-400 font-medium">(Minh họa)</span>
              </div>
              <div className="h-[24px] inline-flex items-center gap-1 rounded-md bg-stone-100/80 px-2 text-[10px] font-medium text-stone-600">
                <span>30 ngày</span>
                <ChevronDown className="h-2.5 w-2.5 text-stone-400" />
              </div>
            </div>

            {/* Metric Body: Left = +278% & Chart, Right = Stats (No internal borderlines) */}
            <div className="grid grid-cols-[1.1fr_0.9fr] gap-2.5 items-end pt-0.5">
              {/* Left Column */}
              <div className="space-y-1">
                <div className="flex items-center gap-1 text-burgundy-600 font-serif font-bold text-[30px] sm:text-[34px] tracking-tight leading-none">
                  <span>+278%</span>
                  <TrendingUp className="h-4 w-4 text-burgundy-600 stroke-[2.5]" />
                </div>
                {/* 7-bar growth visual in Burgundy tonal scale */}
                <div className="flex items-end gap-1 h-8 sm:h-9 pt-1">
                  <span className="w-2 bg-burgundy-200/80 rounded-t-sm h-[30%]" />
                  <span className="w-2 bg-burgundy-200 rounded-t-sm h-[42%]" />
                  <span className="w-2 bg-burgundy-300 rounded-t-sm h-[55%]" />
                  <span className="w-2 bg-burgundy-300 rounded-t-sm h-[68%]" />
                  <span className="w-2 bg-burgundy-400 rounded-t-sm h-[80%]" />
                  <span className="w-2 bg-burgundy-500 rounded-t-sm h-[90%]" />
                  <span className="w-2 bg-burgundy-600 rounded-t-sm h-[100%]" />
                </div>
              </div>

              {/* Right Column: Breakdown numbers without vertical borderline */}
              <div className="space-y-1 sm:space-y-1.5 pl-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-stone-400 font-normal text-[9.5px] sm:text-[10px] whitespace-nowrap">Lượt xem</span>
                  <span className="font-bold text-stone-900 font-mono text-[13px] sm:text-[13.5px] tabular-nums">12.4M</span>
                </div>
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-stone-400 font-normal text-[9.5px] sm:text-[10px] whitespace-nowrap">Tương tác</span>
                  <span className="font-bold text-stone-900 font-mono text-[13px] sm:text-[13.5px] tabular-nums">324K</span>
                </div>
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-stone-400 font-normal text-[9.5px] sm:text-[10px] leading-tight">Tỷ lệ chuyển đổi</span>
                  <span className="font-bold text-burgundy-600 font-mono text-[13px] sm:text-[13.5px] tabular-nums">6.8%</span>
                </div>
              </div>
            </div>
          </div>

          {/* B. TESTIMONIAL / QUOTE CARD (translateY(6px)) */}
          <div
            className="rounded-[20px] border border-stone-200/80 bg-white/95 shadow-lg shadow-stone-900/4 backdrop-blur-md relative hover:shadow-xl transition-all flex flex-col justify-between translate-y-[6px]"
            style={{
              height: 'var(--hero-card-quote-h, 128px)',
              padding: 'var(--hero-card-padding, 15px)',
            }}
          >
            <div className="flex items-start gap-2">
              {/* Burgundy Serif Quote Mark */}
              <span className="font-serif text-2xl leading-none text-burgundy-600 font-bold select-none shrink-0">
                “
              </span>
              <p className="font-serif text-[13.5px] sm:text-[14px] italic text-stone-800 leading-[1.25]">
                ReCut giúp chúng tôi tìm thấy những nội dung thật sự chạm đến cảm xúc khách hàng.
              </p>
            </div>
            <div className="pt-1.5 border-t border-stone-100/80 flex items-center justify-between">
              <div>
                <span className="text-[11.5px] font-bold text-stone-900">— Mai Anh</span>
                <span className="text-[10.5px] text-stone-500 ml-1">· Brand Lead, SK-II</span>
              </div>
              <span className="text-[9.5px] text-stone-400 font-medium italic">(Trải nghiệm demo)</span>
            </div>
          </div>

          {/* C. LUXURY PRODUCT JAR ON PEDESTAL (translateY(10px)) */}
          <div
            className="relative rounded-[20px] overflow-hidden border border-stone-200/80 bg-stone-100 shadow-lg shadow-stone-900/4 flex flex-col justify-between group translate-y-[10px]"
            style={{
              height: 'var(--hero-card-bottom-h, 132px)',
              padding: 'var(--hero-card-padding, 15px)',
            }}
          >
            {/* Background Image: Cream jar on stone pedestal with rose petals */}
            <div className="absolute inset-0 z-0">
              <img
                src="/images/hero/hero-cream-jar.jpg"
                alt="Luxury cosmetic cream jar on travertine pedestal"
                className="h-full w-full object-cover object-center transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-stone-950/80 via-stone-950/25 to-transparent pointer-events-none" />
            </div>

            {/* Clean Media-First Accent: Small Glass Chip Only */}
            <div className="relative z-10" />

            {/* Bottom Glass Pill Accent */}
            <div className="relative z-10 flex items-end justify-between">
              <span className="text-[8px] uppercase tracking-[0.2em] text-white/75 font-semibold drop-shadow-xs">
                BEAUTY CREATIVE
              </span>
              <div className="inline-flex items-center gap-1 rounded-full bg-white/90 backdrop-blur-md px-2.5 py-0.5 text-[9.5px] font-medium text-stone-900 shadow-sm border border-white/60">
                <Sparkles className="h-2.5 w-2.5 text-burgundy-600 fill-burgundy-600" />
                <span>Từ insight đến doanh số</span>
              </div>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
