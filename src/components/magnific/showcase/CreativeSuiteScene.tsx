import { useLandingLanguage } from '@/features/landing-language';
import React, { useState } from 'react';
import {
  Image as ImageIcon,
  Video,
  Headphones,
  Box,
  Share2,
  Sparkles,
  Maximize,
  ChevronDown,
  Check,
} from 'lucide-react';

const CAPABILITIES = [
  {
    id: 'image',
    label: 'Image',
    icon: ImageIcon,
    description:
      'Generate, edit, resize, upscale. Keep characters and brand consistent across every shot.',
  },
  { id: 'video', label: 'Video', icon: Video },
  { id: 'audio', label: 'Audio', icon: Headphones },
  { id: '3d', label: '3D', icon: Box },
  { id: 'spaces', label: 'Spaces', icon: Share2 },
];

export function CreativeSuiteScene() {
  const { translate } = useLandingLanguage();
  const [activeCap, setActiveCap] = useState('image');
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({
    closeup: true,
    extreme_closeup: true,
    back_view: true,
    wide: true,
  });

  const toggleCheck = (id: string) => {
    setCheckedItems((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="w-full h-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center select-none">
      {/* Left Column: Headings & Capabilities Navigation */}
      <div className="lg:col-span-4 xl:col-span-4 flex flex-col justify-between h-full py-1 lg:py-2">
        <div>
          <h3 className="text-2xl sm:text-3xl lg:text-[32px] font-bold text-white tracking-tight leading-[1.2]">{translate("Pro-level production, end to end")}</h3>

          <p className="mt-3 text-sm sm:text-[15px] text-zinc-400 font-normal leading-relaxed max-w-sm">{translate("Start with an idea. Direct the shots. Add sound. Explore variations. Explore workflows. Connect in Spaces. Your team, creating together.")}</p>

          <a
            href="#take-a-tour"
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-zinc-200 transition-colors group"
          >
            <span>{translate("Take a tour")}</span>
            <span className="text-[#FE2C55] transition-transform group-hover:translate-x-1">
              →
            </span>
          </a>
        </div>

        {/* Subtabs list */}
        <div className="mt-8 space-y-4">
          {CAPABILITIES.map((cap) => {
            const Icon = cap.icon;
            const isActive = cap.id === activeCap;
            return (
              <div
                key={cap.id}
                onClick={() => setActiveCap(cap.id)}
                className="cursor-pointer group"
              >
                <div className="flex items-center gap-2.5">
                  <Icon
                    className={`w-4 h-4 transition-colors ${
                      isActive ? 'text-white' : 'text-zinc-500 group-hover:text-zinc-300'
                    }`}
                  />
                  <span
                    className={`text-sm sm:text-base font-semibold transition-colors ${
                      isActive ? 'text-white' : 'text-zinc-400 group-hover:text-white'
                    }`}
                  >
                    {translate(cap.label)}
                  </span>
                </div>

                {isActive && (
                  <div className="mt-2 pl-6 animate-in fade-in duration-200">
                    <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed max-w-xs">
                      {translate(cap.description)}
                    </p>
                    <div className="w-12 h-[2px] bg-white/70 mt-3" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Right Column: 2x2 Skincare Campaign Variants + Floating Variations Modal */}
      <div className="lg:col-span-8 xl:col-span-8 relative h-[380px] sm:h-[480px] lg:h-[540px] flex items-center overflow-hidden">
        {/* Gallery Grid with right overflow bleed */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 w-[110%] sm:w-[115%] h-full py-2">
          {/* Tile 1: Hero Model Close-up */}
          <div className="relative rounded-2xl overflow-hidden border border-white/10 shadow-lg bg-zinc-900 group">
            <img
              src="/images/hero/hero-skincare-model.jpg"
              alt={translate("Skincare Model Luminous Skin Closeup")}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover object-center filter brightness-[0.92] contrast-[1.05] group-hover:scale-105 transition-transform duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
          </div>

          {/* Tile 2: Serum Application Shot */}
          <div className="relative rounded-2xl overflow-hidden border border-white/10 shadow-lg bg-zinc-900 group">
            <img
              src="/images/inspiration/serum-application.jpg"
              alt={translate("Serum Dropper Application Routine")}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover object-center filter brightness-[0.92] contrast-[1.05] group-hover:scale-105 transition-transform duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
          </div>

          {/* Tile 3 (Peek column on wide screens): Botanical Set */}
          <div className="hidden sm:block relative rounded-2xl overflow-hidden border border-white/10 shadow-lg bg-zinc-900 opacity-60">
            <img
              src="/images/inspiration/botanical-set.jpg"
              alt={translate("Botanical Skincare Packshot")}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover object-center filter brightness-[0.85]"
            />
          </div>

          {/* Tile 4: Clay Mask Lifestyle */}
          <div className="relative rounded-2xl overflow-hidden border border-white/10 shadow-lg bg-zinc-900 group">
            <img
              src="/images/inspiration/clay-mask-routine.jpg"
              alt={translate("Model Skincare Treatment")}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover object-center filter brightness-[0.92] contrast-[1.05] group-hover:scale-105 transition-transform duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
          </div>

          {/* Tile 5: Facial Routine Campaign Shot */}
          <div className="relative rounded-2xl overflow-hidden border border-white/10 shadow-lg bg-zinc-900 group">
            <img
              src="/images/inspiration/facial-mask-routine.jpg"
              alt={translate("Facial Mask Treatment Campaign")}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover object-center filter brightness-[0.92] contrast-[1.05] group-hover:scale-105 transition-transform duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
          </div>

          {/* Tile 6 (Peek column on wide screens): Moisturizer Texture */}
          <div className="hidden sm:block relative rounded-2xl overflow-hidden border border-white/10 shadow-lg bg-zinc-900 opacity-60">
            <img
              src="/images/inspiration/moisturizer-texture.jpg"
              alt={translate("Cream Texture Swirl")}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover object-center filter brightness-[0.85]"
            />
          </div>
        </div>

        {/* Floating "Tools — Variations" Modal Card */}
        <div className="absolute bottom-2 right-2 sm:bottom-4 sm:right-6 z-20 w-[240px] sm:w-[275px] rounded-2xl bg-[#1D1B22]/95 backdrop-blur-xl border border-white/15 p-4 shadow-2xl text-white">
          <div className="flex items-center gap-2 mb-3">
            <div className="grid grid-cols-3 gap-0.5 w-3.5 h-3.5 text-zinc-400">
              <span className="w-1 h-1 rounded-[0.5px] bg-zinc-400" />
              <span className="w-1 h-1 rounded-[0.5px] bg-zinc-400" />
              <span className="w-1 h-1 rounded-[0.5px] bg-zinc-400" />
              <span className="w-1 h-1 rounded-[0.5px] bg-zinc-400" />
              <span className="w-1 h-1 rounded-[0.5px] bg-zinc-400" />
              <span className="w-1 h-1 rounded-[0.5px] bg-zinc-400" />
              <span className="w-1 h-1 rounded-[0.5px] bg-zinc-400" />
              <span className="w-1 h-1 rounded-[0.5px] bg-zinc-400" />
              <span className="w-1 h-1 rounded-[0.5px] bg-zinc-400" />
            </div>
            <div>
              <div className="text-[10px] uppercase font-semibold text-zinc-400 tracking-wider leading-none">{translate("Tools")}</div>
              <div className="text-sm font-semibold text-white leading-tight">{translate("Variations")}</div>
            </div>
          </div>

          {/* Mode */}
          <div className="mt-2.5">
            <span className="text-[10px] font-semibold text-zinc-400 uppercase tracking-wider block mb-1">{translate("Mode")}</span>
            <div className="w-full bg-[#2A2733] border border-white/10 rounded-lg px-2.5 py-1.5 flex items-center justify-between text-xs text-zinc-200">
              <div className="flex items-center gap-1.5">
                <Maximize className="w-3.5 h-3.5 text-zinc-400" />
                <span>{translate("Reframe")}</span>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
            </div>
          </div>

          {/* Perspective Checkboxes */}
          <div className="mt-3">
            <span className="text-[10px] font-semibold text-zinc-400 uppercase tracking-wider block mb-1.5">{translate("Perspective")}</span>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[11px] text-zinc-300">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <span className="w-3.5 h-3.5 rounded-[3px] border border-white/20 bg-black/40 flex items-center justify-center text-[10px]" />
                <span className="truncate">{translate("Extreme long")}</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <span className="w-3.5 h-3.5 rounded-[3px] border border-white/20 bg-black/40 flex items-center justify-center text-[10px]" />
                <span className="truncate">{translate("Medium long")}</span>
              </label>

              <label
                onClick={() => toggleCheck('closeup')}
                className="flex items-center gap-1.5 cursor-pointer"
              >
                <span
                  className={`w-3.5 h-3.5 rounded-[3px] flex items-center justify-center text-[10px] ${
                    checkedItems.closeup
                      ? 'bg-[#536DFE] text-white'
                      : 'border border-white/20 bg-black/40'
                  }`}
                >
                  {checkedItems.closeup && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                </span>
                <span className="truncate">{translate("Closeup")}</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <span className="w-3.5 h-3.5 rounded-[3px] border border-white/20 bg-black/40 flex items-center justify-center text-[10px]" />
                <span className="truncate">{translate("Low angle")}</span>
              </label>

              <label
                onClick={() => toggleCheck('extreme_closeup')}
                className="flex items-center gap-1.5 cursor-pointer"
              >
                <span
                  className={`w-3.5 h-3.5 rounded-[3px] flex items-center justify-center text-[10px] ${
                    checkedItems.extreme_closeup
                      ? 'bg-[#536DFE] text-white'
                      : 'border border-white/20 bg-black/40'
                  }`}
                >
                  {checkedItems.extreme_closeup && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                </span>
                <span className="truncate">{translate("Ext. closeup")}</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <span className="w-3.5 h-3.5 rounded-[3px] border border-white/20 bg-black/40 flex items-center justify-center text-[10px]" />
                <span className="truncate">{translate("Medium close")}</span>
              </label>

              <label
                onClick={() => toggleCheck('back_view')}
                className="flex items-center gap-1.5 cursor-pointer"
              >
                <span
                  className={`w-3.5 h-3.5 rounded-[3px] flex items-center justify-center text-[10px] ${
                    checkedItems.back_view
                      ? 'bg-[#536DFE] text-white'
                      : 'border border-white/20 bg-black/40'
                  }`}
                >
                  {checkedItems.back_view && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                </span>
                <span className="truncate">{translate("Back view")}</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <span className="w-3.5 h-3.5 rounded-[3px] border border-white/20 bg-black/40 flex items-center justify-center text-[10px]" />
                <span className="truncate">{translate("High angle")}</span>
              </label>

              <label
                onClick={() => toggleCheck('wide')}
                className="flex items-center gap-1.5 cursor-pointer"
              >
                <span
                  className={`w-3.5 h-3.5 rounded-[3px] flex items-center justify-center text-[10px] ${
                    checkedItems.wide
                      ? 'bg-[#536DFE] text-white'
                      : 'border border-white/20 bg-black/40'
                  }`}
                >
                  {checkedItems.wide && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                </span>
                <span className="truncate">{translate("Wide")}</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <span className="w-3.5 h-3.5 rounded-[3px] border border-white/20 bg-black/40 flex items-center justify-center text-[10px]" />
                <span className="truncate">{translate("POV")}</span>
              </label>
            </div>
          </div>

          {/* Action Button */}
          <button
            type="button"
            className="w-full mt-3.5 py-2 px-3 rounded-lg bg-[#536DFE] hover:bg-[#4355db] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-lg shadow-indigo-500/25 active:scale-[0.98] transition-all"
          >
            <span>{translate("Create variations")}</span>
            <Sparkles className="w-3.5 h-3.5 text-white/90" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default CreativeSuiteScene;
