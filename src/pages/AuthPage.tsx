import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Mail, Facebook } from "lucide-react";
import { cn } from "@/lib/utils";

const mediaSlides = [
  {
    image: "/mock-media/auth/auth-bg-1.jpg",
    badge: "Generation",
    badgeColor: "bg-primary",
    headline: "Creative tự động từ link sản phẩm",
    description:
      "Biến ý tưởng thành video hoàn chỉnh chỉ trong vài phút với AI chuyên biệt cho ngành Skincare.",
  },
  {
    image: "/mock-media/auth/auth-bg-2.jpg",
    badge: "Optimizer",
    badgeColor: "bg-primary",
    headline: "Tối ưu hiệu suất dựa trên dữ liệu",
    description:
      "Phân tích điểm rơi, tạo biến thể và kéo dài tuổi thọ của campaign.",
  },
  {
    image: "/mock-media/auth/auth-bg-3.jpg",
    badge: "Pattern Memory",
    badgeColor: "bg-primary",
    headline: "Thừa kế insights độc quyền",
    description:
      "ReCut học từ mỗi phiên bản thành công để liên tục cải thiện creative DNA.",
  },
];

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className}>
      <path
        fill="currentColor"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="currentColor"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.16v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="currentColor"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.16C1.43 8.55 1 10.22 1 12s.43 3.45 1.16 4.93l3.68-2.84z"
      />
      <path
        fill="currentColor"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.16 7.07l3.68 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function TikTokIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className}>
      <path
        fill="currentColor"
        d="M12.525.025c1.31-.02 2.61-.01 3.91.01.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93v7.06c0 4.3-3.22 8.16-7.53 8.32-4.14.16-7.79-2.8-8.23-6.9-.45-4.21 2.38-8 6.55-8.58 1.19-.17 2.39-.12 3.55.15V12.3c-1.87-.5-3.87-.22-5.46.75-1.43.89-2.39 2.45-2.58 4.1-.19 1.65.41 3.34 1.57 4.54 1.16 1.2 2.79 1.83 4.45 1.76 2.13-.09 3.98-1.53 4.46-3.56.12-.5.17-1.02.17-1.53V.025z"
      />
    </svg>
  );
}

export function AuthPage() {
  const navigate = useNavigate();
  const [isLogin, setIsLogin] = useState(false);
  const [currentSlide, setCurrentSlide] = useState(0);

  // Auto-advance media carousel
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % mediaSlides.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [currentSlide]);

  return (
    <div className="flex min-h-screen w-full bg-white">
      <style>{`
        @keyframes progress {
          from { width: 0%; }
          to { width: 100%; }
        }
      `}</style>
      {/* Left Media Panel (Hidden on Mobile, Visible on Tablet/Desktop) */}
      <div className="relative hidden w-[40%] shrink-0 overflow-hidden bg-surface-alt md:block lg:w-[55%]">
        {mediaSlides.map((slide, index) => (
          <div
            key={slide.image}
            className={cn(
              "absolute inset-0 transition-opacity duration-1000",
              index === currentSlide ? "opacity-100 z-10" : "opacity-0 z-0",
            )}
          >
            <img
              src={slide.image}
              alt={slide.headline}
              className="h-full w-full object-cover"
            />
            {/* Subtle dark gradient overlay for text readability */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/0" />

            <div className="absolute bottom-0 left-0 right-0 p-10 pb-20 lg:p-14 lg:pb-24 text-white">
              <span
                className={cn(
                  "inline-block rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider mb-4",
                  slide.badgeColor,
                )}
              >
                {slide.badge}
              </span>
              <h2 className="text-3xl lg:text-4xl font-bold tracking-tight mb-3">
                {slide.headline}
              </h2>
              <p className="text-white/80 text-sm lg:text-base max-w-lg leading-relaxed">
                {slide.description}
              </p>
            </div>
          </div>
        ))}

        {/* Carousel Indicators */}
        <div className="absolute bottom-10 left-10 right-10 lg:bottom-14 lg:left-14 lg:right-14 flex gap-2.5 z-20">
          {mediaSlides.map((_, index) => (
            <button
              key={index}
              onClick={() => setCurrentSlide(index)}
              className="h-[3px] flex-1 cursor-pointer overflow-hidden rounded-full bg-white/30 backdrop-blur-sm"
            >
              <div
                key={
                  index === currentSlide
                    ? `active-${currentSlide}`
                    : `inactive-${index}`
                }
                className={cn(
                  "h-full bg-white",
                  index < currentSlide ? "w-full" : "w-0",
                )}
                style={
                  index === currentSlide
                    ? { animation: "progress 6s linear forwards" }
                    : undefined
                }
              />
            </button>
          ))}
        </div>
      </div>

      {/* Right Auth Panel */}
      <div className="flex flex-1 flex-col justify-center px-6 py-12 sm:px-12 lg:px-24">
        <div className="mx-auto w-full max-w-[420px]">
          {/* Back Button */}
          <button
            onClick={() => navigate("/")}
            className="mb-8 flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-ink transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Trở về trang chủ
          </button>

          {/* Logo & Header */}
          <div className="mb-10">
            <div className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-primary text-white shadow-sm mb-6">
              <svg viewBox="0 0 24 24" className="h-7 w-7 fill-current">
                <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
              </svg>
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-ink mb-2">
              {isLogin ? "Chào mừng quay lại" : "Bắt đầu cùng ReCut"}
            </h1>
            <p className="text-muted-foreground text-sm">
              Nền tảng tối ưu hiệu suất sáng tạo chuyên biệt cho Skincare.
            </p>
          </div>

          {/* OAuth Buttons */}
          <div className="space-y-3">
            <button
              onClick={() => navigate("/app")}
              className="flex w-full items-center justify-center gap-3 rounded-xl border border-border bg-surface-raised px-4 py-3.5 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-surface-overlay"
            >
              <GoogleIcon className="h-5 w-5 text-foreground" />
              Tiếp tục với Google
            </button>
            <button
              onClick={() => navigate("/app")}
              className="flex w-full items-center justify-center gap-3 rounded-xl border border-border bg-surface-raised px-4 py-3.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-surface-overlay"
            >
              <TikTokIcon className="h-5 w-5 text-white" />
              Tiếp tục với TikTok
            </button>
            <button
              onClick={() => navigate("/app")}
              className="flex w-full items-center justify-center gap-3 rounded-xl border border-border bg-surface-raised px-4 py-3.5 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-surface-overlay"
            >
              <Facebook className="h-5 w-5 text-[#1877F2]" />
              Tiếp tục với Facebook
            </button>
            <button
              onClick={() => navigate("/app")}
              className="flex w-full items-center justify-center gap-3 rounded-xl border border-border bg-surface-raised px-4 py-3.5 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-surface-overlay"
            >
              <Mail className="h-5 w-5 text-muted-foreground" />
              Tiếp tục với Email
            </button>
          </div>

          {/* Toggle Login/Signup */}
          <div className="mt-8 text-center text-sm text-muted-foreground">
            {isLogin ? "Chưa có tài khoản?" : "Đã có tài khoản?"}{" "}
            <button
              onClick={() => setIsLogin(!isLogin)}
              className="font-bold text-primary hover:text-[#FF436B] hover:underline underline-offset-4 transition-colors cursor-pointer"
            >
              {isLogin ? "Đăng ký ngay" : "Đăng nhập"}
            </button>
          </div>

          {/* Footer Terms */}
          <p className="mt-12 text-center text-xs text-muted-foreground/70 leading-relaxed">
            Bằng việc đăng nhập, bạn đồng ý với{" "}
            <a href="#" className="underline hover:text-ink transition-colors">
              Điều khoản dịch vụ
            </a>{" "}
            và{" "}
            <a href="#" className="underline hover:text-ink transition-colors">
              Chính sách bảo mật
            </a>{" "}
            của chúng tôi.
          </p>
        </div>
      </div>
    </div>
  );
}
