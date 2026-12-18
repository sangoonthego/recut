import { LandingLanguageSwitcher, useLandingLanguage } from '@/features/landing-language';
import React from 'react';
import { Sparkles, ArrowRight, Github, Twitter, Instagram, Linkedin, Disc as Discord } from 'lucide-react';
import { FadeContent, RECUT_FADE_PRESETS } from '@/shared/ui';

export function MagnificFooter() {
  const { translate } = useLandingLanguage();
  return (
    <footer className="w-full bg-black text-white selection:bg-[#FE2C55] selection:text-white">
      {/* Pre-Footer CTA Banner ("Be Magnific") */}
      <div className="w-full border-t border-b border-white/10 bg-gradient-to-b from-[#180a12] via-[#0d0509] to-black py-20 relative overflow-hidden">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[300px] bg-[#FE2C55]/15 rounded-full blur-[120px] pointer-events-none" />

        <div
          data-fade-zone="footer-cta"
          className="max-w-4xl mx-auto px-4 sm:px-6 md:px-8 xl:px-12 text-center relative z-10"
        >
          <FadeContent {...RECUT_FADE_PRESETS.footerMeta} data-fade-zone="footer-badge">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-xs font-semibold text-white mb-6 border border-white/10">
              <Sparkles className="w-3.5 h-3.5 text-[#FE2C55]" />
              <span>{translate("Join 1M+ Creators Worldwide")}</span>
            </div>
          </FadeContent>

          <FadeContent {...RECUT_FADE_PRESETS.footerHeadline} data-fade-zone="footer-headline">
            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.1]">{translate("Be Magnific. Direct your next masterpiece today.")}</h2>
          </FadeContent>

          <FadeContent {...RECUT_FADE_PRESETS.footerMeta} data-fade-zone="footer-meta">
            <p className="mt-5 text-base sm:text-lg text-zinc-400 max-w-2xl mx-auto leading-relaxed">{translate("The creative platform to direct your best work. Every tool, every model, and every workflow at your fingertips.")}</p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <a
                href="#signup"
                className="bg-[#FE2C55] hover:bg-[#ff4065] text-white font-semibold text-sm sm:text-base h-12 px-8 rounded-xl active:scale-[0.98] transition-all flex items-center gap-2 shadow-xl shadow-[#FE2C55]/25"
              >
                <span>{translate("Start creating")}</span>
                <ArrowRight className="w-4 h-4" />
              </a>
              <a
                href="#contact-sales"
                className="bg-white/10 hover:bg-white/15 text-white font-semibold text-sm sm:text-base h-12 px-8 rounded-xl border border-white/20 transition-all flex items-center gap-2"
              >
                <span>{translate("Talk to Enterprise")}</span>
              </a>
            </div>
          </FadeContent>
        </div>
      </div>

      {/* Main Multi-Column Directory Footer */}
      <div className="max-w-[1440px] mx-auto py-16 px-4 sm:px-6 md:px-8 xl:px-12">
        <div className="grid grid-cols-2 md:grid-cols-12 gap-8 lg:gap-12">
          {/* Brand & Mission Column (col-span-4) */}
          <div className="col-span-2 md:col-span-4 space-y-4">
            <div className="flex items-center gap-2">
              {/* Brand Glyph */}
              <div className="w-8 h-8 rounded-lg bg-[#FE2C55] flex items-center justify-center text-white font-black text-lg shadow-md">
                M
              </div>
              <span className="text-xl font-bold tracking-tight text-white">Magnific</span>
            </div>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed max-w-sm">{translate("The creative platform to direct your best work. High-fidelity image and video synthesis, precision upscaling, and autonomous agent workflows.")}</p>

            {/* Social Icons */}
            <div className="flex items-center gap-3 pt-2">
              {[
                { icon: Twitter, href: 'https://twitter.com/Magnific_AI', label: 'Twitter' },
                { icon: Discord, href: '#discord', label: 'Discord' },
                { icon: Instagram, href: '#instagram', label: 'Instagram' },
                { icon: Linkedin, href: '#linkedin', label: 'LinkedIn' },
                { icon: Github, href: '#github', label: 'GitHub' },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <a
                    key={item.label}
                    href={item.href}
                    aria-label={translate(item.label)}
                    className="w-8 h-8 rounded-lg bg-zinc-900 border border-white/10 flex items-center justify-center text-zinc-400 hover:text-white hover:border-white/30 transition-all"
                  >
                    <Icon className="w-4 h-4" />
                  </a>
                );
              })}
            </div>
          </div>

          {/* Nav Column 1: Product */}
          <div className="col-span-1 md:col-span-2 space-y-3">
            <div className="text-xs font-mono uppercase tracking-wider text-zinc-400 font-semibold">{translate("Product")}</div>
            <ul className="space-y-2 text-xs sm:text-sm">
              {['Creative Suite', 'Upscaler', 'Studio Relight', 'Video Generator', 'Desktop App', 'MCP & API', 'Plugins', 'Stock Library'].map((link) => (
                <li key={link}>
                  <a href={`#${link.toLowerCase().replace(/\s+/g, '-')}`} className="text-zinc-400 hover:text-white transition-colors">
                    {translate(link)}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Nav Column 2: Resources */}
          <div className="col-span-1 md:col-span-2 space-y-3">
            <div className="text-xs font-mono uppercase tracking-wider text-zinc-400 font-semibold">{translate("Resources")}</div>
            <ul className="space-y-2 text-xs sm:text-sm">
              {['Documentation', 'Video Tutorials', 'Prompt Guide', 'Community Discord', 'Showcase Gallery', 'API Reference', 'System Status'].map((link) => (
                <li key={link}>
                  <a href={`#${link.toLowerCase().replace(/\s+/g, '-')}`} className="text-zinc-400 hover:text-white transition-colors">
                    {translate(link)}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Nav Column 3: Enterprise */}
          <div className="col-span-1 md:col-span-2 space-y-3">
            <div className="text-xs font-mono uppercase tracking-wider text-zinc-400 font-semibold">{translate("Enterprise")}</div>
            <ul className="space-y-2 text-xs sm:text-sm">
              {['Team Plans', 'Security & SAML', 'Legal IP Warranty', 'Dedicated GPUs', 'Case Studies', 'Book a Demo'].map((link) => (
                <li key={link}>
                  <a href={`#${link.toLowerCase().replace(/\s+/g, '-')}`} className="text-zinc-400 hover:text-white transition-colors">
                    {translate(link)}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Nav Column 4: Company */}
          <div className="col-span-1 md:col-span-2 space-y-3">
            <div className="text-xs font-mono uppercase tracking-wider text-zinc-400 font-semibold">{translate("Company")}</div>
            <ul className="space-y-2 text-xs sm:text-sm">
              {['About Us', 'Careers', 'Press Kit', 'Privacy Policy', 'Terms of Service', 'Security Policy'].map((link) => (
                <li key={link}>
                  <a href={`#${link.toLowerCase().replace(/\s+/g, '-')}`} className="text-zinc-400 hover:text-white transition-colors">
                    {translate(link)}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Bottom Bar: Copyright & Legal */}
        <div className="mt-16 pt-8 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-400">
          <div>
            &copy; {new Date().getFullYear()}{translate(" Magnific Technologies Inc. All rights reserved.")}</div>

          <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
            <a href="#privacy" className="hover:text-white transition-colors">{translate("Privacy Notice")}</a>
            <a href="#terms" className="hover:text-white transition-colors">{translate("Terms of Service")}</a>
            <a href="#cookies" className="hover:text-white transition-colors">{translate("Cookie Preferences")}</a>
            <LandingLanguageSwitcher placement="top" />
          </div>
        </div>
      </div>
    </footer>
  );
}

export default MagnificFooter;
