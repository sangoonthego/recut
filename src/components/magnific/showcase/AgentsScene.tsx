import { useLandingLanguage } from '@/features/landing-language';
import React, { useState } from 'react';
import {
  BookOpen,
  Code2,
  History,
  Play,
  Plus,
  SlidersHorizontal,
  Mic,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  Columns2,
} from 'lucide-react';

const CAPABILITIES = [
  {
    id: 'knowledge',
    label: 'Knowledge bases',
    icon: BookOpen,
    description:
      'Upload your brand book, references, and manuals. The agent starts from your world, not a blank slate.',
  },
  { id: 'skills', label: 'Skills as files', icon: Code2 },
  { id: 'memory', label: 'Memory that sticks', icon: History },
  { id: 'operates', label: 'Operates the canvas', icon: Play },
];

export function AgentsScene() {
  const { translate } = useLandingLanguage();
  const [activeCap, setActiveCap] = useState('knowledge');

  return (
    <div className="w-full h-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center select-none">
      {/* Left Column: Headings, Links & Capabilities Navigation */}
      <div className="lg:col-span-4 xl:col-span-4 flex flex-col justify-between h-full py-1 lg:py-2">
        <div>
          <h3 className="text-2xl sm:text-3xl lg:text-[32px] font-bold text-white tracking-tight leading-[1.2]">{translate("Design the agent. Direct the work.")}</h3>

          <p className="mt-3 text-sm sm:text-[15px] text-zinc-400 font-normal leading-relaxed max-w-sm">{translate("Feed it your brand book, your references, your workflow. The agent learns your world and works the way you do.")}</p>

          <a
            href="#build-agent"
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-zinc-200 transition-colors group"
          >
            <span>{translate("Build your agent")}</span>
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

      {/* Right Column: 2x2 Beauty Models + Floating Clean White Agent Chat Window */}
      <div className="lg:col-span-8 xl:col-span-8 relative h-[380px] sm:h-[480px] lg:h-[540px] flex items-center overflow-hidden">
        {/* Background 2x2 Gallery Grid */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 w-full h-full py-2">
          {/* Portrait 1: Healthy Glow Model */}
          <div className="relative rounded-2xl overflow-hidden border border-white/10 shadow-lg bg-zinc-900 group">
            <img
              src="/images/hero/hero-skincare-model.jpg"
              alt={translate("Skincare Model Portrait")}
              className="w-full h-full object-cover filter brightness-[0.92] contrast-[1.05]"
            />
          </div>

          {/* Portrait 2: Editorial Routine Flatlay */}
          <div className="relative rounded-2xl overflow-hidden border border-white/10 shadow-lg bg-zinc-900 group">
            <img
              src="/images/inspiration/routine-flatlay.jpg"
              alt={translate("Ceramide Skincare Routine Flatlay")}
              className="w-full h-full object-cover filter brightness-[0.92] contrast-[1.05]"
            />
          </div>

          {/* Portrait 3: Moisturizer Swirl Formulation */}
          <div className="relative rounded-2xl overflow-hidden border border-white/10 shadow-lg bg-zinc-900 group">
            <img
              src="/images/inspiration/moisturizer-texture.jpg"
              alt={translate("Hydrating Cream Texture")}
              className="w-full h-full object-cover filter brightness-[0.92] contrast-[1.05]"
            />
          </div>

          {/* Portrait 4: Facial Mask Studio Shot */}
          <div className="relative rounded-2xl overflow-hidden border border-white/10 shadow-lg bg-zinc-900 group">
            <img
              src="/images/inspiration/facial-mask-routine.jpg"
              alt={translate("Beauty Mask Campaign Routine")}
              className="w-full h-full object-cover filter brightness-[0.92] contrast-[1.05]"
            />
          </div>
        </div>

        {/* Floating Crisp White Agent Chat Card (Exact Match to Reference) */}
        <div className="absolute top-3 right-2 sm:top-6 sm:right-6 bottom-3 sm:bottom-6 z-20 w-[95%] sm:w-[350px] lg:w-[380px] rounded-3xl bg-white text-stone-900 shadow-2xl p-4 sm:p-5 flex flex-col justify-between border border-stone-200/80">
          {/* Agent Header */}
          <div className="flex items-center justify-between pb-3 border-b border-stone-100">
            <div className="flex items-center gap-1.5 font-semibold text-xs sm:text-sm text-stone-900 cursor-pointer">
              <span>{translate("Skincare Campaign Agent")}</span>
              <ChevronDown className="w-3.5 h-3.5 text-stone-500" />
            </div>

            <div className="flex items-center gap-2 text-stone-400">
              <Plus className="w-3.5 h-3.5 hover:text-stone-700 cursor-pointer" />
              <History className="w-3.5 h-3.5 hover:text-stone-700 cursor-pointer" />
              <Columns2 className="w-3.5 h-3.5 hover:text-stone-700 cursor-pointer" />
            </div>
          </div>

          {/* Chat Messages Body */}
          <div className="my-auto space-y-3 py-2">
            {/* User Bubble */}
            <div className="flex justify-end">
              <div className="bg-[#F4F4F5] text-stone-800 text-xs px-3.5 py-2 rounded-2xl rounded-tr-sm max-w-[85%] leading-relaxed font-normal">{translate("Generate 4 campaign images in our brand style")}</div>
            </div>

            {/* Agent Progress Steps */}
            <div className="space-y-1.5 text-[11px] text-stone-600 pl-1">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#DB2777] fill-[#FCE7F3]" />
                <span>{translate("Reading ceramide_brand_book.md...")}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#DB2777] fill-[#FCE7F3]" />
                <span>{translate("Running Skincare Image generation node...")}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#DB2777] fill-[#FCE7F3]" />
                <span>{translate("Applying color palette and luminous tone...")}</span>
              </div>
            </div>

            {/* Agent Text Response */}
            <div className="text-xs text-stone-700 leading-relaxed pl-1">{translate("Done. 4 images placed on your canvas with brand guidelines applied. Ready to upscale further or iterate.")}</div>
          </div>

          {/* Bottom Chat Input Bar */}
          <div className="bg-[#F4F4F5] rounded-2xl p-2 sm:p-2.5 flex flex-col gap-2 border border-stone-200/50">
            <div className="text-xs text-stone-400 pl-1 select-none">{translate("Ask me anything...")}</div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-stone-400">
                <div className="p-1 rounded-full hover:bg-stone-200 cursor-pointer transition-colors">
                  <Plus className="w-3.5 h-3.5" />
                </div>
                <div className="p-1 rounded-full hover:bg-stone-200 cursor-pointer transition-colors">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="p-1 rounded-full hover:bg-stone-200 text-stone-400 cursor-pointer transition-colors">
                  <Mic className="w-3.5 h-3.5" />
                </div>
                <button
                  type="button"
                  className="w-7 h-7 rounded-full bg-[#FE2C55] hover:bg-[#ff4065] text-white flex items-center justify-center transition-transform active:scale-95 shadow-sm shadow-[#FE2C55]/30"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AgentsScene;
