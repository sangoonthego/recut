import React, { useState } from 'react';
import {
  ShieldCheck,
  Building2,
  Lock,
  Users,
  Server,
  Headphones,
  ArrowRight,
  Sparkles,
  Quote,
} from 'lucide-react';

export function MagnificEnterprise() {
  const [activePlan, setActivePlan] = useState<'business' | 'enterprise'>('enterprise');

  return (
    <section id="enterprise" className="w-full bg-[#0E0E10] text-white py-24 px-4 sm:px-8 xl:px-12 relative overflow-hidden">
      {/* Ambient Lighting Gradient */}
      <div className="absolute top-0 right-1/4 w-[600px] h-[600px] bg-[#ff007a]/10 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute bottom-0 left-1/4 w-[600px] h-[600px] bg-blue-600/10 rounded-full blur-[140px] pointer-events-none" />

      <div className="max-w-[1360px] mx-auto relative z-10">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-xs font-semibold text-white mb-4 border border-white/10">
            <Building2 className="w-3.5 h-3.5 text-[#ff007a]" />
            <span>Scale & Security</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-[48px] font-bold tracking-tight leading-[1.15]">
            Team plans built for creative work at scale
          </h2>
          <p className="mt-4 text-base sm:text-lg text-zinc-400 leading-relaxed">
            Centralized billing, enterprise SSO, dedicated GPU pipelines, and legal indemnification built for top studios, agencies, and Fortune 500 creative departments.
          </p>

          {/* Business vs Enterprise Segment Toggle */}
          <div className="mt-8 inline-flex items-center p-1 bg-zinc-900 rounded-full border border-white/10 shadow-lg">
            <button
              type="button"
              onClick={() => setActivePlan('business')}
              className={`px-6 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all ${
                activePlan === 'business'
                  ? 'bg-white text-black shadow-md'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Business Tier
            </button>
            <button
              type="button"
              onClick={() => setActivePlan('enterprise')}
              className={`px-6 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all ${
                activePlan === 'enterprise'
                  ? 'bg-[#ff007a] text-white shadow-md'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Enterprise Tier
            </button>
          </div>
        </div>

        {/* Interactive Admin Dashboard & Feature Overview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center mb-16">
          {/* Left Column: Solution Highlights (col-span-5) */}
          <div className="lg:col-span-5 space-y-6">
            <div className="p-6 rounded-2xl bg-zinc-900/80 border border-white/10 backdrop-blur-sm">
              <h3 className="text-xl font-bold text-white mb-2">
                {activePlan === 'business' ? 'All tools in a unified team hub' : 'Custom GPU Clusters & Dedicated SLAs'}
              </h3>
              <p className="text-sm text-zinc-400 leading-relaxed">
                {activePlan === 'business'
                  ? 'Consolidate multiple tool subscriptions into one invoice. Share pooled generation credits across designers, copywriters, and art directors with zero seat waste.'
                  : 'Zero data retention guarantees, isolated hardware nodes for high-throughput batching, custom fine-tuned brand LoRAs, and bespoke invoice terms.'}
              </p>
              <div className="mt-4 pt-4 border-t border-white/10 flex items-center justify-between">
                <span className="text-xs text-zinc-400 font-mono">
                  {activePlan === 'business' ? 'From 5 to 50 seats' : '50+ to Unlimited Seats'}
                </span>
                <span className="text-xs font-semibold text-[#ff007a]">SOC2 Type II Certified</span>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-zinc-900/80 border border-white/10 backdrop-blur-sm">
              <h3 className="text-xl font-bold text-white mb-2">Full Commercial Copyright Indemnification</h3>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Publish worldwide campaigns with complete legal confidence. Enterprise plans include comprehensive IP warranty protections against infringement claims.
              </p>
            </div>

            <div className="flex flex-wrap gap-4 pt-2">
              <a
                href="#contact-sales"
                className="bg-white text-black font-semibold text-sm h-11 px-6 rounded-xl hover:bg-white/90 active:scale-[0.98] transition-all flex items-center gap-2 shadow-lg"
              >
                <span>Talk to Enterprise Sales</span>
                <ArrowRight className="w-4 h-4" />
              </a>
              <a
                href="#demo"
                className="bg-zinc-800 text-white font-semibold text-sm h-11 px-6 rounded-xl hover:bg-zinc-750 border border-white/10 transition-all flex items-center gap-2"
              >
                <span>Book a Live Demo</span>
              </a>
            </div>
          </div>

          {/* Right Column: Admin Console Mockup (col-span-7) */}
          <div className="lg:col-span-7 rounded-2xl border border-white/15 bg-zinc-950 p-6 sm:p-8 shadow-2xl space-y-6">
            {/* Window Bar */}
            <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-zinc-700" />
                <div className="w-3 h-3 rounded-full bg-zinc-700" />
                <div className="w-3 h-3 rounded-full bg-zinc-700" />
                <span className="text-xs text-zinc-400 font-mono ml-2">Magnific Admin Console — Org #9240</span>
              </div>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-semibold">
                SAML Active
              </span>
            </div>

            {/* Metrics Row */}
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-zinc-900 border border-white/5">
                <div className="text-xs text-zinc-400">Team Pool Balance</div>
                <div className="text-lg sm:text-xl font-bold text-white mt-1">428,500 Cr</div>
                <div className="text-[10px] text-emerald-400 mt-0.5">Auto-refills monthly</div>
              </div>
              <div className="p-3.5 rounded-xl bg-zinc-900 border border-white/5">
                <div className="text-xs text-zinc-400">Active Creators</div>
                <div className="text-lg sm:text-xl font-bold text-white mt-1">42 Members</div>
                <div className="text-[10px] text-blue-400 mt-0.5">3 Agencies linked</div>
              </div>
              <div className="p-3.5 rounded-xl bg-zinc-900 border border-white/5">
                <div className="text-xs text-zinc-400">GPU Batch SLA</div>
                <div className="text-lg sm:text-xl font-bold text-white mt-1">99.98%</div>
                <div className="text-[10px] text-purple-400 mt-0.5">Dedicated cluster</div>
              </div>
            </div>

            {/* Simulated Live Generation Telemetry */}
            <div className="p-4 rounded-xl bg-zinc-900/60 border border-white/5 space-y-2">
              <div className="flex justify-between text-xs text-zinc-400 font-mono">
                <span>Recent Activity</span>
                <span>Latency: 1.2s</span>
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between p-2 rounded bg-zinc-900 text-zinc-300">
                  <span className="truncate">Global_Campaign_Asset_14_Master.exr (16K Upscale)</span>
                  <span className="text-emerald-400 font-mono">Completed</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded bg-zinc-900 text-zinc-300">
                  <span className="truncate">Product_Packaging_Variant_04 (Studio Relight)</span>
                  <span className="text-blue-400 font-mono">Processing</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 6 Enterprise Features Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pt-10 border-t border-zinc-800">
          {[
            {
              icon: Lock,
              title: 'Enterprise SSO & SCIM',
              desc: 'Enforce Okta, Azure AD, Ping, or custom SAML 2.0 with automated employee directory provisioning.',
            },
            {
              icon: Server,
              title: 'Private Dedicated GPUs',
              desc: 'Guaranteed compute isolation with zero waiting queues, SLA priority, and zero training on customer data.',
            },
            {
              icon: Users,
              title: 'Granular Role Permissions',
              desc: 'Manage roles for external contractor agencies, internal art directors, and billing administrators.',
            },
            {
              icon: ShieldCheck,
              title: 'Legal IP Indemnification',
              desc: 'Enterprise-wide copyright and commercial legal protections covering all studio outputs.',
            },
            {
              icon: Sparkles,
              title: 'Custom Brand LoRAs',
              desc: 'Fine-tune proprietary models on your brand characters, color palettes, and packaging geometry.',
            },
            {
              icon: Headphones,
              title: 'Dedicated Account Partner',
              desc: 'Direct Slack connect channel, creative pipeline consulting, and round-the-clock priority technical support.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="p-6 rounded-2xl bg-zinc-900/40 border border-white/5 hover:border-white/15 transition-all"
              >
                <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center mb-4">
                  <Icon className="w-5 h-5 text-[#ff007a]" />
                </div>
                <h4 className="text-base font-bold text-white mb-2">{item.title}</h4>
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>

        {/* Client Testimonial Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-12">
          {[
            {
              quote: 'Magnific collapsed our visual development cycle from three weeks to four hours.',
              author: 'Sarah Chen',
              title: 'Executive Creative Director',
              agency: 'Ogilvy',
            },
            {
              quote: 'The generative upscaler is the difference between client-ready deliverables and rough conceptual sketches.',
              author: 'Marcus Vance',
              title: 'Lead VFX Supervisor',
              agency: 'R/GA',
            },
            {
              quote: 'Our international marketing pipeline produces 500+ localized assets daily using Magnific APIs.',
              author: 'Elena Rodriguez',
              title: 'VP of Global Design',
              agency: 'Delivery Hero',
            },
          ].map((t) => (
            <div key={t.author} className="p-6 rounded-2xl bg-zinc-900/60 border border-white/5 flex flex-col justify-between">
              <Quote className="w-6 h-6 text-zinc-600 mb-3" />
              <p className="text-sm text-zinc-300 italic leading-relaxed mb-4">
                &ldquo;{t.quote}&rdquo;
              </p>
              <div>
                <div className="font-semibold text-white text-sm">{t.author}</div>
                <div className="text-xs text-zinc-400">{t.title} · <span className="text-white font-medium">{t.agency}</span></div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default MagnificEnterprise;
