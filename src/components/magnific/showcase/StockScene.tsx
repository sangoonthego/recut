import { useLandingLanguage } from '@/features/landing-language';
import React, { useState } from 'react';
import {
  Image as ImageIcon,
  Sparkles,
  FileCode,
  LayoutTemplate,
  Video,
  Smile,
  Search,
} from 'lucide-react';

const CAPABILITIES = [
  {
    id: 'photos',
    label: 'Photos',
    icon: ImageIcon,
    description: 'Millions of high-quality images.',
  },
  { id: 'vectors', label: 'Vectors & illustrations', icon: Sparkles },
  { id: 'psd', label: 'PSD', icon: FileCode },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  { id: 'video', label: 'Video', icon: Video },
  { id: 'icons', label: 'Icons', icon: Smile },
];

export function StockScene() {
  const { translate } = useLandingLanguage();
  const [activeCap, setActiveCap] = useState('photos');

  return (
    <div className="w-full h-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center select-none">
      {/* Left Column: Headings & Stock Asset Types */}
      <div className="lg:col-span-4 xl:col-span-4 flex flex-col justify-between h-full py-1 lg:py-2">
        <div>
          <h3 className="text-2xl sm:text-3xl lg:text-[32px] font-bold text-white tracking-tight leading-[1.2]">{translate("The world's creative library. Ready to use.")}</h3>

          <p className="mt-3 text-sm sm:text-[15px] text-zinc-400 font-normal leading-relaxed max-w-sm">{translate("250M+ photos, vectors, icons, and templates. Licensed for commercial use, connected to every workflow on ReCut.")}</p>

          <a
            href="#stock-library"
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-zinc-200 transition-colors group"
          >
            <span>{translate("More info")}</span>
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

      {/* Right Column: Search Bar + Floating Overlapping Skincare Stock Cards Collage */}
      <div className="lg:col-span-8 xl:col-span-8 relative h-[380px] sm:h-[480px] lg:h-[540px] flex flex-col justify-center items-center overflow-hidden">
        {/* Translucent Search Bar at Top */}
        <div className="w-full max-w-[440px] z-20 mb-3 sm:mb-4 px-4 py-2.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-zinc-300 text-xs flex items-center gap-2.5 shadow-lg">
          <Search className="w-4 h-4 text-zinc-400" />
          <span className="text-zinc-400 font-normal">{translate("Search 250M+ beauty & skincare assets...")}</span>
        </div>

        {/* Overlapping Collage Layout (Faithful to Magnific Stock Scene) */}
        <div className="relative w-full max-w-[560px] h-[320px] sm:h-[400px]">
          {/* Card 1: Smiling Radiant Skin Model (Top-Left) */}
          <div className="absolute top-2 left-4 sm:left-8 w-[170px] sm:w-[220px] h-[190px] sm:h-[240px] rounded-2xl overflow-hidden border border-white/15 shadow-2xl z-10 hover:z-30 hover:scale-105 transition-all duration-300 group">
            <img
              src="/images/hero/hero-skincare-model.jpg"
              alt={translate("Radiant Skincare Model")}
              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
          </div>

          {/* Card 2: Glassmorphic Logo/Badge (Top-Right) */}
          <div className="absolute top-0 right-8 sm:right-16 w-[120px] sm:w-[140px] h-[120px] sm:h-[140px] rounded-3xl bg-white/15 backdrop-blur-xl border border-white/25 p-4 shadow-xl z-20 flex flex-col justify-between hover:scale-105 transition-all duration-300">
            <div className="text-3xl sm:text-4xl font-black text-white/90 tracking-tighter italic">
              Re
            </div>
            <div className="text-[10px] sm:text-xs font-semibold text-white/80 uppercase tracking-wider">{translate("Stock Studio")}</div>
          </div>

          {/* Card 3: Ceramide Moisturizer Jar (Middle-Right) */}
          <div className="absolute top-16 sm:top-20 right-2 sm:right-6 w-[160px] sm:w-[200px] h-[180px] sm:h-[220px] rounded-2xl overflow-hidden border border-white/15 shadow-2xl z-15 bg-[#F2E8E1] hover:z-30 hover:scale-105 transition-all duration-300 group">
            <img
              src="/images/hero/hero-cream-jar.jpg"
              alt={translate("Ceramide Moisturizer Jar")}
              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
            />
          </div>

          {/* Card 4: Swirl Whipped Cream Texture (Bottom-Center) */}
          <div className="absolute bottom-2 sm:bottom-4 left-1/4 -translate-x-4 w-[160px] sm:w-[210px] h-[140px] sm:h-[180px] rounded-2xl overflow-hidden border border-white/15 shadow-2xl z-25 bg-stone-900 hover:z-30 hover:scale-105 transition-all duration-300 group">
            <img
              src="/images/inspiration/moisturizer-texture.jpg"
              alt={translate("Hydrating Cream Formulation")}
              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
            />
          </div>

          {/* Card 5: Botanical Skincare Bottles (Bottom-Right Background Peek) */}
          <div className="absolute bottom-0 right-0 w-[140px] sm:w-[180px] h-[150px] sm:h-[190px] rounded-2xl overflow-hidden border border-white/10 shadow-lg z-5 opacity-70">
            <img
              src="/images/inspiration/botanical-set.jpg"
              alt={translate("Botanical Beauty Bottles")}
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export default StockScene;
