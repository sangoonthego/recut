import { useLandingLanguage } from '@/features/landing-language';
import React, { useState } from 'react';
import {
  ArrowRight,
  Heart,
  Image as ImageIcon,
  Video,
  Play,
  Volume2,
  Users,
  Plus,
  ChevronsLeftRight,
} from 'lucide-react';

export function MagnificWorkflow() {
  const { translate } = useLandingLanguage();
  const [activeFilter, setActiveFilter] = useState<'all' | 'image' | 'video' | 'audio' | '3d'>('all');
  const [isRunning, setIsRunning] = useState(false);
  const [hasRun, setHasRun] = useState(false);

  const handleRunApp = () => {
    setIsRunning(true);
    setTimeout(() => {
      setIsRunning(false);
      setHasRun(true);
      setTimeout(() => setHasRun(false), 2500);
    }, 1200);
  };

  return (
    <section id="workflow" className="w-full bg-white py-20 sm:py-28 border-t border-black/5">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 xl:px-12">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12 lg:mb-16">
          <div className="max-w-2xl">
            <h2 className="text-4xl sm:text-5xl lg:text-[56px] font-extrabold text-[#271217] tracking-tight leading-[1.08]">{translate("Start simple.")}<br />{translate("Scale when you're ready")}</h2>
            <p className="mt-4 text-base sm:text-lg text-[#6B635F] leading-relaxed">{translate("From a single tool to a complete workflow, at your own pace.")}</p>
          </div>

          <a
            href="#signup"
            className="inline-flex items-center gap-2 bg-[#FE2C55] hover:bg-[#ff4065] active:scale-[0.98] text-white font-medium text-sm sm:text-base px-6 py-3.5 rounded-xl transition-all duration-200 shrink-0 shadow-md shadow-[#FE2C55]/25 group"
          >
            <span>{translate("Start creating")}</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </a>
        </div>

        {/* Bento Grid Architecture matching live Magnific */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch">
          {/* Card 1 (Left Tall Card): "Every tool, ready to go" (col-span-5) */}
          <div className="lg:col-span-5 rounded-[28px] sm:rounded-[36px] bg-[#FBFBFA] p-6 sm:p-9 flex flex-col justify-between overflow-hidden relative shadow-sm border border-black/8">
            {/* Top Text Content */}
            <div>
              <h3 className="text-2xl sm:text-[28px] font-bold text-[#1C1917] tracking-tight">{translate("Every tool, ready to go")}</h3>
              <p className="mt-3 text-sm sm:text-[15px] text-[#5E5854] leading-relaxed">{translate("Every tool, ready to go. Image, video, audio, 3D—thirty tools, no setup. Open what you need, make what you want.")}</p>
            </div>

            {/* Bottom Micro-UI Tool Gallery */}
            <div className="mt-8 pt-6">
              {/* Category Filter Pills */}
              <div className="flex items-center gap-1.5 pb-4 overflow-x-auto no-scrollbar">
                {[
                  { id: 'all', label: 'ALL' },
                  { id: 'image', label: 'IMAGE' },
                  { id: 'video', label: 'VIDEO' },
                  { id: 'audio', label: 'AUDIO' },
                  { id: '3d', label: '3D' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveFilter(tab.id as 'all' | 'image' | 'video' | 'audio' | '3d')}
                    className={`px-3.5 py-1 rounded-lg text-xs font-bold tracking-wider transition-all ${
                      activeFilter === tab.id
                        ? 'bg-[#FE2C55] text-white shadow-sm shadow-[#FE2C55]/25'
                        : 'text-[#7E7975] hover:text-[#1C1917]'
                    }`}
                  >
                    {translate(tab.label)}
                  </button>
                ))}
              </div>

              {/* 2x2 Grid of Tool Tiles */}
              <div className="grid grid-cols-2 gap-3 sm:gap-3.5">
                {/* Tile 1: Image Generator */}
                <div className="group relative rounded-2xl overflow-hidden aspect-square bg-zinc-900 border border-black/10 shadow-sm cursor-pointer">
                  <img
                    src="/magnific/workflow/swirl-marble.jpg"
                    alt={translate("Image Generator Swirl")}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  {/* Top Right Heart Favorite Icon */}
                  <div className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center">
                    <Heart className="w-3.5 h-3.5 text-white/90 fill-white/80" />
                  </div>
                  {/* Bottom Tool Label */}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/60 backdrop-blur-md text-[10px] font-bold text-white tracking-wider uppercase border border-white/10">
                      <ImageIcon className="w-3 h-3 text-white" />
                      <span>{translate("IMAGE GENERATOR")}</span>
                    </div>
                  </div>
                </div>

                {/* Tile 2: Video Generator */}
                <div className="group relative rounded-2xl overflow-hidden aspect-square bg-zinc-900 border border-black/10 shadow-sm cursor-pointer">
                  <img
                    src="/magnific/workflow/sculpture-portrait.jpg"
                    alt={translate("Video Generator Sculpture")}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  {/* Bottom Tool Label */}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/60 backdrop-blur-md text-[10px] font-bold text-white tracking-wider uppercase border border-white/10">
                      <Video className="w-3 h-3 text-white" />
                      <span>{translate("VIDEO GENERATOR")}</span>
                    </div>
                  </div>
                </div>

                {/* Tile 3: Video Editor */}
                <div className="group relative rounded-2xl overflow-hidden aspect-square bg-zinc-900 border border-black/10 shadow-sm cursor-pointer">
                  <img
                    src="/magnific/workflow/boxer.jpg"
                    alt={translate("Video Editor Boxer")}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  {/* Bottom Tool Label */}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/60 backdrop-blur-md text-[10px] font-bold text-white tracking-wider uppercase border border-white/10">
                      <Video className="w-3 h-3 text-white" />
                      <span>{translate("VIDEO EDITOR")}</span>
                    </div>
                  </div>
                </div>

                {/* Tile 4: Audio */}
                <div className="group relative rounded-2xl overflow-hidden aspect-square bg-gradient-to-b from-[#1C1430] via-[#2A1B48] to-[#120D22] border border-black/10 shadow-sm cursor-pointer flex flex-col justify-between p-3.5">
                  {/* Audio Equalizer Waveform Graphic */}
                  <div className="w-full h-full flex items-center justify-center gap-1.5 py-4">
                    {[16, 28, 44, 22, 38, 18, 30].map((h, i) => (
                      <div
                        key={i}
                        className="w-1.5 bg-gradient-to-t from-violet-400 to-fuchsia-300 rounded-full group-hover:scale-y-110 transition-transform"
                        style={{ height: `${h}px` }}
                      />
                    ))}
                  </div>

                  {/* Bottom Tool Label */}
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/60 backdrop-blur-md text-[10px] font-bold text-white tracking-wider uppercase border border-white/10 w-fit">
                    <Volume2 className="w-3 h-3 text-white" />
                    <span>{translate("AUDIO")}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Area (col-span-7) */}
          <div className="lg:col-span-7 flex flex-col gap-5 lg:gap-6">
            {/* Card 2 (Top Right Wide Card): "Your entire creative process on one node-based canvas" */}
            <div className="rounded-[28px] sm:rounded-[36px] bg-[#0E0E11] text-white p-6 sm:p-9 border border-white/10 relative overflow-hidden flex flex-col justify-between min-h-[360px] shadow-2xl">
              {/* Subtle background grid dots */}
              <div
                className="absolute inset-0 opacity-20 pointer-events-none"
                style={{
                  backgroundImage: 'radial-gradient(#4b5563 1px, transparent 1px)',
                  backgroundSize: '24px 24px',
                }}
              />

              {/* Text Header */}
              <div className="relative z-10 max-w-md">
                <h3 className="text-2xl sm:text-[28px] font-bold text-white tracking-tight leading-[1.2]">{translate("Your entire creative process on one node-based canvas")}</h3>
                <p className="mt-3 text-sm sm:text-[15px] text-zinc-400 leading-relaxed">{translate("All your tools. All your workflows. One infinite, node-based canvas. Branch ideas, compare versions, work with your team, all in Spaces.")}</p>
              </div>

              {/* Interactive Visual Node Canvas */}
              <div className="relative z-10 mt-8 pt-4 flex items-center justify-end min-h-[190px]">
                {/* Connecting Curved Cable (SVG) */}
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M 120 130 C 220 130, 260 145, 340 145"
                    fill="none"
                    stroke="#3B82F6"
                    strokeWidth="4"
                    strokeLinecap="round"
                    className="drop-shadow-[0_0_8px_rgba(59,130,246,0.6)]"
                  />
                  <path
                    d="M 230 135 C 270 135, 290 60, 330 60"
                    fill="none"
                    stroke="#1E3A8A"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </svg>

                {/* Node 1: Red Sports Car (Top Node) */}
                <div className="absolute top-2 right-24 sm:right-36 z-10 rounded-xl overflow-hidden border border-white/20 shadow-2xl bg-zinc-900 group cursor-pointer hover:border-white/50 transition-all">
                  <div className="relative w-28 sm:w-36 aspect-[4/3]">
                    <img
                      src="/magnific/workflow/red-car.jpg"
                      alt={translate("Sports Car Node")}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-1.5 left-1.5 p-1 rounded bg-black/50 text-white">
                      <ImageIcon className="w-2.5 h-2.5" />
                    </div>
                    {/* Node Right Port Dot */}
                    <div className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-3 h-3 rounded-full bg-blue-500 border-2 border-black flex items-center justify-center">
                      <Plus className="w-2 h-2 text-white" />
                    </div>
                  </div>
                </div>

                {/* Collaborator Badge: Paolo (Blue Cursor) */}
                <div className="absolute top-12 right-6 sm:right-14 z-20 flex items-center gap-1">
                  <div className="w-2.5 h-2.5 rotate-45 bg-[#3B82F6] -mr-1" />
                  <span className="px-2.5 py-0.5 rounded-full bg-[#3B82F6] text-white text-[11px] font-bold shadow-lg">
                    Paolo
                  </span>
                </div>

                {/* Node 2: Cyclist (Bottom Node) */}
                <div className="relative z-10 rounded-xl overflow-hidden border border-white/20 shadow-2xl bg-zinc-900 group cursor-pointer hover:border-white/50 transition-all mr-2">
                  <div className="relative w-28 sm:w-36 aspect-[4/3]">
                    <img
                      src="/magnific/workflow/cyclist.jpg"
                      alt={translate("Cyclist Node")}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-1.5 left-1.5 p-1 rounded bg-black/50 text-white">
                      <Video className="w-2.5 h-2.5" />
                    </div>
                    {/* Left Split Indicator Controls */}
                    <div className="absolute top-1/2 -left-2 -translate-y-1/2 px-1 py-0.5 rounded bg-black/80 text-white/70 text-[9px] flex items-center border border-white/15">
                      <ChevronsLeftRight className="w-2.5 h-2.5" />
                    </div>
                  </div>
                </div>

                {/* Collaborator Badge: Marina (Pink Cursor) */}
                <div className="absolute bottom-4 right-44 sm:right-56 z-20 flex items-center gap-1">
                  <div className="w-2.5 h-2.5 rotate-45 bg-[#EC4899] -mr-1" />
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EC4899] text-white text-[11px] font-bold shadow-lg">
                    Marina
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Row: 2 Cards Side-by-Side (col-span-6 each) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 lg:gap-6 items-stretch">
              {/* Card 3: "One place, whole team" (Burgundy Wine Surface) */}
              <div className="rounded-[28px] sm:rounded-[36px] bg-[#2B0C0E] text-white p-6 sm:p-8 flex flex-col justify-between relative overflow-hidden border border-white/10 shadow-xl min-h-[360px]">
                {/* Ambient Wine Red Lighting */}
                <div className="absolute top-0 right-0 w-48 h-48 bg-rose-600/15 rounded-full blur-3xl pointer-events-none" />

                {/* Text Content */}
                <div className="relative z-10">
                  <h3 className="text-xl sm:text-2xl font-bold text-white tracking-tight">{translate("One place, whole team")}</h3>
                  <p className="mt-2.5 text-xs sm:text-sm text-white/75 leading-relaxed">{translate("Organize brand assets, generated content, and workflows with Projects. Your team works together, your work stays together.")}</p>
                </div>

                {/* Visual Project Folders */}
                <div className="relative z-10 mt-6 pt-4 grid grid-cols-2 gap-3 items-end">
                  {/* Folder 1: Brand Project */}
                  <div className="rounded-2xl overflow-hidden bg-white/5 border border-white/15 p-2 shadow-lg group cursor-pointer hover:border-white/40 transition-all">
                    <div className="rounded-xl overflow-hidden aspect-[4/3] relative bg-black">
                      <img
                        src="/magnific/workflow/brand-coast.jpg"
                        alt={translate("Brand Project Coast")}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute top-2 left-2 p-1 rounded-full bg-black/50 text-white">
                        <Users className="w-2.5 h-2.5" />
                      </div>
                    </div>
                    <div className="mt-2 px-1 text-[11px] font-bold tracking-wider text-white uppercase truncate">{translate("BRAND PROJECT")}</div>
                  </div>

                  {/* Folder 2: Campaign Assets */}
                  <div className="rounded-2xl overflow-hidden bg-white/5 border border-white/15 p-2 shadow-lg group cursor-pointer hover:border-white/40 transition-all">
                    <div className="rounded-xl overflow-hidden aspect-[4/3] relative bg-black">
                      <img
                        src="/magnific/workflow/campaign-dove.jpg"
                        alt={translate("Campaign Assets Dove")}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    </div>
                    <div className="mt-2 px-1 text-[11px] font-bold tracking-wider text-white uppercase truncate">{translate("CAMPAIGN ASSETS")}</div>
                  </div>
                </div>
              </div>

              {/* Card 4: "Workflow in one click" (Teal/Ocean Surface + Basketball + RUN APP) */}
              <div className="rounded-[28px] sm:rounded-[36px] bg-[#0A1A28] text-white p-6 sm:p-8 flex flex-col justify-between relative overflow-hidden border border-white/10 shadow-xl min-h-[360px]">
                {/* Ambient Cyan Lighting */}
                <div className="absolute top-0 right-0 w-48 h-48 bg-cyan-500/15 rounded-full blur-3xl pointer-events-none" />

                {/* Text Content */}
                <div className="relative z-10">
                  <h3 className="text-xl sm:text-2xl font-bold text-white tracking-tight">{translate("Workflow in one click")}</h3>
                  <p className="mt-2.5 text-xs sm:text-sm text-white/75 leading-relaxed">{translate("Save any complex on-brand workflow as an App. The next person runs it in one click.")}</p>
                </div>

                {/* Visual Basketball Scene with Neon RUN APP Pill */}
                <div className="relative z-10 mt-6 rounded-2xl overflow-hidden aspect-[16/10] bg-zinc-950 border border-white/15 shadow-2xl group">
                  <img
                    src="/magnific/workflow/basketball.jpg"
                    alt={translate("Workflow in One Click Basketball")}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />

                  {/* Floating Neon RUN APP Button */}
                  <div className="absolute inset-0 flex items-center justify-end pr-6">
                    <button
                      type="button"
                      onClick={handleRunApp}
                      className={`relative z-20 inline-flex items-center gap-2 px-6 py-2.5 rounded-full font-bold text-sm tracking-wider uppercase transition-all duration-200 cursor-pointer ${
                        isRunning
                          ? 'bg-[#FE2C55] text-white shadow-[0_0_32px_rgba(255,0,122,0.8)] scale-95'
                          : hasRun
                          ? 'bg-emerald-500 text-white shadow-[0_0_32px_rgba(16,185,129,0.8)]'
                          : 'bg-[#FE2C55] text-white shadow-[0_0_24px_rgba(254,44,85,0.45)] hover:bg-[#ff4065] hover:shadow-[0_0_32px_rgba(254,44,85,0.7)] active:scale-95'
                      }`}
                    >
                      <Play className={`w-3.5 h-3.5 fill-current ${isRunning ? 'animate-spin' : ''}`} />
                      <span>{translate(isRunning ? 'RUNNING...' : hasRun ? 'DEPLOYED ✨' : 'RUN APP')}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default MagnificWorkflow;
