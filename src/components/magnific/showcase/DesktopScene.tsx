import { useLandingLanguage } from '@/features/landing-language';
import React from 'react';
import {
  Monitor,
  LayoutGrid,
  RefreshCw,
  Download,
  ChevronDown,
  Sparkles,
  Sliders,
  Share2,
} from 'lucide-react';

const THUMBNAILS = [
  { src: '/images/hero/hero-cream-jar.jpg', alt: 'Ceramide Moisturizer Packshot' },
  { src: '/images/hero/hero-skincare-model.jpg', alt: 'Model Luminous Skin' },
  { src: '/images/inspiration/routine-flatlay.jpg', alt: 'Skincare Routine Flatlay' },
  { src: '/images/inspiration/serum-application.jpg', alt: 'Serum Dropper Routine' },
  { src: '/images/inspiration/moisturizer-texture.jpg', alt: 'Cream Texture Swirl' },
  { src: '/images/inspiration/botanical-set.jpg', alt: 'Botanical Skincare Packshot' },
  { src: '/images/inspiration/minimal-lotion.jpg', alt: 'Minimalist Essence Bottle' },
  { src: '/images/inspiration/clay-mask-routine.jpg', alt: 'Spa Treatment Routine' },
  { src: '/images/inspiration/facial-mask-routine.jpg', alt: 'Facial Mask Campaign' },
  { src: '/mock-media/generation/lumina-serum.jpg', alt: 'Lumina Glow Serum' },
  { src: '/mock/skincare_serum.jpg', alt: 'Vitamin C Radiance Serum' },
  { src: '/mock-media/generation/solara-sunscreen.jpg', alt: 'Mineral Sunscreen' },
];

export function DesktopScene() {
  const { translate } = useLandingLanguage();
  return (
    <div className="w-full h-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center select-none">
      {/* Left Column: Headings, Download Buttons & Feature Highlights */}
      <div className="lg:col-span-4 xl:col-span-4 flex flex-col justify-between h-full py-1 lg:py-2">
        <div>
          <h3 className="text-2xl sm:text-3xl lg:text-[32px] font-bold text-white tracking-tight leading-[1.2]">{translate("ReCut, at home on your desktop")}</h3>

          <p className="mt-3 text-sm sm:text-[15px] text-zinc-400 font-normal leading-relaxed max-w-sm">{translate("The full platform in its own native window. Same account, same credits, same tools.")}</p>

          {/* Download Buttons Row */}
          <div className="mt-5 flex items-center gap-2">
            <a
              href="#download-desktop"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-stone-900 text-xs sm:text-sm font-semibold hover:bg-stone-100 active:scale-[0.98] transition-all shadow-md"
            >
              {/* Windows Icon */}
              <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 16 16">
                <path d="M0 2.222L6.5 1.333v6.222H0V2.222zm7.5-.944L16 0v7.556H7.5V1.278zm8.5 7.166L7.5 8.444v6.278L16 16V8.444zM6.5 8.444L0 8.444v5.334l6.5-.889V8.444z" />
              </svg>
              <span>{translate("Download for Windows")}</span>
            </a>

            <button
              type="button"
              className="p-2.5 rounded-full bg-white/10 hover:bg-white/15 text-white border border-white/15 transition-all flex items-center gap-0.5"
              aria-label={translate("More download options")}
            >
              <Download className="w-3.5 h-3.5" />
              <ChevronDown className="w-3 h-3 text-zinc-400" />
            </button>
          </div>

          <a
            href="#learn-more"
            className="mt-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-zinc-200 transition-colors group"
          >
            <span>{translate("Learn more")}</span>
            <span className="text-[#FE2C55] transition-transform group-hover:translate-x-1">
              →
            </span>
          </a>
        </div>

        {/* 3 Features List */}
        <div className="mt-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-white mt-0.5">
              <Monitor className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">{translate("A workspace of its own")}</div>
              <div className="text-xs text-zinc-400 leading-relaxed mt-0.5 max-w-xs">{translate("A dedicated window for ReCut, away from the noise of your browser.")}</div>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-white mt-0.5">
              <LayoutGrid className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">{translate("Tabbed workflows")}</div>
              <div className="text-xs text-zinc-400 leading-relaxed mt-0.5 max-w-xs">{translate("Keep tools, spaces, and creations open side by side without losing your place.")}</div>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-white mt-0.5">
              <RefreshCw className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">{translate("Updates built in")}</div>
              <div className="text-xs text-zinc-400 leading-relaxed mt-0.5 max-w-xs">{translate("The app keeps itself up to date, so you stay on the work.")}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column: Floating Native Desktop App Window */}
      <div className="lg:col-span-8 xl:col-span-8 relative h-[380px] sm:h-[480px] lg:h-[540px] flex items-center justify-center overflow-hidden">
        {/* Soft Pink/Violet Radial Glow matching reference */}
        <div className="absolute inset-0 bg-gradient-to-tr from-pink-500/20 via-purple-600/10 to-transparent pointer-events-none rounded-3xl" />

        {/* Native App Window Shell */}
        <div className="relative w-full max-w-[760px] h-full rounded-2xl border border-white/15 bg-[#121115]/95 backdrop-blur-xl shadow-2xl flex flex-col overflow-hidden">
          {/* macOS Style Titlebar */}
          <div className="h-9 bg-[#1A191F] px-4 flex items-center justify-between border-b border-white/10 select-none">
            {/* Window Controls */}
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF5F56] border border-[#E0443E]/50" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#FFBD2E] border border-[#DEA123]/50" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#27C93F] border border-[#1AAB29]/50" />
            </div>

            {/* Titlebar Tabs */}
            <div className="flex items-center gap-1 text-[11px]">
              <div className="px-3 py-1 rounded-t-md bg-[#24222B] text-white border-t border-x border-white/10 font-medium flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 text-[#FE2C55]" />
                <span>{translate("Campaign Workspace")}</span>
              </div>
              <div className="px-3 py-1 text-zinc-400 hover:text-zinc-200">{translate("Asset Hub")}</div>
              <div className="px-3 py-1 text-zinc-400 hover:text-zinc-200">{translate("Model Lab")}</div>
            </div>

            {/* Titlebar Action */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="px-2 py-0.5 rounded text-[10px] font-medium bg-white/10 text-white hover:bg-white/15 flex items-center gap-1"
              >
                <Share2 className="w-2.5 h-2.5" />
                <span>{translate("Share")}</span>
              </button>
            </div>
          </div>

          {/* Window Internal Body (Sidebar + Gallery) */}
          <div className="flex-1 grid grid-cols-12 overflow-hidden">
            {/* Inner Left Control Panel */}
            <div className="col-span-4 border-r border-white/10 bg-[#16151B] p-3 sm:p-4 flex flex-col justify-between overflow-y-auto no-scrollbar">
              <div className="space-y-3">
                <div className="text-[11px] font-semibold text-zinc-300 flex items-center justify-between">
                  <span>{translate("Skincare Campaign Upscaler")}</span>
                  <Sliders className="w-3 h-3 text-zinc-400" />
                </div>

                {/* Small preview frame */}
                <div className="relative rounded-lg overflow-hidden border border-white/10 aspect-[4/3] bg-black">
                  <img
                    src="/images/hero/hero-skincare-model.jpg"
                    alt={translate("Active Preview")}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/70 text-[9px] text-white font-mono">
                    2K • HDR
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-[10px] text-zinc-400">
                    <span>{translate("Skin Clarity")}</span>
                    <span className="text-zinc-200 font-mono">85%</span>
                  </div>
                  <div className="h-1 bg-white/10 rounded-full overflow-hidden">
                    <div className="w-[85%] h-full bg-[#536DFE] rounded-full" />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-[10px] text-zinc-400">
                    <span>{translate("Hydration Radiance")}</span>
                    <span className="text-zinc-200 font-mono">72%</span>
                  </div>
                  <div className="h-1 bg-white/10 rounded-full overflow-hidden">
                    <div className="w-[72%] h-full bg-[#FE2C55] rounded-full" />
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="w-full py-1.5 px-2.5 rounded-lg bg-[#536DFE] hover:bg-[#4355db] text-white text-[11px] font-semibold flex items-center justify-center gap-1 shadow-md shadow-indigo-500/20"
              >
                <span>{translate("Render 4K Variant")}</span>
              </button>
            </div>

            {/* Inner Right Thumbnails Gallery */}
            <div className="col-span-8 p-3 sm:p-4 bg-[#0F0E13] overflow-y-auto no-scrollbar">
              <div className="flex items-center justify-between mb-3 text-[11px]">
                <span className="font-semibold text-white">{translate("Campaign Library")}</span>
                <span className="text-zinc-400 text-[10px]">{translate("12 assets ready")}</span>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {THUMBNAILS.map((item, idx) => (
                  <div
                    key={idx}
                    className="relative rounded-lg overflow-hidden border border-white/10 aspect-square bg-zinc-900 group cursor-pointer hover:border-[#536DFE] transition-all"
                  >
                    <img
                      src={item.src}
                      alt={translate(item.alt)}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-1">
                      <span className="text-[8px] text-white truncate font-medium">
                        {translate(item.alt)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default DesktopScene;
