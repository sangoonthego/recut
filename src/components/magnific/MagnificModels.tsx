import { useLandingLanguage } from '@/features/landing-language';
import React, { useState } from 'react';
import { Sparkles, ArrowRight, Cpu, Video, Image as ImageIcon } from 'lucide-react';

interface ModelItem {
  id: string;
  name: string;
  provider: string;
  category: 'image' | 'video' | 'multimodal';
  tag: string;
  badge?: string;
  description: string;
  specs: string[];
  gradient: string;
}

const MODELS_DATA: ModelItem[] = [
  {
    id: 'cogvideox',
    name: 'CogVideoX',
    provider: 'THUDM / Zhipu AI',
    category: 'multimodal',
    tag: 'Controlled Video Generation',
    badge: 'PRIMARY',
    description:
      'An open video generation backbone suitable for controlled text-to-video and image-conditioned generation in ReCut variant workflows.',
    specs: [
      'Text-to-video',
      'Image-conditioned generation',
      'LoRA adaptation',
    ],
    gradient: 'from-amber-500/20 via-rose-500/10 to-transparent',
  },
  {
    id: 'wan',
    name: 'Wan',
    provider: 'Alibaba',
    category: 'multimodal',
    tag: 'Reference-Guided Video',
    badge: 'PRIMARY',
    description:
      'A flexible video generation family for text-to-video, image-to-video, and reference-guided creative variant generation.',
    specs: [
      'Text-to-video',
      'Image-to-video',
      'Reference-guided control',
    ],
    gradient: 'from-blue-500/20 via-cyan-500/10 to-transparent',
  },
  {
    id: 'opensora',
    name: 'OpenSora',
    provider: 'OpenSora Project',
    category: 'video',
    tag: 'Open Video Research',
    badge: 'RESEARCH',
    description:
      'An open research-oriented video generation stack for experimenting with controllable generation and modular video synthesis.',
    specs: [
      'Text-conditioned video',
      'Open research stack',
      'Modular experimentation',
    ],
    gradient: 'from-purple-500/20 via-pink-500/10 to-transparent',
  },
  {
    id: 'stable-video-diffusion',
    name: 'Stable Video Diffusion',
    provider: 'Stability AI',
    category: 'video',
    tag: 'Image-to-Video',
    description:
      'An image-to-video foundation model useful for animating product images and reference frames while preserving the original visual context.',
    specs: [
      'Image-to-video',
      'Reference-frame conditioning',
      'Product asset animation',
    ],
    gradient: 'from-emerald-500/20 via-teal-500/10 to-transparent',
  },
  {
    id: 'hunyuanvideo',
    name: 'HunyuanVideo',
    provider: 'Tencent',
    category: 'video',
    tag: 'High-Fidelity Video',
    badge: 'QUALITY',
    description:
      'A high-capacity video generation model suited to realistic motion, detailed scenes, and quality-focused creative variant generation.',
    specs: [
      'High-fidelity generation',
      'Text-to-video',
      'Detailed motion synthesis',
    ],
    gradient: 'from-rose-500/20 via-red-500/10 to-transparent',
  },
  {
    id: 'ltx-video',
    name: 'LTX-Video',
    provider: 'Lightricks',
    category: 'multimodal',
    tag: 'Fast Video Iteration',
    badge: 'FAST',
    description:
      'A video generation and editing model suited to rapid experimentation, localized remakes, and repeated controlled variant creation.',
    specs: [
      'Fast generation',
      'Video editing',
      'Rapid iteration',
    ],
    gradient: 'from-indigo-500/20 via-violet-500/10 to-transparent',
  },
];

export function MagnificModels() {
  const { translate } = useLandingLanguage();
  const [filter, setFilter] = useState<'all' | 'image' | 'video'>('all');

  const filteredModels = MODELS_DATA.filter((m) => {
    if (filter === 'all') return true;
    if (filter === 'image') return m.category === 'image' || m.category === 'multimodal';
    if (filter === 'video') return m.category === 'video';
    return true;
  });

  return (
    <section id="models" className="w-full bg-white py-20 border-t border-black/5">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 xl:px-12">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/5 text-xs font-semibold text-[#1C1917] mb-3">
              <Cpu className="w-3.5 h-3.5 text-[#FE2C55]" />
              <span>{translate("Multi-Model Foundation")}</span>
            </div>
            <h2 className="text-3xl sm:text-4xl lg:text-[44px] font-bold text-[#1C1917] tracking-tight leading-[1.15]">{translate("With all the latest models")}</h2>
            <p className="mt-3 text-base sm:text-lg text-[#57534E] leading-relaxed">{translate("Get access to the world's leading AI research labs and cutting-edge image and video models in one unified studio subscription.")}</p>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 p-1 bg-black/5 rounded-full w-fit">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${filter === 'all'
                  ? 'bg-[#FE2C55] text-white shadow-sm shadow-[#FE2C55]/25'
                  : 'text-[#57534E] hover:text-[#FE2C55]'
                }`}
            >{translate("All Models (")}{MODELS_DATA.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('image')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 ${filter === 'image'
                  ? 'bg-[#FE2C55] text-white shadow-sm shadow-[#FE2C55]/25'
                  : 'text-[#57534E] hover:text-[#FE2C55]'
                }`}
            >
              <ImageIcon className="w-3 h-3" />
              <span>{translate("Image")}</span>
            </button>
            <button
              type="button"
              onClick={() => setFilter('video')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 ${filter === 'video'
                  ? 'bg-[#FE2C55] text-white shadow-sm shadow-[#FE2C55]/25'
                  : 'text-[#57534E] hover:text-[#FE2C55]'
                }`}
            >
              <Video className="w-3 h-3" />
              <span>Video</span>
            </button>
          </div>
        </div>

        {/* Model Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredModels.map((model) => (
            <div
              key={model.id}
              className="group relative rounded-2xl bg-white border border-black/8 p-6 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between overflow-hidden"
            >
              {/* Subtle Ambient Gradient Header */}
              <div
                className={`absolute top-0 left-0 right-0 h-32 bg-gradient-to-b ${model.gradient} pointer-events-none opacity-50 group-hover:opacity-100 transition-opacity`}
              />

              <div className="relative z-10">
                {/* Header Row */}
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-xs font-mono font-medium text-[#78716C] uppercase tracking-wider">
                    {translate(model.provider)}
                  </span>
                  {model.badge && (
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${model.badge === 'HOT' || model.badge === 'NEW'
                          ? 'bg-[#FE2C55]/10 text-[#FE2C55] border border-[#FE2C55]/20'
                          : 'bg-[#FE2C55] text-white shadow-xs shadow-[#FE2C55]/25'
                        }`}
                    >
                      {translate(model.badge)}
                    </span>
                  )}
                </div>

                {/* Model Title & Tag */}
                <h3 className="text-xl font-bold text-[#1C1917] tracking-tight group-hover:text-[#FE2C55] transition-colors">
                  {translate(model.name)}
                </h3>
                <div className="text-xs font-medium text-[#57534E] mt-0.5 flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-amber-500" />
                  <span>{translate(model.tag)}</span>
                </div>

                {/* Description */}
                <p className="mt-3 text-sm text-[#57534E] leading-relaxed">
                  {translate(model.description)}
                </p>
              </div>

              {/* Specs & Launch CTA */}
              <div className="relative z-10 mt-6 pt-4 border-t border-black/5">
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {model.specs.map((spec) => (
                    <span
                      key={spec}
                      className="text-[11px] font-medium px-2 py-0.5 rounded bg-black/5 text-[#57534E]"
                    >
                      {translate(spec)}
                    </span>
                  ))}
                </div>

                <button
                  type="button"
                  className="w-full h-9 rounded-lg bg-black/5 hover:bg-[#FE2C55] hover:text-white text-black font-semibold text-xs flex items-center justify-center gap-2 transition-all duration-200 hover:shadow-md hover:shadow-[#FE2C55]/20"
                >
                  <span>{translate("Open in Canvas")}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default MagnificModels;
