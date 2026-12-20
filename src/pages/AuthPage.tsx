import { useState, useEffect, useRef } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { cn } from '@/lib/utils';
import { useAuth } from '@/app/providers/AppProviders';
import { safeReturnPath } from '@/infrastructure/auth/supabase-auth';
import { FadeContent, RECUT_FADE_PRESETS } from '@/shared/ui';

interface BeautySlide {
  id: string;
  tab: string;
  title: string;
  description: string;
  type: 'image' | 'video';
  image?: string;
  video?: string;
  poster?: string;
}

// Beauty & Skincare specific pipeline slides
const BEAUTY_SLIDES: BeautySlide[] = [
  {
    id: 'dna',
    tab: 'DNA',
    title: 'AI Product Intelligence for Skincare',
    description: 'Trích xuất thành phần, công dụng và tâm lý khách hàng trực tiếp từ thông tin & tài sản sản phẩm mỹ phẩm.',
    image: '/mock-media/auth/skincare-dna.jpg',
    type: 'image',
  },
  {
    id: 'angles',
    tab: 'Angles',
    title: 'Proven Hooks that Stop the Scroll',
    description: 'Đề xuất các góc nội dung chuyển đổi cao: Proof-first Demo, Benefit-first Hook và Review-led UGC.',
    image: '/mock-media/auth/skincare-angles.jpg',
    type: 'image',
  },
  {
    id: 'scripts',
    tab: 'Scripts',
    title: 'Pacing & Storyboards for TikTok & Reels',
    description: 'Phân cảnh chi tiết từng giây với lời thoại và visual cue chuẩn tỷ lệ giữ chân 3s đầu cho ngành làm đẹp.',
    image: '/mock-media/auth/skincare-scripts.jpg',
    type: 'image',
  },
  {
    id: 'variants',
    tab: 'Variants',
    title: 'Controlled Video Generation at Scale',
    description: 'Tự động tạo các biến thể video thử nghiệm với nguyên lý Một Can Thiệp Duy Nhất để tìm ra công thức thắng.',
    video: '/mock-media/auth/skincare-ad-cinematic.mp4',
    poster: '/mock-media/auth/skincare-ad-poster.jpg',
    type: 'video',
  },
  {
    id: 'memory',
    tab: 'Memory',
    title: 'Pattern Memory & Continuous Growth',
    description: 'Lưu giữ tri thức creative sau mỗi chiến dịch để liên tục nâng cao hiệu suất quảng cáo Skincare.',
    image: '/mock-media/auth/skincare-memory.jpg',
    type: 'image',
  },
];

const SLIDE_DURATION = 5000; // 5 seconds per slide

function ReCutBrandLogo({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center justify-center rounded-[14px] bg-primary text-white shadow-sm transition-transform hover:scale-105", className)}>
      <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current">
        <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
      </svg>
    </div>
  );
}

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
      />
    </svg>
  );
}

function AppleIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      xmlns="http://www.w3.org/2000/svg"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M13.62 12.36c-.24.55-.52 1.06-.85 1.53-.45.64-.82 1.08-1.1 1.32-.43.4-.9.6-1.39.61-.36 0-.79-.1-1.29-.31-.5-.21-.95-.31-1.37-.31-.44 0-.91.1-1.41.31-.5.21-.91.32-1.22.33-.48.02-.95-.19-1.42-.62-.31-.26-.7-.71-1.16-1.37-.5-.7-.92-1.51-1.24-2.43C.79 10.42.55 9.45.55 8.5c0-1.09.24-2.03.71-2.82.37-.64.86-1.14 1.48-1.51.61-.37 1.27-.56 1.99-.57.39 0 .89.12 1.52.36s1.03.36 1.21.36c.13 0 .58-.14 1.34-.42.72-.26 1.33-.37 1.83-.33 1.36.11 2.38.65 3.06 1.62-1.22.74-1.82 1.78-1.81 3.11.01 1.04.39 1.9 1.13 2.59.33.32.71.56 1.12.74-.09.26-.18.51-.29.74zM10.74.32c0 .81-.3 1.58-.89 2.28-.71.84-1.58 1.32-2.51 1.25-.01-.1-.02-.21-.02-.32 0-.78.34-1.62.94-2.31C8.56.87 8.98.61 9.45.4c.47-.21.93-.32 1.36-.34.01.09.02.18.02.27z" />
    </svg>
  );
}

function SsoIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 13 16"
      xmlns="http://www.w3.org/2000/svg"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M5.82187 10.0938C5.62187 10.0938 5.42187 10.0188 5.27187 9.86563L3.325 7.92813C3.01875 7.625 3.01875 7.12813 3.32188 6.82188C3.625 6.51563 4.12187 6.51562 4.42812 6.81875L5.82813 8.2125L8.51875 5.56563C8.825 5.2625 9.32188 5.26562 9.625 5.575C9.92813 5.88125 9.925 6.37813 9.61563 6.68125L6.375 9.86875C6.21875 10.0187 6.01875 10.0938 5.82187 10.0938Z" />
      <path d="M6.4375 15.6875C6.30625 15.6875 6.17812 15.6562 6.05937 15.5906L4.275 14.6062C1.6375 13.15 0 10.3719 0 7.35625V2.34375C0 1.99375 0.234375 1.68438 0.571875 1.59063L6.22813 0.028125C6.36563 -0.009375 6.50938 -0.009375 6.64375 0.028125L12.3 1.59063C12.6375 1.68438 12.8719 1.99375 12.8719 2.34375V7.35625C12.8719 10.3687 11.2344 13.1469 8.59688 14.6062L6.8125 15.5906C6.69688 15.6562 6.56875 15.6875 6.4375 15.6875ZM1.5625 2.94062V7.35938C1.5625 9.80313 2.89063 12.0594 5.03125 13.2406L6.4375 14.0156L7.84375 13.2406C9.98438 12.0594 11.3125 9.80625 11.3125 7.35938V2.94062L6.4375 1.59375L1.5625 2.94062Z" />
    </svg>
  );
}

function GradientTriangleIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 20 20"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="recut-login-triangle-grad"
          x1="2"
          y1="16.5"
          x2="18"
          y2="16.5"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FE2C55" />
          <stop offset="0.33" stopColor="#FF6B8B" />
          <stop offset="0.66" stopColor="#FF8A5B" />
          <stop offset="1" stopColor="#7B61FF" />
        </linearGradient>
      </defs>
      <path
        d="M10 2L18.5 17H1.5L10 2Z"
        stroke="url(#recut-login-triangle-grad)"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AuthPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { theme, setTheme } = useTheme();
  const { status, backendStatus, error, loginPending, logoutPending, signInWithGoogle, signOut, retrySession } = useAuth();
  const localDemo = import.meta.env.DEV && import.meta.env.VITE_AUTH_MODE === 'dev';

  const [activeSlideIndex, setActiveSlideIndex] = useState(0); // Start with DNA slide
  const [slideProgress, setSlideProgress] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);

  const returnPath = safeReturnPath(searchParams.get('returnTo') ?? searchParams.get('return'));
  useEffect(() => {
    if (!localDemo && status === 'AUTHENTICATED' && backendStatus !== 'REJECTED') navigate(returnPath, { replace: true });
  }, [localDemo, status, backendStatus, navigate, returnPath]);

  // Auto-progress animation
  useEffect(() => {
    setSlideProgress(0);
    const stepMs = 50;
    const increment = (stepMs / SLIDE_DURATION) * 100;

    const interval = setInterval(() => {
      setSlideProgress((prev) => {
        if (prev >= 100) {
          setActiveSlideIndex((current) => (current + 1) % BEAUTY_SLIDES.length);
          return 0;
        }
        return prev + increment;
      });
    }, stepMs);

    return () => clearInterval(interval);
  }, [activeSlideIndex]);

  // Restart video playback whenever a video slide becomes active
  useEffect(() => {
    if (BEAUTY_SLIDES[activeSlideIndex].type === 'video' && videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(() => {});
    }
  }, [activeSlideIndex]);

  const currentSlide = BEAUTY_SLIDES[activeSlideIndex];

  const handleSelectTab = (index: number) => {
    setActiveSlideIndex(index);
    setSlideProgress(0);
  };

  const enterLocalWorkspace = () => {
    // Local sign-in restores identity synchronously. Update browser history in
    // this event before the identity boundary remounts the workspace router.
    void signInWithGoogle(returnPath).catch(() => {});
    navigate(returnPath, { replace: true });
  };
  const startGoogleSignIn = () => {
    if (localDemo) { enterLocalWorkspace(); return; }
    void signInWithGoogle(returnPath).catch(() => {});
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F2F3F5] dark:bg-[#080808] p-2 font-sans antialiased text-foreground select-none">
      
      {/* ======================================================== */}
      {/* LEFT SHOWCASE PANEL (1/2 on lg+, Hidden on mobile)       */}
      {/* ======================================================== */}
      <div className="relative hidden h-full overflow-hidden rounded-2xl lg:flex lg:w-1/2 bg-black select-none">
        
        {/* Full-bleed media container */}
        <FadeContent
          {...RECUT_FADE_PRESETS.authShowcase}
          data-fade-zone="auth-showcase"
          className="relative h-full w-full overflow-hidden"
        >
          {BEAUTY_SLIDES.map((slide, idx) => (
            <div
              key={slide.id}
              className={cn(
                'absolute inset-0 transition-opacity duration-700 ease-in-out',
                idx === activeSlideIndex ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
              )}
            >
              {slide.type === 'video' ? (
                <video
                  ref={videoRef}
                  src={slide.video}
                  poster={slide.poster}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="h-full w-full object-cover"
                />
              ) : (
                <img
                  src={slide.image}
                  alt={slide.title}
                  className="h-full w-full object-cover"
                />
              )}
            </div>
          ))}

          {/* Deep cinematic bottom gradient overlay */}
          <div className="absolute inset-x-0 bottom-0 z-20 flex flex-col items-start gap-6 bg-gradient-to-b from-transparent via-black/55 to-black/95 px-8 pb-8 pt-24 text-left">
            
            {/* Title & Description */}
            <div className="flex w-full flex-col gap-2">
              <h2 className="!m-0 text-2xl font-bold tracking-tight text-[#E3E3E3] leading-[1.2]">
                {currentSlide.title}
              </h2>
              <p className="!m-0 text-xs font-medium text-[#C5C5C5] leading-relaxed max-w-lg">
                {currentSlide.description}
              </p>
            </div>

            {/* Bottom 5 Tab Selector Pills with Individual Progress Bars */}
            <div className="-mb-1 -ml-2 flex w-full gap-2">
              {BEAUTY_SLIDES.map((slide, idx) => {
                const isActive = idx === activeSlideIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => handleSelectTab(idx)}
                    aria-label={slide.tab}
                    aria-current={isActive}
                    className={cn(
                      'flex h-auto w-20 flex-col items-stretch gap-2 px-2 py-1 text-left rounded-md transition-colors cursor-pointer',
                      isActive ? 'bg-white/10' : 'hover:bg-white/5 opacity-80 hover:opacity-100'
                    )}
                  >
                    <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-[#E3E3E3]">
                      {slide.tab}
                    </span>
                    <span className="block h-1 w-full overflow-hidden rounded-full bg-white/20">
                      <span
                        className="block h-full bg-white transition-[width] duration-75"
                        style={{
                          width: isActive ? `${slideProgress}%` : '0%',
                        }}
                      />
                    </span>
                  </button>
                );
              })}
            </div>

          </div>
        </FadeContent>

      </div>

      {/* ======================================================== */}
      {/* RIGHT AUTH PANEL (Centered form, exact Magnific tokens)  */}
      {/* ======================================================== */}
      <div className="relative flex h-full w-full flex-col overflow-y-auto rounded-2xl lg:w-1/2 bg-white dark:bg-[#141414] border border-border/40 shadow-xs">
        
        {/* Top bar controls (Home & Theme toggle) */}
        <div className="absolute top-4 left-4 right-4 z-30 flex items-center justify-between pointer-events-auto">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Trang chủ</span>
          </Link>

          <button
            type="button"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border/60 bg-surface text-muted-foreground hover:text-foreground hover:bg-surface-interactive transition-colors cursor-pointer"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        {/* Vertically centered form container */}
        <div className="relative flex w-full flex-1 flex-col items-center justify-center px-6 py-12">
          
          <FadeContent
            {...RECUT_FADE_PRESETS.authForm}
            data-fade-zone="auth-form"
            className="flex w-full max-w-[360px] flex-col items-stretch gap-6"
          >

            {/* Brand Logo Link */}
            <Link
              to="/"
              className="mx-auto flex items-center justify-center text-foreground hover:opacity-85 transition-opacity"
              aria-label="ReCut"
            >
              <ReCutBrandLogo className="h-11 w-11" />
            </Link>

            {/* Header: Title & Subtitle */}
            <header className="flex flex-col gap-1 text-center">
              <h1 className="text-[28px] font-bold tracking-tight text-foreground leading-tight">
                Welcome to ReCut
              </h1>
            </header>

            {localDemo && <p role="status" className="text-center text-xs text-muted-foreground">
              Chế độ demo local: mọi nút đăng nhập mở workspace bằng cùng một tài khoản dev.
            </p>}

            {status === 'INITIALIZING' && <p role="status" className="text-center text-xs text-muted-foreground">Đang khôi phục phiên đăng nhập…</p>}
            {(status === 'UNAVAILABLE' || error) && <p role="alert" className="text-center text-xs text-destructive">{error ?? 'Đăng nhập hiện chưa sẵn sàng.'}</p>}
            {status === 'UNAVAILABLE' && retrySession &&
              <button type="button" onClick={retrySession} className="text-xs text-foreground underline">Thử lại</button>}
            {status === 'AUTHENTICATED' && backendStatus === 'REJECTED' &&
              <button type="button" disabled={logoutPending} onClick={() => { void signOut(); }} className="text-xs text-foreground underline disabled:opacity-50">Đăng xuất tài khoản hiện tại</button>}

            {/* Sub-label */}
            <p className="-mb-4 text-center text-xs font-medium text-muted-foreground">
              Log in with
            </p>

            {/* 3 OAuth Buttons */}
            <div className="flex flex-col gap-2">
              
              {/* Google Button */}
              <button
                type="button"
                onClick={startGoogleSignIn}
                disabled={loginPending || (!localDemo && (status === 'INITIALIZING' || status === 'UNAVAILABLE'))}
                className="h-10 w-full rounded-lg border border-border bg-white dark:bg-[#1a1a1a] text-sm font-medium text-foreground hover:bg-muted/30 dark:hover:bg-[#222222] transition-colors shadow-2xs flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
              >
                <GoogleIcon className="h-4 w-4 shrink-0" />
                <span>{loginPending ? 'Connecting to Google…' : 'Continue with Google'}</span>
              </button>

              {/* Apple Button */}
              <button
                type="button"
                onClick={localDemo ? enterLocalWorkspace : undefined}
                disabled={!localDemo}
                title={localDemo ? 'Open local demo workspace' : 'Apple sign-in is not available yet'}
                className="h-10 w-full rounded-lg bg-[rgba(115,115,115,0.06)] dark:bg-white/[0.08] text-sm font-medium text-foreground hover:bg-[rgba(115,115,115,0.12)] dark:hover:bg-white/[0.12] transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
              >
                <AppleIcon className="size-4 shrink-0 text-foreground" />
                <span>Continue with Apple</span>
              </button>

              {/* SSO Button */}
              <button
                type="button"
                onClick={localDemo ? enterLocalWorkspace : undefined}
                disabled={!localDemo}
                title={localDemo ? 'Open local demo workspace' : 'SSO sign-in is not available yet'}
                className="h-10 w-full rounded-lg bg-[rgba(115,115,115,0.06)] dark:bg-white/[0.08] text-sm font-medium text-foreground hover:bg-[rgba(115,115,115,0.12)] dark:hover:bg-white/[0.12] transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
              >
                <SsoIcon className="h-4 shrink-0 text-foreground" />
                <span>Continue with SSO</span>
              </button>

            </div>

            {/* Divider */}
            <div className="flex w-full items-center gap-2 text-xs font-medium text-muted-foreground my-1">
              <span className="h-px flex-1 bg-border/80" />
              <span>Or continue with email</span>
              <span className="h-px flex-1 bg-border/80" />
            </div>

            {/* Email Form */}
            <div className="flex w-full flex-col gap-3">
              <div className="flex w-full flex-col gap-1">
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  disabled={!localDemo}
                  placeholder="Enter your email"
                  className="h-10 w-full rounded-lg border border-border bg-transparent px-3 text-sm font-normal text-foreground placeholder:text-muted-foreground focus:border-foreground/50 focus:outline-none focus:ring-2 focus:ring-primary/25 transition-all"
                />
              </div>

              <button
                type={localDemo ? 'button' : 'submit'}
                onClick={localDemo ? enterLocalWorkspace : undefined}
                disabled={!localDemo}
                className={cn(
                  'inline-flex items-center justify-center gap-2 font-medium transition duration-150 ease-in-out h-10 px-4 text-sm rounded-lg w-full',
                  localDemo ? 'bg-primary text-white hover:bg-primary-hover cursor-pointer'
                    : 'bg-[rgba(115,115,115,0.06)] dark:bg-white/[0.08] text-muted-foreground cursor-default opacity-60'
                )}
              >
                {localDemo ? 'Continue with email' : 'Email sign-in is not available yet'}
              </button>
            </div>

            {/* Sign up prompt */}
            <p className="text-center text-xs text-muted-foreground">
              Don’t you have an account?{' '}
              <button
                type="button"
                disabled
                className="font-medium text-muted-foreground cursor-not-allowed"
              >
                Sign up (coming soon)
              </button>
            </p>

            {/* Looking for recut.ai notice */}
            <div className="flex items-center justify-center mt-1">
              <a
                href="/"
                className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground hover:underline transition-colors"
              >
                <GradientTriangleIcon className="h-4 w-4 shrink-0" />
                <span>
                  Creative OS for <span className="font-semibold text-foreground">Beauty & Skincare</span>
                </span>
              </a>
            </div>

            {/* Footer notice */}
            <p className="text-center text-xs font-medium text-muted-foreground/60 mt-1">
              This site is protected by reCAPTCHA
            </p>

          </FadeContent>

        </div>

      </div>

    </div>
  );
}
