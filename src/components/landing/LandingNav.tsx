import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Menu, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useReCutStore } from '@/store/useReCutStore';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';

const navLinks = [
  { id: 'product', label: 'Sản phẩm', href: '#product' },
  { id: 'how-it-works', label: 'Cách hoạt động', href: '#how-it-works' },
  { id: 'beauty-library', label: 'Thư viện Beauty', href: '#beauty-library' },
  { id: 'why-recut', label: 'Vì sao ReCut đề xuất', href: '#why-recut' },
];

export function LandingNav() {
  const navigate = useNavigate();
  const loadDemo = useReCutStore((s) => s.loadDemo);
  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState<string>('');
  const [mobileOpen, setMobileOpen] = useState(false);

  // Scroll spy & scrolled background detection
  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);

      // Section spy detection
      const scrollPosition = window.scrollY + 140;

      for (let i = navLinks.length - 1; i >= 0; i--) {
        const link = navLinks[i];
        const element = document.getElementById(link.id);
        if (element) {
          const top = element.offsetTop;
          if (scrollPosition >= top) {
            setActiveSection(link.id);
            return;
          }
        }
      }

      if (window.scrollY < 200) {
        setActiveSection('');
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleStartApp = () => {
    loadDemo();
    navigate('/app');
  };

  const scrollTo = (href: string) => {
    const targetId = href.replace('#', '');
    const element = document.getElementById(targetId);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
    setMobileOpen(false);
  };

  return (
    <header
      className={cn(
        'fixed top-0 left-0 right-0 z-50 transition-all duration-200',
        scrolled
          ? 'border-b border-border/70 bg-surface/90 shadow-xs backdrop-blur-md'
          : 'bg-canvas/90 backdrop-blur-xs'
      )}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          {/* Logo */}
          <div
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2.5 cursor-pointer group"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-white shadow-sm shadow-primary/20 group-hover:scale-105 transition-transform">
              <span className="text-lg font-black tracking-tight">R</span>
            </div>
            <div className="flex flex-col">
              <span className="text-lg font-extrabold tracking-tight text-ink leading-none">
                ReCut
              </span>
              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mt-0.5">
                Beauty Creative OS
              </span>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-2">
            {navLinks.map((link) => {
              const isActive = activeSection === link.id;

              return (
                <button
                  key={link.id}
                  onClick={() => scrollTo(link.href)}
                  className={cn(
                    'text-xs font-semibold px-3 py-1.5 rounded-lg transition-all',
                    isActive
                      ? 'text-primary font-bold bg-primary/10 border border-primary/20 shadow-2xs'
                      : 'text-ink/75 hover:text-ink hover:bg-surface-alt/70'
                  )}
                >
                  {link.label}
                </button>
              );
            })}
          </nav>

          {/* Desktop Actions */}
          <div className="hidden md:flex items-center gap-2.5">
            <ThemeToggle className="h-9 w-9 rounded-xl" />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/auth')}
              className="text-xs font-semibold text-ink/80 hover:text-ink hover:bg-surface-alt rounded-lg h-9 px-3.5"
            >
              Đăng nhập
            </Button>
            <Button
              size="sm"
              onClick={handleStartApp}
              className="h-9 gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-white shadow-sm shadow-primary/20 hover:bg-primary-hover active:bg-primary-active transition-all active:scale-95"
            >
              <span>Thử ReCut</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>

          {/* Mobile Actions */}
          <div className="flex md:hidden items-center gap-2">
            <ThemeToggle className="h-8 w-8 rounded-lg" />
            <Button
              size="sm"
              onClick={handleStartApp}
              className="h-8 rounded-lg bg-primary px-3 text-xs font-bold text-white shadow-xs"
            >
              Thử ReCut
            </Button>
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <button
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-ink shadow-xs"
                  aria-label="Mở menu điều hướng"
                >
                  <Menu className="h-4 w-4" />
                </button>
              </SheetTrigger>
              <SheetContent side="right" className="w-80 bg-canvas p-6 flex flex-col justify-between">
                <div className="space-y-6">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary text-white font-black">
                      R
                    </div>
                    <span className="text-base font-extrabold text-ink">ReCut</span>
                  </div>

                  <div className="flex flex-col space-y-2 pt-2">
                    {navLinks.map((link) => {
                      const isActive = activeSection === link.id;

                      return (
                        <button
                          key={link.id}
                          onClick={() => scrollTo(link.href)}
                          className={cn(
                            'text-left text-sm font-semibold py-2.5 px-3 rounded-xl border transition-all',
                            isActive
                              ? 'text-primary font-bold bg-primary/10 border-primary/20'
                              : 'text-ink/80 hover:text-primary border-transparent hover:bg-surface-alt'
                          )}
                        >
                          {link.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3 pt-6 border-t border-border">
                  <Button
                    variant="outline"
                    onClick={() => {
                      navigate('/auth');
                      setMobileOpen(false);
                    }}
                    className="w-full h-10 rounded-xl text-xs font-bold text-ink"
                  >
                    Đăng nhập
                  </Button>
                  <Button
                    onClick={() => {
                      handleStartApp();
                      setMobileOpen(false);
                    }}
                    className="w-full h-10 rounded-xl bg-primary hover:bg-primary-hover active:bg-primary-active text-white text-xs font-bold gap-2"
                  >
                    Bắt đầu với ReCut
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>
    </header>
  );
}
