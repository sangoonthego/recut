import React, { useState } from 'react';
import { Check, HelpCircle, ChevronDown, ChevronUp, Sparkles, ArrowRight, Zap } from 'lucide-react';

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
  const [billingCycle, setBillingCycle] = useState<'annual' | 'monthly'>('annual');
  const [planType, setPlanType] = useState<'individual' | 'teams'>('individual');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const toggleFaq = (index: number) => {
    setOpenFaqIndex(openFaqIndex === index ? null : index);
  };

  return (
    <section id="pricing" className="w-full bg-[#F5F5F3] py-24 px-4 sm:px-8 xl:px-12 border-t border-black/5">
      <div className="max-w-[1360px] mx-auto">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/5 text-xs font-semibold text-[#1C1917] mb-4">
            <Zap className="w-3.5 h-3.5 text-[#ff007a]" />
            <span>Transparent Pricing</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-[48px] font-bold text-[#1C1917] tracking-tight leading-[1.15]">
            Plans that cover your needs
          </h2>
          <p className="mt-4 text-base sm:text-lg text-[#57534E] leading-relaxed">
            Choose the plan that fits your creative volume. Upgrade, downgrade, or cancel at any time.
          </p>

          {/* Controls: Individual/Teams & Billing Cycle */}
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
            {/* Audience Toggle */}
            <div className="flex items-center p-1 bg-black/5 rounded-full">
              <button
                type="button"
                onClick={() => setPlanType('individual')}
                className={`px-5 py-2 rounded-full text-xs font-semibold transition-all ${planType === 'individual' ? 'bg-white text-black shadow-sm' : 'text-[#57534E] hover:text-black'
                  }`}
              >
                Individual
              </button>
              <button
                type="button"
                onClick={() => setPlanType('teams')}
                className={`px-5 py-2 rounded-full text-xs font-semibold transition-all ${planType === 'teams' ? 'bg-white text-black shadow-sm' : 'text-[#57534E] hover:text-black'
                  }`}
              >
                Teams & Studios
              </button>
            </div>

            {/* Cadence Toggle */}
            <div className="flex items-center p-1 bg-black/5 rounded-full">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-5 py-2 rounded-full text-xs font-semibold transition-all ${billingCycle === 'monthly' ? 'bg-white text-black shadow-sm' : 'text-[#57534E] hover:text-black'
                  }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('annual')}
                className={`px-5 py-2 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 ${billingCycle === 'annual' ? 'bg-white text-black shadow-sm' : 'text-[#57534E] hover:text-black'
                  }`}
              >
                <span>Annual</span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#ff007a] text-white">
                  SAVE 25%
                </span>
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
                    ? 'bg-[#18181B] text-white shadow-2xl ring-2 ring-[#ff007a]'
                    : 'bg-white text-[#1C1917] border border-black/8 shadow-sm hover:shadow-xl'
                  }`}
              >
                {/* Popular Badge */}
                {tier.badge && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#ff007a] text-white text-[10px] font-bold uppercase tracking-wider shadow-md">
                    {tier.badge}
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-2xl font-bold tracking-tight">{tier.name}</h3>
                    {tier.isPopular && <Sparkles className="w-5 h-5 text-[#ff007a]" />}
                  </div>

                  <p className={`text-xs sm:text-sm mb-6 ${tier.isPopular ? 'text-zinc-400' : 'text-[#57534E]'}`}>
                    {tier.description}
                  </p>

                  {/* Price Row */}
                  <div className="flex items-baseline gap-1 mb-2">
                    <span className="text-4xl sm:text-5xl font-black tracking-tight">${finalPrice}</span>
                    <span className={`text-sm ${tier.isPopular ? 'text-zinc-400' : 'text-[#78716C]'}`}>
                      / month
                    </span>
                  </div>
                  <div className={`text-xs mb-6 ${tier.isPopular ? 'text-zinc-400' : 'text-[#78716C]'}`}>
                    {billingCycle === 'annual' ? 'Billed annually' : 'Billed monthly'}
                    {planType === 'teams' && ' · 3 Seats Included'}
                  </div>

                  {/* Monthly Credits Pill */}
                  <div
                    className={`py-2 px-3.5 rounded-xl text-xs font-semibold mb-6 text-center ${tier.isPopular ? 'bg-white/10 text-white' : 'bg-black/5 text-[#1C1917]'
                      }`}
                  >
                    {tier.credits}
                  </div>

                  {/* Feature Checklist */}
                  <ul className="space-y-3 mb-8">
                    {tier.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5 text-xs sm:text-sm">
                        <Check
                          className={`w-4 h-4 shrink-0 mt-0.5 ${tier.isPopular ? 'text-[#ff007a]' : 'text-black'
                            }`}
                        />
                        <span className={tier.isPopular ? 'text-zinc-300' : 'text-[#57534E]'}>
                          {feature}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Card CTA */}
                <button
                  type="button"
                  className={`w-full h-12 rounded-xl font-semibold text-sm transition-all duration-200 flex items-center justify-center gap-2 ${tier.isPopular
                      ? 'bg-[#ff007a] hover:bg-[#ff007a]/90 text-white shadow-lg shadow-[#ff007a]/20'
                      : 'bg-black hover:bg-black/90 text-white shadow-md'
                    }`}
                >
                  <span>{tier.ctaText}</span>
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
              <HelpCircle className="w-3.5 h-3.5 text-[#ff007a]" />
              <span>Frequently Asked Questions</span>
            </div>
            <h3 className="text-2xl sm:text-3xl font-bold text-[#1C1917] tracking-tight">
              Answers to your top questions
            </h3>
          </div>

          <div className="space-y-4">
            {FAQS_DATA.map((faq, index) => {
              const isOpen = openFaqIndex === index;
              return (
                <div
                  key={faq.q}
                  className="rounded-2xl bg-white border border-black/8 overflow-hidden transition-all shadow-sm"
                >
                  <button
                    type="button"
                    onClick={() => toggleFaq(index)}
                    className="w-full text-left p-5 sm:p-6 flex items-center justify-between gap-4 font-semibold text-base sm:text-lg text-[#1C1917] hover:text-[#ff007a] transition-colors"
                  >
                    <span>{faq.q}</span>
                    <div className="shrink-0 text-zinc-400">
                      {isOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="px-5 sm:px-6 pb-6 text-sm sm:text-base text-[#57534E] leading-relaxed border-t border-black/5 pt-4">
                      {faq.a}
                    </div>
                  )}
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
