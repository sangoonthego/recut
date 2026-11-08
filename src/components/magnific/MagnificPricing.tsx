import { useLandingLanguage } from '@/features/landing-language';
import React, { useState } from 'react';
import { Check, HelpCircle, ChevronDown, Sparkles, ArrowRight, Zap } from 'lucide-react';

interface PricingTier {
  id: string;
  name: string;
  badge?: string;
  isPopular?: boolean;
  monthlyPrice: number;
  annualPrice: number;
  description: string;
  credits: string;
  features: string[];
  ctaText: string;
}

const PRICING_TIERS: PricingTier[] = [
  {
    id: 'starter',
    name: 'Starter',
    monthlyPrice: 19,
    annualPrice: 15,
    description:
      'For solo creators and marketers building short-form Beauty & Skincare creatives.',
    credits: '600 ReCut credits / month',
    features: [
      'Product DNA extraction',
      'Creative Setup & angle generation',
      'Script and storyboard generation',
      'Short-form creative generation',
      'Controlled variant creation',
      'Project export and history',
    ],
    ctaText: 'Start with Starter',
  },
  {
    id: 'pro',
    name: 'Pro',
    badge: 'MOST POPULAR',
    isPopular: true,
    monthlyPrice: 49,
    annualPrice: 39,
    description:
      'For marketers who want to generate, diagnose, and systematically improve existing creatives.',
    credits: '2,000 ReCut credits / month',
    features: [
      'Everything in Starter, plus:',
      'Weak-region creative diagnosis',
      'Performance & reference alignment',
      'ONE Intervention recommendations',
      'Localized Smart Remake',
      'More controlled variants per project',
      'Pattern Memory & extended project history',
    ],
    ctaText: 'Upgrade to ReCut Pro',
  },
  {
    id: 'team',
    name: 'Team',
    badge: 'FOR TEAMS',
    monthlyPrice: 99,
    annualPrice: 79,
    description:
      'For creative and performance teams managing multiple Beauty & Skincare projects and experiments.',
    credits: '5,000 shared ReCut credits / month',
    features: [
      'Everything in Pro, plus:',
      'Shared team workspace',
      'Shared Product DNA & creative library',
      'Centralized project review',
      'Expanded experiment history',
      'Higher generation and analysis limits',
      'Priority processing and support',
    ],
    ctaText: 'Start with Team',
  },
];

const FAQS_DATA = [
  {
    q: 'How do ReCut credits work?',
    a: 'ReCut credits are used for AI operations such as Product DNA extraction, creative analysis, generation, Smart Remake, and controlled variant creation. Credit usage can vary depending on the operation and model used, and your balance refreshes with each billing cycle.',
  },
  {
    q: 'What is the difference between Generation and Optimizer?',
    a: 'Generation starts from product context and helps you build a new Beauty or Skincare creative through Product DNA, creative setup, angles, scripts, and variants. Optimizer starts from an existing creative, identifies a weak-region hypothesis, explains the supporting evidence, and helps you apply one focused intervention.',
  },
  {
    q: 'What does ReCut Pro unlock?',
    a: 'ReCut Pro adds the deeper optimization workflow, including weak-region diagnosis, performance or reference alignment, ONE Intervention recommendations, Localized Smart Remake, additional controlled variants, and expanded Pattern Memory.',
  },
  {
    q: 'Do I need campaign performance data to use ReCut?',
    a: 'No. ReCut can use reference-based creative patterns when first-party campaign data is unavailable. If you provide observed campaign metrics, ReCut can align them with the Functional Timeline for a more metric-aware diagnosis.',
  },
  {
    q: 'Does ReCut guarantee better CTR, CVR, or ROAS?',
    a: 'No. ReCut uses creative structure, observed performance when available, and reference-based evidence to form creative hypotheses. These signals do not prove causality, so performance improvements should be validated through controlled testing whenever possible.',
  },
  {
    q: 'What happens if I run out of credits?',
    a: 'You can upgrade to a higher plan or add more usage when additional credit packs are available. Existing projects and previously generated results remain accessible according to your plan limits.',
  },
  {
    q: 'Can I use ReCut-generated creatives commercially?',
    a: 'Commercial usage depends on the rights you hold to the source assets and the terms of the underlying AI models or providers used for generation. ReCut does not automatically grant rights to third-party trademarks, copyrighted assets, or materials you do not own.',
  },
  {
    q: 'Can I change or cancel my plan?',
    a: 'Yes. You can upgrade, downgrade, or cancel your subscription from your account settings. Any final billing, renewal, and refund conditions are shown during checkout and follow the active ReCut billing policy.',
  },
];

export function MagnificPricing() {
  const { translate } = useLandingLanguage();
  const [billingCycle, setBillingCycle] = useState<'annual' | 'monthly'>('annual');
  const [planType, setPlanType] = useState<'individual' | 'teams'>('individual');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const toggleFaq = (index: number) => {
    setOpenFaqIndex(openFaqIndex === index ? null : index);
  };

  return (
    <section id="pricing" className="w-full bg-white py-24 border-t border-black/5">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 xl:px-12">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/5 text-xs font-semibold text-[#1C1917] mb-4">
            <Zap className="w-3.5 h-3.5 text-[#FE2C55]" />
            <span>{translate("Transparent Pricing")}</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-[48px] font-bold text-[#1C1917] tracking-tight leading-[1.15]">{translate("Plans that cover your needs")}</h2>
          <p className="mt-4 text-base sm:text-lg text-[#57534E] leading-relaxed">{translate("Choose the plan that fits your creative volume. Upgrade, downgrade, or cancel at any time.")}</p>

          {/* Controls: Individual/Teams & Billing Cycle */}
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
            {/* Audience Toggle */}
            <div className="flex items-center p-1 bg-black/5 rounded-full">
              <button
                type="button"
                onClick={() => setPlanType('individual')}
                className={`px-5 py-2 rounded-full text-xs font-semibold transition-all ${planType === 'individual' ? 'bg-white text-black shadow-sm' : 'text-[#57534E] hover:text-black'
                  }`}
              >{translate("Individual")}</button>
              <button
                type="button"
                onClick={() => setPlanType('teams')}
                className={`px-5 py-2 rounded-full text-xs font-semibold transition-all ${planType === 'teams' ? 'bg-white text-black shadow-sm' : 'text-[#57534E] hover:text-black'
                  }`}
              >{translate("Teams & Studios")}</button>
            </div>

            {/* Cadence Toggle */}
            <div className="flex items-center p-1 bg-black/5 rounded-full">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-5 py-2 rounded-full text-xs font-semibold transition-all ${billingCycle === 'monthly' ? 'bg-white text-black shadow-sm' : 'text-[#57534E] hover:text-black'
                  }`}
              >{translate("Monthly")}</button>
              <button
                type="button"
                onClick={() => setBillingCycle('annual')}
                className={`px-5 py-2 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 ${billingCycle === 'annual' ? 'bg-white text-black shadow-sm' : 'text-[#57534E] hover:text-black'
                  }`}
              >
                <span>{translate("Annual")}</span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#FE2C55] text-white">{translate("SAVE 25%")}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Pricing Cards Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-stretch mb-24">
          {PRICING_TIERS.map((tier) => {
            const price = billingCycle === 'annual' ? tier.annualPrice : tier.monthlyPrice;
            const multiplier = planType === 'teams' ? 2.5 : 1;
            const finalPrice = Math.round(price * multiplier);

            return (
              <div
                key={tier.id}
                className={`relative rounded-3xl p-8 flex flex-col justify-between transition-all duration-300 ${tier.isPopular
                    ? 'bg-[#18181B] text-white shadow-2xl ring-2 ring-[#FE2C55]'
                    : 'bg-white text-[#1C1917] border border-black/8 shadow-sm hover:shadow-xl'
                  }`}
              >
                {/* Popular Badge */}
                {tier.badge && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#FE2C55] text-white text-[10px] font-bold uppercase tracking-wider shadow-md">
                    {translate(tier.badge)}
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-2xl font-bold tracking-tight">{translate(tier.name)}</h3>
                    {tier.isPopular && <Sparkles className="w-5 h-5 text-[#FE2C55]" />}
                  </div>

                  <p className={`text-xs sm:text-sm mb-6 ${tier.isPopular ? 'text-zinc-400' : 'text-[#57534E]'}`}>
                    {translate(tier.description)}
                  </p>

                  {/* Price Row */}
                  <div className="flex items-baseline gap-1 mb-2">
                    <span className="text-4xl sm:text-5xl font-black tracking-tight">${finalPrice}</span>
                    <span className={`text-sm ${tier.isPopular ? 'text-zinc-400' : 'text-[#78716C]'}`}>{translate("/ month")}</span>
                  </div>
                  <div className={`text-xs mb-6 ${tier.isPopular ? 'text-zinc-400' : 'text-[#78716C]'}`}>
                    {translate(billingCycle === 'annual' ? 'Billed annually' : 'Billed monthly')}
                    {translate(planType === 'teams' && ' · 3 Seats Included')}
                  </div>

                  {/* Monthly Credits Pill */}
                  <div
                    className={`py-2 px-3.5 rounded-xl text-xs font-semibold mb-6 text-center ${tier.isPopular ? 'bg-white/10 text-white' : 'bg-black/5 text-[#1C1917]'
                      }`}
                  >
                    {translate(tier.credits)}
                  </div>

                  {/* Feature Checklist */}
                  <ul className="space-y-3 mb-8">
                    {tier.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5 text-xs sm:text-sm">
                        <Check
                          className={`w-4 h-4 shrink-0 mt-0.5 ${tier.isPopular ? 'text-[#FE2C55]' : 'text-black'
                            }`}
                        />
                        <span className={tier.isPopular ? 'text-zinc-300' : 'text-[#57534E]'}>
                          {translate(feature)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Card CTA */}
                <button
                  type="button"
                  className={`w-full h-12 rounded-xl font-semibold text-sm transition-all duration-200 flex items-center justify-center gap-2 ${tier.isPopular
                      ? 'bg-[#FE2C55] hover:bg-[#FE2C55]/90 text-white shadow-lg shadow-[#FE2C55]/20'
                      : 'bg-black hover:bg-black/90 text-white shadow-md'
                    }`}
                >
                  <span>{translate(tier.ctaText)}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Section: Answers to your top questions (FAQ) */}
        <div id="faq" className="max-w-3xl mx-auto pt-12 border-t border-black/8">
          <div className="text-center mb-12">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/5 text-xs font-semibold text-[#1C1917] mb-3">
              <HelpCircle className="w-3.5 h-3.5 text-[#FE2C55]" />
              <span>{translate("Frequently Asked Questions")}</span>
            </div>
            <h3 className="text-2xl sm:text-3xl font-bold text-[#1C1917] tracking-tight">{translate("Answers to your top questions")}</h3>
          </div>

          <div className="space-y-3 sm:space-y-4">
            {FAQS_DATA.map((faq, index) => {
              const isOpen = openFaqIndex === index;
              return (
                <div
                  key={faq.q}
                  className={`group rounded-2xl bg-white border transition-all duration-300 ease-out overflow-hidden ${
                    isOpen
                      ? 'border-[#FE2C55]/30 shadow-md ring-1 ring-[#FE2C55]/15'
                      : 'border-black/8 hover:border-black/15 shadow-sm hover:shadow-md'
                  }`}
                >
                  <button
                    type="button"
                    id={`faq-trigger-${index}`}
                    aria-expanded={isOpen}
                    aria-controls={`faq-answer-${index}`}
                    onClick={() => toggleFaq(index)}
                    className="w-full text-left p-5 sm:p-6 flex items-center justify-between gap-4 font-semibold text-base sm:text-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FE2C55] rounded-2xl"
                  >
                    <span
                      className={`transition-colors duration-200 ${
                        isOpen ? 'text-[#FE2C55]' : 'text-[#1C1917] group-hover:text-[#FE2C55]'
                      }`}
                    >
                      {translate(faq.q)}
                    </span>
                    <div
                      className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center transition-all duration-300 ease-out ${
                        isOpen
                          ? 'bg-[#FE2C55]/10 text-[#FE2C55] rotate-180'
                          : 'bg-black/5 text-zinc-400 group-hover:text-zinc-700 group-hover:bg-black/8 rotate-0'
                      }`}
                    >
                      <ChevronDown className="w-4 h-4 transition-transform duration-300" />
                    </div>
                  </button>

                  <div
                    id={`faq-answer-${index}`}
                    role="region"
                    aria-labelledby={`faq-trigger-${index}`}
                    className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                      isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div
                        className={`px-5 sm:px-6 pb-6 text-sm sm:text-base text-[#57534E] leading-relaxed border-t border-black/5 pt-4 transition-transform duration-300 ease-out ${
                          isOpen ? 'translate-y-0' : '-translate-y-1'
                        }`}
                      >
                        {translate(faq.a)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export default MagnificPricing;
