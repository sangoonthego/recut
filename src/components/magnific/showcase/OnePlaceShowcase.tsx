import { useLandingLanguage } from '@/features/landing-language';
import React, { useState, useEffect, useRef, useLayoutEffect, useCallback } from 'react';
import { CreativeSuiteScene } from './CreativeSuiteScene';
import { DesktopScene } from './DesktopScene';
import { McpApiScene } from './McpApiScene';
import { AgentsScene } from './AgentsScene';
import { PluginsScene } from './PluginsScene';
import { StockScene } from './StockScene';

export type ShowcaseCategory =
  | 'creative-suite'
  | 'desktop'
  | 'mcp-api'
  | 'agents'
  | 'plugins'
  | 'stock';

export interface CategoryTabConfig {
  id: ShowcaseCategory;
  label: string;
  isNew?: boolean;
}

export const SHOWCASE_TABS: CategoryTabConfig[] = [
  { id: 'creative-suite', label: 'Creative Suite' },
  { id: 'desktop', label: 'Desktop', isNew: true },
  { id: 'mcp-api', label: 'MCP & API', isNew: true },
  { id: 'agents', label: 'Agents', isNew: true },
  { id: 'plugins', label: 'Plugins', isNew: true },
  { id: 'stock', label: 'Stock' },
];

// Preload essential beauty/skincare imagery so scene switches are instantaneous
const PRELOAD_IMAGES = [
  '/images/hero/hero-skincare-model.jpg',
  '/images/hero/hero-cream-jar.jpg',
  '/images/inspiration/routine-flatlay.jpg',
  '/images/inspiration/serum-application.jpg',
  '/images/inspiration/moisturizer-texture.jpg',
  '/images/inspiration/botanical-set.jpg',
  '/images/inspiration/clay-mask-routine.jpg',
  '/images/inspiration/facial-mask-routine.jpg',
  '/images/inspiration/minimal-lotion.jpg',
  '/mock-media/generation/lumina-serum.jpg',
  '/mock/skincare_serum.jpg',
  '/mock-media/generation/solara-sunscreen.jpg',
];

interface OnePlaceShowcaseProps {
  initialTab?: ShowcaseCategory;
  onTabChange?: (tab: ShowcaseCategory) => void;
}

export function OnePlaceShowcase({
  initialTab = 'creative-suite',
  onTabChange,
}: OnePlaceShowcaseProps) {
  const { translate, language } = useLandingLanguage();
  const [activeTab, setActiveTab] = useState<ShowcaseCategory>(initialTab);
  const [renderedTab, setRenderedTab] = useState<ShowcaseCategory>(initialTab);
  const [animState, setAnimState] = useState<'idle' | 'exit' | 'enter'>('idle');
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Tab indicator measurement
  const sectionRef = useRef<HTMLElement>(null);
  const tabsContainerRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Map<ShowcaseCategory, HTMLButtonElement>>(new Map());
  const [indicatorStyle, setIndicatorStyle] = useState<{ left: number; width: number }>({
    left: 0,
    width: 0,
  });

  const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Check prefers-reduced-motion
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mediaQuery.matches);

    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }, []);

  // Preload alternate showcase tab assets only once #one-place actually enters the viewport (never during initial Hero load)
  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof window.IntersectionObserver !== 'function') return;

    let loaded = false;
    const triggerPreload = () => {
      if (loaded) return;
      loaded = true;
      PRELOAD_IMAGES.forEach((src) => {
        const img = new Image();
        img.decoding = 'async';
        img.src = src;
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          triggerPreload();
          observer.disconnect();
        }
      },
      { rootMargin: '0px', threshold: 0.1 },
    );
    observer.observe(node);

    return () => observer.disconnect();
  }, []);

  // Update sliding indicator position
  const updateIndicator = useCallback(() => {
    const currentTabEl = tabRefs.current.get(activeTab);
    const containerEl = tabsContainerRef.current;

    if (currentTabEl && containerEl) {
      const tabRect = currentTabEl.getBoundingClientRect();
      const containerRect = containerEl.getBoundingClientRect();

      setIndicatorStyle({
        left: tabRect.left - containerRect.left,
        width: tabRect.width,
      });
    }
  }, [activeTab]);

  useLayoutEffect(() => {
    updateIndicator();
  }, [updateIndicator, language]);

  useEffect(() => {
    window.addEventListener('resize', updateIndicator);
    return () => window.removeEventListener('resize', updateIndicator);
  }, [updateIndicator]);

  // Handle Tab Switch with retargetable, interruptible transition
  const handleSelectTab = (tabId: ShowcaseCategory) => {
    if (tabId === activeTab && animState === 'idle') return;

    if (animTimerRef.current) {
      clearTimeout(animTimerRef.current);
      animTimerRef.current = null;
    }

    setActiveTab(tabId);
    onTabChange?.(tabId);

    if (prefersReducedMotion) {
      setRenderedTab(tabId);
      setAnimState('idle');
      return;
    }

    // Step 1: Trigger Exit Animation (140ms)
    setAnimState('exit');

    animTimerRef.current = setTimeout(() => {
      // Step 2: Swap Content and Trigger Enter Animation (180ms)
      setRenderedTab(tabId);
      setAnimState('enter');

      animTimerRef.current = setTimeout(() => {
        setAnimState('idle');
      }, 180);
    }, 140);
  };

  // Render the active scene
  const renderScene = () => {
    switch (renderedTab) {
      case 'creative-suite':
        return <CreativeSuiteScene />;
      case 'desktop':
        return <DesktopScene />;
      case 'mcp-api':
        return <McpApiScene />;
      case 'agents':
        return <AgentsScene />;
      case 'plugins':
        return <PluginsScene />;
      case 'stock':
        return <StockScene />;
      default:
        return <CreativeSuiteScene />;
    }
  };

  // Compute scene animation style matching Magnific video measurements
  const getSceneAnimationStyle = (): React.CSSProperties => {
    if (prefersReducedMotion) {
      return { opacity: 1, transform: 'none', transition: 'none' };
    }

    switch (animState) {
      case 'exit':
        return {
          opacity: 0,
          transform: 'scale(0.985)',
          transition: 'opacity 140ms cubic-bezier(0.4, 0, 1, 1), transform 140ms cubic-bezier(0.4, 0, 1, 1)',
        };
      case 'enter':
        return {
          opacity: 1,
          transform: 'translateY(0)',
          transition: 'opacity 180ms cubic-bezier(0, 0, 0.2, 1), transform 180ms cubic-bezier(0, 0, 0.2, 1)',
        };
      case 'idle':
      default:
        return {
          opacity: 1,
          transform: 'translateY(0)',
        };
    }
  };

  return (
    <section
      ref={sectionRef}
      id="one-place"
      className="w-full bg-white pt-20 sm:pt-24 lg:pt-28 pb-16 sm:pb-24 text-stone-900 overflow-x-hidden border-t border-black/5"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 xl:px-12 text-center">
        {/* Section Heading: 44px bold on desktop, 32px on mobile */}
        <h2 className="text-[32px] sm:text-[38px] lg:text-[44px] font-bold text-[#1C1917] tracking-tight leading-[1.15]">{translate("One place to create anything")}</h2>

        {/* Section Subtitle */}
        <p className="mt-3 sm:mt-4 text-base sm:text-lg lg:text-[18px] text-[#57534E] font-normal leading-relaxed max-w-2xl mx-auto">{translate("Pick your starting point. Every tool, every model, every format.")}</p>

        {/* Category Selector Pill Bar */}
        <div className="mt-8 sm:mt-10 flex justify-center w-full">
          <div className="w-full sm:w-auto overflow-x-auto no-scrollbar py-1">
            <div
              ref={tabsContainerRef}
              className="relative inline-flex items-center p-1.5 rounded-full bg-white border border-[#E7E5E4] shadow-[0_1px_4px_rgba(0,0,0,0.04)] whitespace-nowrap min-w-max mx-auto"
            >
              {/* Shared Sliding Active Pill Indicator */}
              {indicatorStyle.width > 0 && (
                <div
                  className="absolute top-1.5 bottom-1.5 bg-[#FE2C55] rounded-full pointer-events-none shadow-md shadow-[#FE2C55]/30"
                  style={{
                    left: `${indicatorStyle.left}px`,
                    width: `${indicatorStyle.width}px`,
                    transition: 'left 300ms cubic-bezier(0.22, 1, 0.36, 1), width 300ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
              )}

              {SHOWCASE_TABS.map((tab) => {
                const isActive = tab.id === activeTab;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      if (el) tabRefs.current.set(tab.id, el);
                      else tabRefs.current.delete(tab.id);
                    }}
                    type="button"
                    aria-label={`${translate(tab.label)}${tab.isNew ? ` ${translate('New')}` : ''}`}
                    aria-pressed={isActive}
                    onClick={() => handleSelectTab(tab.id)}
                    className={`relative z-10 inline-flex items-center gap-1.5 px-4 sm:px-5 py-2 rounded-full text-sm font-medium transition-colors duration-200 cursor-pointer ${
                      isActive
                        ? 'text-white font-semibold'
                        : 'text-[#18181B] hover:text-black hover:bg-stone-50/60'
                    }`}
                  >
                    <span>{translate(tab.label)}</span>
                    {tab.isNew && (
                      <span
                        className={`text-[10px] sm:text-[11px] font-semibold px-2 py-0.5 rounded-full transition-colors duration-200 ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-[#FCE7F3] text-[#DB2777]'
                        }`}
                      >{translate("New")}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* Authoritative Single Stable Showcase Stage (Exactly 650px fixed on desktop) */}
        {/* ========================================================================= */}
        <div className="mt-8 sm:mt-12 w-full max-w-[1340px] mx-auto">
          <div
            className="w-full min-h-[580px] sm:min-h-[620px] lg:h-[650px] lg:min-h-[650px] lg:max-h-[650px] rounded-[24px] sm:rounded-[28px] lg:rounded-[32px] bg-[#18181A] border border-white/10 shadow-2xl p-6 sm:p-8 lg:p-10 xl:p-12 relative overflow-hidden flex flex-col justify-center"
            style={{
              // Hardware acceleration & stable geometry lock
              transform: 'translateZ(0)',
              contain: 'paint layout',
            }}
          >
            {/* Animated Inner Scene Container */}
            <div
              className="w-full h-full flex items-center justify-center will-change-[opacity,transform]"
              style={getSceneAnimationStyle()}
            >
              {renderScene()}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default OnePlaceShowcase;
