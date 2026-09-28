import React, { useState, useEffect } from 'react';
import { MagnificLogo } from './ui/MagnificLogo';
import { Search, Menu, X } from 'lucide-react';
import { Link } from 'react-router-dom';

export function MagnificNav() {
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
      if (window.innerWidth >= 1024) {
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
        aria-label="Announcement"
        className="w-full bg-black py-2 px-4 text-center border-b border-white/[0.06]"
      >
        <a
          href="https://www.freepik.com"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#ff007a] hover:text-[#ff3399] transition-colors group"
        >
          <span>Freepik is now Magnific</span>
          <span className="transition-transform group-hover:translate-x-0.5">→</span>
        </a>
      </aside>

      {/* 02. Main Header Navbar */}
      <header
        role="banner"
        className={`w-full transition-all duration-200 ${
          isScrolled
            ? 'bg-black/80 backdrop-blur-md border-b border-white/10 shadow-lg'
            : 'bg-black/30 backdrop-blur-md border-b border-white/[0.06]'
        }`}
      >
        <div className="max-w-[1440px] mx-auto px-6 sm:px-8 h-16 flex items-center justify-between">
          {/* Left: Logo & Desktop Links */}
          <div className="flex items-center gap-8 xl:gap-10">
            {/* Mobile Hamburger Toggle */}
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Close navigation' : 'Open navigation'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="lg:hidden p-1.5 text-white hover:text-zinc-300 focus:outline-none"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>

            {/* Magnific Logo */}
            <a href="#top" className="flex items-center">
              <MagnificLogo size="md" />
            </a>

            {/* Desktop Navigation Links */}
            <nav
              aria-label="Main Navigation"
              className="hidden lg:flex items-center gap-6 xl:gap-8 text-base font-normal text-white"
            >
              <a
                href="#creative-suite"
                className="hover:text-[#ff007a] transition-colors"
              >
                Creative Suite
              </a>
              <a
                href="#stock"
                className="hover:text-[#ff007a] transition-colors"
              >
                Stock
              </a>
              <a
                href="#resources"
                className="hover:text-[#ff007a] transition-colors"
              >
                Resources
              </a>
              <a
                href="#enterprise"
                className="hover:text-[#ff007a] transition-colors"
              >
                Enterprise
              </a>
              <a
                href="#pricing"
                className="hover:text-[#ff007a] transition-colors"
              >
                Pricing
              </a>
            </nav>
          </div>

          {/* Right: Search + Login + Signup */}
          <div className="flex items-center gap-3 sm:gap-4">
            {/* Desktop Search / Prompt Pill */}
            <button
              type="button"
              onClick={() => {}}
              className="hidden md:flex items-center gap-2 h-10 px-4 rounded-lg border border-white/15 bg-white/5 text-zinc-300 text-sm hover:border-white/30 hover:bg-white/10 transition-all cursor-text min-w-[180px] lg:min-w-[200px]"
            >
              <Search className="w-4 h-4 text-zinc-400 shrink-0" />
              <span className="text-zinc-400 font-normal">Search or create</span>
            </button>

            {/* Mobile Search Icon Button */}
            <button
              type="button"
              aria-label="Search"
              className="md:hidden p-2 text-white hover:text-zinc-300"
            >
              <Search className="w-5 h-5" />
            </button>

            {/* Log in */}
            <Link
              to="/auth"
              className="text-white hover:text-zinc-200 text-sm font-medium px-3 py-2 transition-colors hidden sm:inline-block"
            >
              Log in
            </Link>

            {/* Sign up / Mobile Log in Button */}
            <Link
              to="/auth"
              className="bg-white text-black font-semibold text-sm px-4 py-2 rounded-lg hover:bg-white/90 active:scale-[0.98] transition-all shadow-sm"
            >
              <span className="hidden sm:inline">Sign up</span>
              <span className="sm:hidden">Log in</span>
            </Link>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-x-0 top-[104px] bg-black/95 backdrop-blur-xl border-b border-white/10 px-6 py-6 shadow-2xl flex flex-col gap-4 animate-in fade-in slide-in-from-top-2 duration-200 z-40">
            <nav className="flex flex-col gap-4 text-lg font-medium text-white">
              <a
                href="#creative-suite"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-[#ff007a] transition-colors border-b border-white/5"
              >
                Creative Suite
              </a>
              <a
                href="#stock"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-[#ff007a] transition-colors border-b border-white/5"
              >
                Stock
              </a>
              <a
                href="#resources"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-[#ff007a] transition-colors border-b border-white/5"
              >
                Resources
              </a>
              <a
                href="#enterprise"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-[#ff007a] transition-colors border-b border-white/5"
              >
                Enterprise
              </a>
              <a
                href="#pricing"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-[#ff007a] transition-colors border-b border-white/5"
              >
                Pricing
              </a>
            </nav>
            <div className="pt-4 flex flex-col gap-3">
              <div className="flex items-center gap-2 h-11 px-4 rounded-lg border border-white/15 bg-white/5 text-zinc-300 text-sm">
                <Search className="w-4 h-4 text-zinc-400" />
                <span className="text-zinc-400">Search or create</span>
              </div>
              <Link
                to="/auth"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full text-center py-3 rounded-lg bg-white text-black font-semibold text-base"
              >
                Sign up
              </Link>
            </div>
          </div>
        )}
      </header>
    </div>
  );
}
