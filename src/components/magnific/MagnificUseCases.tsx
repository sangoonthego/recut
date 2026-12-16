import { useLandingLanguage } from '@/features/landing-language';
import React, { useState } from 'react';
import { Target, ArrowRight } from 'lucide-react';

interface UseCaseItem {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  metric: string;
  metricLabel: string;
  image: string;
  tags: string[];
}

const USE_CASES_DATA: UseCaseItem[] = [
  {
    id: 'product-launch',
    category: 'Product Launch',
    title: 'Turn product context into a test-ready Beauty creative',
    subtitle:
      'Start from a product link or brief, extract Product DNA, define the creative direction, and build short-form concepts, scripts, and controlled variants around the same product story.',
    metric: '7-step',
    metricLabel: 'Structured Generation workflow',
    image: '/images/inspiration/botanical-set.jpg',
    tags: [
      'Product DNA',
      'Creative Angles',
      'Controlled Variants',
    ],
  },
  {
    id: 'creative-optimization',
    category: 'Creative Optimization',
    title: 'Find where a creative is weak before remaking it',
    subtitle:
      'Break an existing Beauty ad into functional regions, align the timeline with available performance or reference evidence, and surface a focused weak-region hypothesis with supporting context.',
    metric: '1',
    metricLabel: 'Focused intervention at a time',
    image: '/images/inspiration/serum-application.jpg',
    tags: [
      'Weak Region',
      'Evidence Alignment',
      'Creative Diagnosis',
    ],
  },
  {
    id: 'smart-remake',
    category: 'Smart Remake',
    title: 'Change only the part that needs to change',
    subtitle:
      'Preserve the useful parts of the original creative and apply a localized edit to the selected hook, product reveal, demo, proof, caption, or CTA whenever possible.',
    metric: '1 change',
    metricLabel: 'Per controlled creative test',
    image: '/images/hero/hero-cream-jar.jpg',
    tags: [
      'Localized Editing',
      'Locked Variables',
      'ONE Intervention',
    ],
  },
  {
    id: 'variant-testing',
    category: 'Controlled Testing',
    title: 'Create variants that test the same creative hypothesis',
    subtitle:
      'Generate comparable executions around one intervention while keeping other creative variables as stable as possible, making the resulting test easier to review and learn from.',
    metric: 'A/B',
    metricLabel: 'Controlled variant comparison',
    image: '/images/inspiration/facial-mask-routine.jpg',
    tags: [
      'Variant Comparison',
      'Hypothesis Testing',
      'Export for Testing',
    ],
  },
];

export function MagnificUseCases() {
  const { translate } = useLandingLanguage();
  const [activeCase, setActiveCase] = useState<string>('product-launch');

  const selectedCase = USE_CASES_DATA.find((c) => c.id === activeCase) || USE_CASES_DATA[0];

  return (
    <section id="use-cases" className="w-full bg-white py-20 border-t border-black/5">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 xl:px-12">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/5 text-xs font-semibold text-[#1C1917] mb-3">
              <Target className="w-3.5 h-3.5 text-[#FE2C55]" />
              <span>{translate("Creative Impact")}</span>
            </div>
            <h2 className="text-3xl sm:text-4xl lg:text-[44px] font-bold text-[#1C1917] tracking-tight leading-[1.15]">{translate("From product shot to high-converting creative")}</h2>
            <p className="mt-3 text-base sm:text-lg text-[#57534E] leading-relaxed">{translate("Leading beauty brands, skincare growth teams, and creative agencies rely on ReCut to produce, validate, and scale high-performing short-form ads.")}</p>
          </div>

          <a
            href="#signup"
            className="inline-flex items-center gap-2 text-sm font-semibold text-black hover:text-[#FE2C55] transition-colors group"
          >
            <span>{translate("Start creating")}</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </a>
        </div>

        {/* Tab Buttons */}
        <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-8 no-scrollbar">
          {USE_CASES_DATA.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveCase(item.id)}
              className={`px-5 py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap transition-all duration-200 ${activeCase === item.id
                ? 'bg-[#FE2C55] text-white shadow-md shadow-[#FE2C55]/25'
                : 'bg-white text-[#57534E] hover:text-[#FE2C55] border border-black/8 hover:border-[#FE2C55]/20'
                }`}
            >
              {translate(item.category)}
            </button>
          ))}
        </div>

        {/* Active Showcase Card */}
        <div className="rounded-3xl bg-white border border-black/8 shadow-lg overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Text & Metrics Column (col-span-6) */}
          <div className="lg:col-span-6 p-8 sm:p-12 flex flex-col justify-between">
            <div>
              <div className="inline-block px-3 py-1 rounded-md bg-[#FE2C55]/10 text-[#FE2C55] font-mono text-xs font-semibold mb-4">{translate("CASE STUDY — ")}{translate(selectedCase.category).toUpperCase()}
              </div>

              <h3 className="text-2xl sm:text-3xl font-bold text-[#1C1917] tracking-tight leading-[1.2]">
                {translate(selectedCase.title)}
              </h3>

              <p className="mt-4 text-base text-[#57534E] leading-relaxed">
                {translate(selectedCase.subtitle)}
              </p>

              {/* Tags */}
              <div className="mt-6 flex flex-wrap gap-2">
                {selectedCase.tags.map((tag) => (
                  <span
                    key={tag}
                    className="text-xs font-medium px-3 py-1 rounded-full bg-black/5 text-[#57534E]"
                  >
                    {translate(tag)}
                  </span>
                ))}
              </div>
            </div>

            {/* Impact Metric & CTA */}
            <div className="mt-10 pt-8 border-t border-black/5 flex items-end justify-between gap-4">
              <div>
                <div className="text-4xl sm:text-5xl font-black text-[#1C1917] tracking-tight">
                  {translate(selectedCase.metric)}
                </div>
                <div className="text-xs sm:text-sm text-[#78716C] mt-1 font-medium">
                  {translate(selectedCase.metricLabel)}
                </div>
              </div>

              <a
                href="#signup"
                className="bg-[#FE2C55] hover:bg-[#ff4065] active:scale-[0.98] text-white font-semibold text-xs sm:text-sm h-11 px-6 rounded-xl transition-all flex items-center gap-2 shadow-md shadow-[#FE2C55]/25 shrink-0"
              >
                <span>{translate("Launch Workflow")}</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>
          </div>

          {/* Visual Showcase Media Column (col-span-6) */}
          <div className="lg:col-span-6 bg-zinc-950 relative min-h-[320px] lg:min-h-[480px] h-full overflow-hidden">
            <img
              src={selectedCase.image}
              alt={translate(selectedCase.title)}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover object-center transition-all duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />
          </div>
        </div>
      </div>
    </section>
  );
}

export default MagnificUseCases;
