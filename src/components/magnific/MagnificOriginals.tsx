import { useLandingLanguage } from '@/features/landing-language';
import React, { useState } from 'react';
import { Film, ArrowRight, Play, Award } from 'lucide-react';

interface OriginalFilm {
  id: string;
  title: string;
  creator: string;
  award: string;
  duration: string;
  image: string;
  description: string;
  category: string;
}

const ORIGINALS_DATA: OriginalFilm[] = [
  {
    id: 'serum-product-launch',
    title: 'Glow Serum Launch',
    creator: 'Built with ReCut Generation',
    award: 'Generation Study',
    duration: '0m 24s',
    image: '/images/inspiration/serum-application.jpg',
    description:
      'A short-form serum creative built from Product DNA, creative angles, and an approved script before generating controlled video variants.',
    category: 'Product Launch',
  },
  {
    id: 'sunscreen-hook-remake',
    title: 'Sunscreen Hook Remake',
    creator: 'Optimized with ReCut',
    award: 'ONE Intervention',
    duration: '0m 18s',
    image: '/images/inspiration/desert-sunscreen.jpg',
    description:
      'An existing sunscreen ad reworked around one focused hypothesis: strengthen the opening hook while keeping the remaining creative structure stable.',
    category: 'Smart Remake',
  },
  {
    id: 'moisturizer-product-reveal',
    title: 'Earlier Product Reveal',
    creator: 'Diagnosed with ReCut Optimizer',
    award: 'Controlled Variant',
    duration: '0m 21s',
    image: '/images/inspiration/moisturizer-texture.jpg',
    description:
      'A moisturizer creative variant that moves the product reveal earlier while preserving the original offer, proof, CTA, and overall visual direction.',
    category: 'Creative Optimization',
  },
];

export function MagnificOriginals() {
  const { translate } = useLandingLanguage();
  const [playingId, setPlayingId] = useState<string | null>(null);

  return (
    <section id="gallery" className="w-full bg-white py-20 border-t border-black/5">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 xl:px-12">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/5 text-xs font-semibold text-[#1C1917] mb-3">
              <Film className="w-3.5 h-3.5 text-[#FE2C55]" />
              <span>{translate("ReCut Creative Studies")}</span>
            </div>
            <h2 className="text-3xl sm:text-4xl lg:text-[44px] font-bold text-[#1C1917] tracking-tight leading-[1.15]">{translate("Made with ReCut")}</h2>
            <p className="mt-3 text-base sm:text-lg text-[#57534E] leading-relaxed">{translate("Explore Beauty & Skincare creatives generated, diagnosed, and remade through focused ReCut workflows.")}</p>
          </div>

          <a
            href="#explore-originals"
            className="inline-flex items-center gap-2 text-sm font-semibold text-black hover:text-[#FE2C55] transition-colors group"
          >
            <span>{translate("Explore all creative studies")}</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </a>
        </div>

        {/* Originals Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {ORIGINALS_DATA.map((film) => (
            <div
              key={film.id}
              className="group rounded-3xl bg-white border border-black/8 overflow-hidden shadow-sm hover:shadow-2xl transition-all duration-300 flex flex-col justify-between"
            >
              {/* Media Container with Overlay Play Button */}
              <div className="relative aspect-[16/10] bg-zinc-950 overflow-hidden cursor-pointer">
                <img
                  src={film.image}
                  alt={translate(film.title)}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-90 group-hover:opacity-100"
                />

                <div className="absolute inset-0 bg-black/30 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => setPlayingId(film.id === playingId ? null : film.id)}
                    className="w-14 h-14 rounded-full bg-white/90 group-hover:bg-white text-black flex items-center justify-center shadow-xl group-hover:scale-110 active:scale-95 transition-all"
                  >
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </button>
                </div>

                <div className="absolute top-4 left-4 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-[11px] font-medium text-white border border-white/10">
                  <Award className="w-3 h-3 text-amber-400" />
                  <span>{translate(film.award)}</span>
                </div>

                <div className="absolute bottom-4 right-4 px-2 py-0.5 rounded bg-black/70 text-[10px] font-mono font-medium text-white">
                  {translate(film.duration)}
                </div>
              </div>

              {/* Text Info */}
              <div className="p-6 sm:p-7 flex flex-col justify-between flex-1">
                <div>
                  <div className="text-xs font-semibold text-[#FE2C55] uppercase tracking-wider mb-1">
                    {translate(film.category)}
                  </div>
                  <h3 className="text-xl font-bold text-[#1C1917] tracking-tight group-hover:text-[#FE2C55] transition-colors">
                    {translate(film.title)}
                  </h3>
                  <div className="text-xs text-[#78716C] mt-0.5 font-medium">
                    {translate(film.creator)}
                  </div>
                  <p className="mt-3 text-sm text-[#57534E] leading-relaxed">
                    {translate(film.description)}
                  </p>
                </div>

                <div className="mt-6 pt-4 border-t border-black/5 flex items-center justify-between">
                  <span className="text-xs font-mono text-[#78716C]">{translate("Built with ReCut")}</span>
                  <span className="text-xs font-semibold text-black group-hover:text-[#FE2C55] flex items-center gap-1">{translate("Watch creative ")}<ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default MagnificOriginals;
