import { useLandingLanguage } from '@/features/landing-language';
import React, { useState } from 'react';
import {
  Wrench,
  ArrowRight,
  Check,
} from 'lucide-react';

interface ToolItem {
  id: string;
  name: string;
  category: 'image' | 'video' | 'audio' | '3d';
  tagline: string;
  description: string;
  badge?: string;
  image: string;
  features: string[];
}

const TOOLS_DATA: ToolItem[] = [
  {
    id: 'product-dna',
    name: 'Product DNA Extractor',
    category: 'image',
    tagline: 'Turn product assets into structured creative intelligence',
    description:
      'Extract product benefits, claims, ingredients, visual cues, audience signals, and supporting evidence from product pages and assets.',
    badge: 'CORE',
    image: '/images/inspiration/botanical-set.jpg',
    features: [
      'Benefit & claim extraction',
      'Product visual understanding',
      'Structured Product DNA',
    ],
  },
  {
    id: 'creative-analyzer',
    name: 'Creative Analyzer',
    category: 'video',
    tagline: 'Understand every part of a short-form creative',
    description:
      'Break Beauty and Skincare videos into scenes, speech, captions, product moments, motion, and functional roles for structured creative analysis.',
    badge: 'CORE',
    image: '/images/inspiration/serum-application.jpg',
    features: [
      'Multimodal video parsing',
      'Functional Timeline',
      'Scene, ASR & OCR analysis',
    ],
  },
  {
    id: 'controlled-video-generator',
    name: 'Controlled Video Generator',
    category: 'video',
    tagline: 'Generate variants around one focused creative change',
    description:
      'Create short-form video variants from an approved script and intervention plan while keeping non-target creative variables as stable as possible.',
    badge: 'GENERATION',
    image: '/images/inspiration/facial-mask-routine.jpg',
    features: [
      'ONE Intervention workflow',
      'Controlled video variants',
      'Reference-guided generation',
    ],
  },
  {
    id: 'smart-remake',
    name: 'Localized Smart Remake',
    category: 'video',
    tagline: 'Change only what needs to change',
    description:
      'Remake the selected creative region or element while preserving useful parts of the original video whenever the edit can be localized.',
    badge: 'OPTIMIZER',
    image: '/images/inspiration/moisturizer-texture.jpg',
    features: [
      'Localized creative editing',
      'Locked-variable preservation',
      'Targeted intervention execution',
    ],
  },
  {
    id: 'variant-validator',
    name: 'Variant Validator',
    category: 'video',
    tagline: 'Check that each variant changes what you intended',
    description:
      'Compare generated variants against the control creative and intervention plan to detect unintended changes before export or testing.',
    image: '/images/hero/hero-skincare-model.jpg',
    features: [
      'Intervention consistency checks',
      'Locked-variable comparison',
      'PASS / WARNING / FAIL validation',
    ],
  },
  {
    id: 'voiceover-studio',
    name: 'Voiceover Studio',
    category: 'audio',
    tagline: 'Turn approved scripts into ready-to-use voice tracks',
    description:
      'Generate and prepare voiceover audio for short-form creative scripts while keeping timing aligned with scenes, hooks, demonstrations, and calls to action.',
    image: '/images/inspiration/clay-mask-routine.jpg',
    features: [
      'Script-to-speech',
      'Scene-aligned timing',
      'Voiceover-ready audio export',
    ],
  },
];

export function MagnificToolSelector() {
  const { translate } = useLandingLanguage();
  const [activeCategory, setActiveCategory] = useState<'all' | 'image' | 'video' | 'audio'>('all');
  const [selectedToolId, setSelectedToolId] = useState<string>('product-dna');

  const filteredTools = TOOLS_DATA.filter((t) => {
    if (activeCategory === 'all') return true;
    return t.category === activeCategory;
  });

  const selectedTool = TOOLS_DATA.find((t) => t.id === selectedToolId) || TOOLS_DATA[0];

  return (
    <section id="tool-selector" className="w-full bg-white py-20 border-t border-black/5">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 xl:px-12">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/5 text-xs font-semibold text-[#1C1917] mb-3">
              <Wrench className="w-3.5 h-3.5 text-[#FE2C55]" />
              <span>{translate("Creative Toolkit")}</span>
            </div>
            <h2 className="text-3xl sm:text-4xl lg:text-[44px] font-bold text-[#1C1917] tracking-tight leading-[1.15]">{translate("Pick a tool, start creating")}</h2>
            <p className="mt-3 text-base sm:text-lg text-[#57534E] leading-relaxed">{translate("Extract, analyze, generate, remake, and validate with precision studio controls designed for high-growth beauty and skincare brands.")}</p>
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-1.5 p-1 bg-black/5 rounded-full w-fit">
            {[
              { id: 'all', label: 'All Tools' },
              { id: 'image', label: 'Image' },
              { id: 'video', label: 'Video' },
              { id: 'audio', label: 'Audio' },
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id as 'all' | 'image' | 'video' | 'audio')}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${activeCategory === cat.id
                    ? 'bg-[#FE2C55] text-white shadow-sm shadow-[#FE2C55]/25'
                    : 'text-[#57534E] hover:text-[#FE2C55]'
                  }`}
              >
                {translate(cat.label)}
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Master-Detail Showcase */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Column: Tool Cards List (col-span-5) */}
          <div className="lg:col-span-5 space-y-3">
            {filteredTools.map((tool) => {
              const isSelected = tool.id === selectedTool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => setSelectedToolId(tool.id)}
                  className={`w-full text-left p-4 sm:p-5 rounded-2xl transition-all duration-200 border flex items-start justify-between gap-4 ${isSelected
                      ? 'bg-white border-black/20 shadow-md ring-1 ring-black/5'
                      : 'bg-white/60 border-black/5 hover:bg-white hover:border-black/15 shadow-sm'
                    }`}
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-bold text-base text-[#1C1917]">{translate(tool.name)}</span>
                      {tool.badge && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FE2C55]/10 text-[#FE2C55]">
                          {translate(tool.badge)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-[#57534E] line-clamp-2">{translate(tool.tagline)}</p>
                  </div>

                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-transform ${isSelected ? 'bg-[#FE2C55] text-white scale-110 shadow-sm shadow-[#FE2C55]/30' : 'bg-black/5 text-[#78716C]'
                      }`}
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Column: Selected Tool Detail Stage (col-span-7) */}
          <div className="lg:col-span-7 rounded-3xl bg-[#18181B] text-white border border-white/10 p-6 sm:p-8 flex flex-col justify-between shadow-2xl relative overflow-hidden">
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-mono uppercase tracking-widest text-[#FE2C55] font-semibold">{translate("ACTIVE STUDIO TOOL")}</span>
                <span className="text-xs text-zinc-400 font-mono">{translate("v4.8 Studio Build")}</span>
              </div>

              <h3 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                {translate(selectedTool.name)}
              </h3>
              <p className="mt-3 text-sm sm:text-base text-zinc-300 leading-relaxed max-w-xl">
                {translate(selectedTool.description)}
              </p>

              {/* Tool Feature Bullets */}
              <div className="mt-6 flex flex-wrap gap-2">
                {selectedTool.features.map((feat) => (
                  <div
                    key={feat}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 border border-white/10 text-xs text-white"
                  >
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{translate(feat)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Visual Canvas Display */}
            <div className="mt-8 rounded-2xl overflow-hidden border border-white/15 bg-black relative group shadow-inner">
              <img
                src={selectedTool.image}
                alt={translate(selectedTool.name)}
                loading="lazy"
                decoding="async"
                className="w-full h-56 sm:h-72 object-cover object-center group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex items-end p-6 justify-between">
                <div>
                  <div className="text-xs text-zinc-400 font-mono">{translate("Live Preset Output")}</div>
                  <div className="text-sm font-semibold text-white">{translate("Full Resolution Mastering")}</div>
                </div>

                <a
                  href="#signup"
                  className="bg-white text-black font-semibold text-xs h-9 px-4 rounded-lg hover:bg-white/90 active:scale-[0.98] transition-all flex items-center gap-1.5 shadow-lg"
                >
                  <span>{translate("Launch Tool")}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default MagnificToolSelector;
