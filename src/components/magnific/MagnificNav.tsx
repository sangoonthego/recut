import { LandingLanguageSwitcher, useLandingLanguage } from '@/features/landing-language';
import React, { useState, useEffect } from 'react';
import { MagnificLogo } from './ui/MagnificLogo';
import { Search, Menu, X } from 'lucide-react';
import { Link } from 'react-router-dom';

export function MagnificNav() {
  const { translate } = useLandingLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 1280) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <div className="sticky top-0 z-50 w-full">
      {/* 01. Top Announcement Bar */}
      <aside
        aria-label={translate("Announcement")}
        className="relative flex min-h-[52px] w-full items-center justify-between gap-3 bg-black py-1 px-4 text-center border-b border-white/[0.06]"
      >
        <a
          href="https://www.freepik.com"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#FE2C55] hover:text-[#ff3399] transition-colors group sm:mx-auto sm:px-24"
        >
          <span>{translate("Freepik is now Magnific")}</span>
          
        </a>
        <div className="shrink-0 sm:absolute sm:right-4"><LandingLanguageSwitcher /></div>
      </aside>

      {/* 02. Main Header Navbar */}
      <header
        role="banner"
        className={`w-full transition-all duration-200 relative ${
          isScrolled
            ? 'bg-black/80 backdrop-blur-md border-b border-white/10 shadow-lg'
            : 'bg-black/30 backdrop-blur-md border-b border-white/[0.06]'
        }`}
      >
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 xl:px-12 h-16 flex items-center justify-between">
          {/* Left: Logo & Desktop Links */}
          <div className="flex items-center gap-4 sm:gap-6 xl:gap-8 min-w-0">
            {/* Mobile Hamburger Toggle */}
            <button
              type="button"
              aria-label={translate(mobileMenuOpen ? 'Close navigation' : 'Open navigation')}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="xl:hidden p-1.5 text-white hover:text-zinc-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg shrink-0"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>

            {/* Magnific Logo */}
            <a href="#top" className="flex items-center shrink-0">
              <MagnificLogo size="md" />
            </a>

            {/* Desktop Navigation Links */}
            <nav
              aria-label={translate("Main Navigation")}
              className="hidden xl:flex items-center gap-3.5 xl:gap-6 2xl:gap-8 text-sm xl:text-base font-normal text-white"
            >
              <a
                href="#creative-suite"
                className="hover:text-[#FE2C55] transition-colors whitespace-nowrap"
              >{translate("Creative Suite")}</a>
              <a
                href="#stock"
                className="hover:text-[#FE2C55] transition-colors whitespace-nowrap"
              >{translate("Stock")}</a>
              <a
                href="#resources"
                className="hover:text-[#FE2C55] transition-colors whitespace-nowrap"
              >{translate("Resources")}</a>
              <a
                href="#enterprise"
                className="hover:text-[#FE2C55] transition-colors whitespace-nowrap"
              >{translate("Enterprise")}</a>
              <a
                href="#pricing"
                className="hover:text-[#FE2C55] transition-colors whitespace-nowrap"
              >{translate("Pricing")}</a>
            </nav>
          </div>

          {/* Right: Search + Login + Signup */}
          <div className="flex items-center gap-2 sm:gap-3 xl:gap-4 shrink-0">
            {/* Desktop Search / Prompt Pill */}
            <button
              type="button"
              onClick={() => {}}
              className="hidden md:flex items-center gap-2 h-9 xl:h-10 px-3 xl:px-4 rounded-lg border border-white/15 bg-white/5 text-zinc-300 text-xs xl:text-sm hover:border-white/30 hover:bg-white/10 transition-all cursor-text w-[130px] lg:w-[155px] xl:w-[190px]"
            >
              <Search className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-zinc-400 shrink-0" />
              <span className="text-zinc-400 font-normal truncate">{translate("Search or create")}</span>
            </button>

            {/* Mobile Search Icon Button */}
            <button
              type="button"
              aria-label={translate("Search")}
              className="md:hidden p-2 text-white hover:text-zinc-300"
            >
              <Search className="w-5 h-5" />
            </button>

            {/* Log in */}
            <Link
              to="/auth"
              className="text-white hover:text-zinc-200 text-xs xl:text-sm font-medium px-2.5 xl:px-3 py-1.5 transition-colors hidden sm:inline-block whitespace-nowrap"
            >{translate("Log in")}</Link>

            {/* Sign up / Mobile Log in Button */}
            <Link
              to="/auth"
              className="bg-white text-black font-semibold text-xs xl:text-sm px-3.5 xl:px-4 py-2 rounded-lg hover:bg-white/90 active:scale-[0.98] transition-all shadow-sm whitespace-nowrap"
            >
              <span className="hidden sm:inline">{translate("Sign up")}</span>
              <span className="sm:hidden">{translate("Log in")}</span>
            </Link>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="xl:hidden absolute top-full inset-x-0 bg-black/95 backdrop-blur-xl border-b border-white/10 px-6 py-6 shadow-2xl flex flex-col gap-4 animate-in fade-in slide-in-from-top-2 duration-200 z-50 max-h-[calc(100vh-100%)] overflow-y-auto">
            <nav className="flex flex-col gap-4 text-lg font-medium text-white">
              <a
                href="#creative-suite"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-[#FE2C55] transition-colors border-b border-white/5"
              >{translate("Creative Suite")}</a>
              <a
                href="#stock"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-[#FE2C55] transition-colors border-b border-white/5"
              >{translate("Stock")}</a>
              <a
                href="#resources"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-[#FE2C55] transition-colors border-b border-white/5"
              >{translate("Resources")}</a>
              <a
                href="#enterprise"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-[#FE2C55] transition-colors border-b border-white/5"
              >{translate("Enterprise")}</a>
              <a
                href="#pricing"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-[#FE2C55] transition-colors border-b border-white/5"
              >{translate("Pricing")}</a>
            </nav>
            <div className="pt-4 flex flex-col gap-3">
              <div className="flex items-center gap-2 h-11 px-4 rounded-lg border border-white/15 bg-white/5 text-zinc-300 text-sm">
                <Search className="w-4 h-4 text-zinc-400" />
                <span className="text-zinc-400">{translate("Search or create")}</span>
              </div>
              <Link
                to="/auth"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full text-center py-3 rounded-lg bg-white text-black font-semibold text-base"
              >{translate("Sign up")}</Link>
            </div>
          </div>
        )}
      </header>
    </div>
  );
}
