import React, { useState, useRef, useCallback } from 'react';
import {
  Image as ImageIcon,
  Video,
  Headphones,
  Box,
  Share2,
  ChevronDown,
  Sparkles,
  ChevronsLeftRight,
} from 'lucide-react';

export interface ProductionCapability {
  id: string;
  label: string;
  icon: React.ElementType;
  description: string;
}

export const PRODUCTION_CAPABILITIES: ProductionCapability[] = [
  {
    id: 'image',
    label: 'Image',
    icon: ImageIcon,
    description:
      'Generate, edit, resize, upscale. Keep characters and brand consistent across every shot.',
  },
  {
    id: 'video',
    label: 'Video',
    icon: Video,
    description:
      'Direct shots, control pacing, and generate cinematic scenes with state-of-the-art video models.',
  },
  {
    id: 'audio',
    label: 'Audio',
    icon: Headphones,
    description:
      'Generate custom soundscapes, speech, and soundtracks synchronized with your footage.',
  },
  {
    id: '3d',
    label: '3D',
    icon: Box,
    description:
      'Turn images into 3D scenes and assets ready for interactive spatial production.',
  },
  {
    id: 'spaces',
    label: 'Spaces',
    icon: Share2,
    description:
      'Connect teams, models, and custom nodes in infinite collaborative production workflows.',
  },
];

export function MagnificProProduction() {
  const [activeCategory, setActiveCategory] = useState('image');
  const [sliderPos, setSliderPos] = useState(54);
  const [isDragging, setIsDragging] = useState(false);
  const [sharpness, setSharpness] = useState(65);
  const [grain, setGrain] = useState(38);
  const sliderContainerRef = useRef<HTMLDivElement>(null);

  // Comparison slider drag handling
  const handleMove = useCallback((clientX: number) => {
    if (!sliderContainerRef.current) return;
    const rect = sliderContainerRef.current.getBoundingClientRect();
    const x = clientX - rect.left;
    const pct = Math.max(5, Math.min(95, (x / rect.width) * 100));
    setSliderPos(pct);
  }, []);

  const handlePointerDown = (e: React.PointerEvent) => {
    setIsDragging(true);
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    handleMove(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    handleMove(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    setIsDragging(false);
    try {
      (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
    } catch {
      // Ignored
    }
  };

  return (
    <section
      id="pro-production"
      className="w-full bg-white px-4 sm:px-8 xl:px-12 pb-20 sm:pb-28 text-stone-900 border-t border-black/5"
    >
      {/* Dark Studio Production Container Card */}
      <div className="max-w-[1360px] mx-auto rounded-[24px] sm:rounded-[32px] bg-[#18181B] text-white p-6 sm:p-10 lg:p-12 overflow-hidden border border-white/10 shadow-2xl relative">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Left Column: Headings & Capabilities Navigation */}
          <div className="lg:col-span-4 flex flex-col justify-between h-full">
            <div>
              {/* Heading */}
              <h3 className="text-2xl sm:text-3xl lg:text-[32px] font-bold text-white tracking-tight leading-[1.2]">
                Pro-level production, end to end
              </h3>

              {/* Supporting description */}
              <p className="mt-3 sm:mt-4 text-sm sm:text-[15px] text-zinc-400 font-normal leading-relaxed max-w-md">
                Start with an idea. Direct the shots. Add sound. Explore variations.
                Explore workflows. Connect in Spaces. Your team, creating together.
              </p>

              {/* CTA Link */}
              <a
                href="#take-a-tour"
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-zinc-200 transition-colors group"
              >
                <span>Take a tour</span>
                <span className="text-[#FE2C55] transition-transform group-hover:translate-x-1">
                  →
                </span>
              </a>
            </div>

            {/* Capability Navigation Tabs */}
            {/* Desktop Vertical Stack / Mobile Horizontal Scroll */}
            <div className="mt-8 lg:mt-12">
              {/* Mobile Horizontal Scroll */}
              <div className="flex lg:hidden overflow-x-auto no-scrollbar gap-4 pb-3 border-b border-zinc-800">
                {PRODUCTION_CAPABILITIES.map((cap) => {
                  const Icon = cap.icon;
                  const isActive = cap.id === activeCategory;
                  return (
                    <button
                      key={cap.id}
                      type="button"
                      onClick={() => setActiveCategory(cap.id)}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg whitespace-nowrap text-sm font-medium transition-all ${
                        isActive
                          ? 'bg-white/15 text-white shadow-sm'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{cap.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Desktop Vertical List */}
              <div className="hidden lg:flex flex-col gap-6">
                {PRODUCTION_CAPABILITIES.map((cap) => {
                  const Icon = cap.icon;
                  const isActive = cap.id === activeCategory;
                  return (
                    <div
                      key={cap.id}
                      onClick={() => setActiveCategory(cap.id)}
                      className="cursor-pointer group transition-all"
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon
                          className={`w-5 h-5 transition-colors ${
                            isActive ? 'text-white' : 'text-zinc-500 group-hover:text-zinc-300'
                          }`}
                        />
                        <span
                          className={`text-base font-semibold transition-colors ${
                            isActive ? 'text-white' : 'text-zinc-400 group-hover:text-white'
                          }`}
                        >
                          {cap.label}
                        </span>
                      </div>

                      {isActive && (
                        <div className="mt-2 pl-7 animate-in fade-in duration-200">
                          <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed max-w-xs">
                            {cap.description}
                          </p>
                          <div className="w-14 h-[2px] bg-white/70 mt-3.5" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Interactive Studio Canvas & Floating Inspector */}
          <div className="lg:col-span-8 relative">
            {/* Top Film Director Studio Preview Background Card */}
            <div className="relative w-full h-[220px] sm:h-[260px] lg:h-[300px] rounded-2xl overflow-hidden mb-5 border border-white/10 shadow-lg group">
              <img
                src="/magnific/production-director.jpg"
                alt="Film Soundstage Production with Director"
                className="w-full h-full object-cover object-center filter brightness-[0.85] contrast-[1.05] transition-transform duration-700 group-hover:scale-[1.02]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#18181B] via-transparent to-black/40 pointer-events-none" />

              {/* Floating Status Tag */}
              <div className="absolute top-4 left-4 z-10 flex items-center gap-2 px-3 py-1 rounded-md bg-black/60 backdrop-blur-md border border-white/15 text-xs text-white">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="font-medium">Directing Studio Scene 04</span>
              </div>
            </div>

            {/* Split Comparison Canvas & Floating Tool Inspector */}
            <div className="relative w-full rounded-2xl overflow-hidden border border-white/10 bg-black/60 shadow-xl">
              {/* Before/After Split Comparison Slider */}
              <div
                ref={sliderContainerRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="relative w-full aspect-[16/10] sm:aspect-[16/9] select-none cursor-ew-resize overflow-hidden"
              >
                {/* Enhanced High-Res Camera Image */}
                <img
                  src="/magnific/production-camera.jpg"
                  alt="Upscaled precision analog camera"
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                />

                {/* Original/Before Low-Res (Clipped to sliderPos%) */}
                <div
                  className="absolute inset-0 overflow-hidden pointer-events-none"
                  style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
                >
                  <img
                    src="/magnific/production-camera-before.jpg"
                    alt="Original camera input preview"
                    className="absolute inset-0 w-full h-full object-cover filter blur-[0.6px]"
                  />
                </div>

                {/* Pink Split Divider Line with < > Icon Handle */}
                <div
                  className="absolute top-0 bottom-0 w-[2px] bg-[#FE2C55] pointer-events-none z-20 shadow-[0_0_8px_#FE2C55]"
                  style={{ left: `${sliderPos}%` }}
                >
                  <div
                    className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-black/90 border border-white/40 text-white shadow-xl flex items-center justify-center transition-transform ${
                      isDragging ? 'scale-110 border-[#FE2C55]' : 'scale-100'
                    }`}
                  >
                    <ChevronsLeftRight className="w-4 h-4 text-white" />
                  </div>
                </div>
              </div>

              {/* Floating Tool Inspector Panel (Right side) */}
              <div className="absolute bottom-4 right-4 sm:bottom-6 sm:right-6 z-30 w-[240px] sm:w-[270px] rounded-xl bg-[#121214]/95 backdrop-blur-md border border-white/15 p-3.5 sm:p-4 shadow-2xl">
                {/* Header: TOOLS / Image Upscaler */}
                <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-semibold tracking-wider text-zinc-400 uppercase mb-1">
                  <span>··· Tools</span>
                </div>
                <h4 className="text-sm sm:text-base font-bold text-white mb-3">
                  Image Upscaler
                </h4>

                {/* Model Selector */}
                <div className="mb-2.5">
                  <label className="block text-[10px] text-zinc-400 uppercase tracking-wider mb-1">
                    Model
                  </label>
                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/10 text-xs text-white">
                    <span>Magnific Precision</span>
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                  </div>
                </div>

                {/* Presets & Scale factor */}
                <div className="grid grid-cols-2 gap-2 mb-2.5">
                  <div>
                    <label className="block text-[10px] text-zinc-400 uppercase tracking-wider mb-1">
                      Presets
                    </label>
                    <div className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-zinc-900 border border-white/10 text-xs text-white">
                      <span>Portraits</span>
                      <ChevronDown className="w-3 h-3 text-zinc-400" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-400 uppercase tracking-wider mb-1">
                      Scale Factor
                    </label>
                    <div className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-zinc-900 border border-white/10 text-xs text-white">
                      <span>2x</span>
                      <ChevronDown className="w-3 h-3 text-zinc-400" />
                    </div>
                  </div>
                </div>

                {/* Sharpness Slider */}
                <div className="mb-2">
                  <div className="flex justify-between text-[10px] text-zinc-400 uppercase tracking-wider mb-1">
                    <span>Sharpness</span>
                    <span className="text-white font-mono">{sharpness}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={sharpness}
                    onChange={(e) => setSharpness(Number(e.target.value))}
                    className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-[#4f46e5]"
                  />
                </div>

                {/* Grain Slider */}
                <div className="mb-3">
                  <div className="flex justify-between text-[10px] text-zinc-400 uppercase tracking-wider mb-1">
                    <span>Grain</span>
                    <span className="text-white font-mono">{grain}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={grain}
                    onChange={(e) => setGrain(Number(e.target.value))}
                    className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-[#4f46e5]"
                  />
                </div>

                {/* Upscale Action Button */}
                <button
                  type="button"
                  className="w-full py-2 px-3 rounded-lg bg-[#4f46e5] hover:bg-[#4338ca] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all shadow-md active:scale-[0.98]"
                >
                  <span>Upscale</span>
                  <Sparkles className="w-3.5 h-3.5 text-white" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default MagnificProProduction;
