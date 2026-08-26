import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useReCutStore } from '@/store/useReCutStore';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';

const navLinks = [
  { label: 'Product', href: '#workflow' },
  { label: 'Cách hoạt động', href: '#value-loop' },
  { label: 'Nghiên cứu', href: '#diagnose' },
  { label: 'Tài nguyên', href: '#memory' },
];

export function LandingNav() {
  const navigate = useNavigate();
  const loadDemo = useReCutStore((s) => s.loadDemo);
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const handler = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handler, { passive: true });
    return () => window.removeEventListener('scroll', handler);
  }, []);

  const handleDemo = () => {
    loadDemo();
    navigate('/app/projects/demo/upload');
  };

  const scrollTo = (href: string) => {
    const el = document.querySelector(href);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
    setMobileOpen(false);
  };

  return (
    <header
      className={cn(
        'fixed top-0 left-0 right-0 z-50 transition-all duration-200',
        scrolled
          ? 'bg-white/90 backdrop-blur-md border-b border-border/50 shadow-sm'
          : 'bg-transparent'
      )}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          {/* Logo */}
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-scarlet-500">
              <span className="text-lg font-bold text-white">R</span>
            </div>
            <span className="text-lg font-bold tracking-tight text-ink">ReCut</span>
          </div>

          {/* Desktop nav */}
          <nav className="hidden md:flex items-center gap-8">
            {navLinks.map((link) => (
              <button
                key={link.label}
                onClick={() => scrollTo(link.href)}
                className="text-sm font-medium text-ink/70 transition-colors hover:text-ink"
              >
                {link.label}
              </button>
            ))}
          </nav>

          {/* Desktop actions */}
          <div className="hidden md:flex items-center gap-3">
            <button
              onClick={() => navigate('/auth')}
              className="text-sm font-medium text-ink/70 transition-colors hover:text-ink"
            >
              Đăng nhập
            </button>
            <button
              onClick={handleDemo}
              className="rounded-lg bg-scarlet-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-scarlet-600"
            >
              Thử dự án demo
            </button>
          </div>

          {/* Mobile: demo + hamburger */}
          <div className="flex md:hidden items-center gap-2">
            <button
              onClick={handleDemo}
              className="rounded-lg bg-scarlet-500 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Thử demo
            </button>
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <button className="flex h-9 w-9 items-center justify-center rounded-lg text-ink" aria-label="Menu">
                  <Menu className="h-5 w-5" />
                </button>
              </SheetTrigger>
              <SheetContent side="right" className="w-72">
                <nav className="mt-8 space-y-1">
                  {navLinks.map((link) => (
                    <button
                      key={link.label}
                      onClick={() => scrollTo(link.href)}
                      className="flex w-full rounded-lg px-3 py-3 text-sm font-medium text-ink transition-colors hover:bg-surface-alt"
                    >
                      {link.label}
                    </button>
                  ))}
                  <hr className="my-4 border-border" />
                  <button
                    onClick={() => { setMobileOpen(false); navigate('/auth'); }}
                    className="flex w-full rounded-lg px-3 py-3 text-sm font-medium text-ink transition-colors hover:bg-surface-alt"
                  >
                    Đăng nhập
                  </button>
                  <button
                    onClick={() => { setMobileOpen(false); handleDemo(); }}
                    className="mt-2 w-full rounded-lg bg-scarlet-500 px-3 py-3 text-sm font-semibold text-white"
                  >
                    Thử dự án demo
                  </button>
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>
    </header>
  );
}
