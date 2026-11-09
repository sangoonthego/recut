import { useLandingLanguage } from '@/features/landing-language';
import React, { useState } from 'react';
import {
  Sparkles,
  Wand2,
  Maximize2,
  Film,
  Layers,
  ArrowUpRight,
  Palette,
  Clapperboard,
  Disc,
  Share2,
  ChevronDown,
} from 'lucide-react';

const PLUGINS = [
  { id: 'figma', label: 'Figma', hasAction: true },
  { id: 'adobe', label: 'Adobe Creative Cloud', icon: Palette },
  { id: 'fcp', label: 'Final Cut Pro', icon: Clapperboard },
  { id: 'davinci', label: 'DaVinci Resolve', icon: Disc },
  { id: 'tiktok', label: 'TikTok Ads Manager', icon: Share2 },
];

const TOOLS = [
  {
    icon: Sparkles,
    title: 'Campaign generator',
    desc: 'Create beauty ads from product specs',
  },
  {
    icon: Wand2,
    title: 'Asset editor',
    desc: 'Edit and modify skincare product shots',
  },
  {
    icon: Maximize2,
    title: 'Skin texture upscaler',
    desc: 'Enhance micro-pore and hydration clarity',
  },
  {
    icon: Film,
    title: 'Cinematic video shot',
    desc: 'Generate 4K motion bottle sequences',
  },
  {
    icon: Layers,
    title: 'Intervention variations',
    desc: 'Create controlled A/B creative variants',
  },
];

export function PluginsScene() {
  const { translate } = useLandingLanguage();
  const [activePlugin, setActivePlugin] = useState('figma');

  return (
    <div className="w-full h-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center select-none">
      {/* Left Column: Headings & Plugin Ecosystem List */}
      <div className="lg:col-span-4 xl:col-span-4 flex flex-col justify-between h-full py-1 lg:py-2">
        <div>
          <h3 className="text-2xl sm:text-3xl lg:text-[32px] font-bold text-white tracking-tight leading-[1.2]">{translate("ReCut, where you already create.")}</h3>

          <a
            href="#plugins-learn"
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-zinc-200 transition-colors group"
          >
            <span>{translate("Learn more")}</span>
            <span className="text-[#FE2C55] transition-transform group-hover:translate-x-1">
              →
            </span>
          </a>
        </div>

        {/* Plugin list */}
        <div className="mt-8 space-y-4">
          {PLUGINS.map((item) => {
            const isActive = item.id === activePlugin;
            return (
              <div
                key={item.id}
                onClick={() => setActivePlugin(item.id)}
                className="cursor-pointer group"
              >
                <div className="flex items-center gap-2.5">
                  {/* Figma Custom Icon or Fallback */}
                  {item.id === 'figma' ? (
                    <svg className="w-4 h-4 fill-current text-zinc-400 group-hover:text-white" viewBox="0 0 24 24">
                      <path d="M8 2a4 4 0 0 0-4 4 4 4 0 0 0 4 4h4V2H8zm8 0h-4v8h4a4 4 0 0 0 4-4 4 4 0 0 0-4-4zm-8 8a4 4 0 0 0-4 4 4 4 0 0 0 4 4h4v-8H8zm8 0h-4v8h4a4 4 0 0 0 4-4 4 4 0 0 0-4-4zm-8 8a4 4 0 0 0-4 4 4 4 0 0 0 4 4 4 4 0 0 0 4-4v-4H8z" />
                    </svg>
                  ) : item.icon ? (
                    <item.icon className="w-4 h-4 text-zinc-400 group-hover:text-white" />
                  ) : null}

                  <span
                    className={`text-sm sm:text-base font-semibold transition-colors ${
                      isActive ? 'text-white' : 'text-zinc-400 group-hover:text-white'
                    }`}
                  >
                    {translate(item.label)}
                  </span>
                </div>

                {isActive && item.hasAction && (
                  <div className="mt-2.5 pl-6 animate-in fade-in duration-200">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-white/20 bg-white/5 hover:bg-white/10 text-white text-xs font-medium transition-all"
                    >
                      <span>{translate("More info")}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                    <div className="w-12 h-[2px] bg-white/70 mt-3.5" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Right Column: Skincare Production Studio Shoot + Floating ReCut Plugin Tool Panel */}
      <div className="lg:col-span-8 xl:col-span-8 relative h-[380px] sm:h-[480px] lg:h-[540px] flex items-center overflow-hidden">
        {/* Production Studio Background */}
        <div className="relative w-full h-full rounded-2xl overflow-hidden border border-white/10 shadow-2xl bg-zinc-950">
          <img
            src="/images/inspiration/botanical-set.jpg"
            alt={translate("Skincare Creative Studio Set")}
            className="w-full h-full object-cover object-center filter brightness-[0.88] contrast-[1.05]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/30 pointer-events-none" />
        </div>

        {/* Floating Dark ReCut Studio Plugin Window */}
        <div className="absolute bottom-2 right-2 sm:bottom-4 sm:right-6 z-20 w-[90%] sm:w-[310px] lg:w-[330px] rounded-2xl bg-[#141318]/95 backdrop-blur-xl border border-white/15 p-4 shadow-2xl text-white">
          {/* Plugin Header */}
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-white tracking-tight">ReCut</span>
              <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 text-[10px] text-zinc-300">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                <span>{translate("Workspace")}</span>
                <ChevronDown className="w-2.5 h-2.5 text-zinc-400" />
              </div>
            </div>

            {/* User Avatar */}
            <div className="w-6 h-6 rounded-full overflow-hidden border border-[#FE2C55]/80 shadow-sm">
              <img
                src="/images/hero/hero-skincare-model.jpg"
                alt={translate("User Profile")}
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          {/* Plugin Tabs */}
          <div className="flex items-center gap-1.5 mt-3 mb-3 text-xs">
            <span className="px-3 py-1 rounded-full bg-white/15 text-white font-medium">{translate("Tools")}</span>
            <span className="px-3 py-1 rounded-full text-zinc-400 hover:text-white font-medium cursor-pointer">{translate("Feed")}</span>
            <span className="px-3 py-1 rounded-full text-zinc-400 hover:text-white font-medium cursor-pointer">{translate("Stock")}</span>
          </div>

          {/* Tool List Items */}
          <div className="space-y-2.5">
            {TOOLS.map((t, idx) => (
              <div
                key={idx}
                className="flex items-center gap-3 p-1.5 rounded-xl hover:bg-white/5 transition-colors cursor-pointer group"
              >
                <div className="p-2 rounded-lg bg-white/10 border border-white/10 text-indigo-300 group-hover:text-white group-hover:bg-[#536DFE] transition-colors">
                  <t.icon className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-zinc-200 group-hover:text-white">
                    {translate(t.title)}
                  </div>
                  <div className="text-[10px] text-zinc-400 leading-tight">
                    {translate(t.desc)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default PluginsScene;
