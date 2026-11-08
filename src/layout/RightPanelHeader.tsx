import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  MessageSquare,
  Settings,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface RightPanelHeaderProps {
  className?: string;
  isScrolled?: boolean;
}

export function RightPanelHeader({ className, isScrolled = false }: RightPanelHeaderProps) {
  const navigate = useNavigate();
  const [bannerVisible, setBannerVisible] = useState(true);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);

  return (
    <>
      <header
        className={cn(
          'relative hidden lg:flex h-16 shrink-0 items-center justify-between px-5 bg-transparent select-none z-10',
          className
        )}
      >
        {/* Left / Center: Announcement Banner (Magnific style) */}
        <div className="flex items-center gap-3 min-w-0 xl:absolute xl:left-1/2 xl:max-w-[calc(100%-620px)] xl:-translate-x-1/2 2xl:max-w-[calc(100%-700px)]">
          {bannerVisible && !isScrolled && (
            <div className="flex h-10 min-w-0 max-w-full items-center gap-2 rounded-xl bg-surface-raised px-3 whitespace-nowrap">
              <span className="flex shrink-0 items-center gap-1 rounded-sm bg-primary/10 px-2 py-1 text-[11px] leading-4 font-bold text-primary tracking-wide uppercase">
                <Sparkles className="h-3 w-3" />
                25% OFF
              </span>
              <span className="shrink-0 text-sm leading-5 font-semibold text-foreground truncate">
                Tiết kiệm với gói hàng năm
              </span>
              <span className="min-w-0 flex-1 truncate text-[13px] leading-5 text-muted-foreground hidden 2xl:inline" title="Tín dụng có giá trị trong 1 năm — không đặt lại hàng tháng.">
                Tín dụng có giá trị trong 1 năm — không đặt lại hàng tháng.
              </span>
              <button
                type="button"
                onClick={() => setPricingOpen(true)}
                className="ml-1 flex h-7 shrink-0 items-center rounded-md bg-foreground text-background px-3 text-xs font-bold shadow-2xs hover:opacity-85 active:scale-95 transition-all cursor-pointer"
              >
                Xem giá
              </button>
              <button
                type="button"
                onClick={() => setBannerVisible(false)}
                aria-label="Đóng thông báo"
                className="ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground/60 hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Right Actions: Pricing Link, + Mời, Settings, Message, Avatar */}
        <div className="relative z-10 flex items-center gap-2.5 shrink-0 ml-auto">
          {/* Bảng giá (Pink text button) */}
          <button
            type="button"
            onClick={() => setPricingOpen(true)}
            className="text-xs font-bold text-primary hover:text-primary-hover active:scale-95 transition-all px-2 py-1 cursor-pointer"
          >
            Bảng giá
          </button>

          {/* + Mời button */}
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="flex items-center gap-1.5 h-8 px-3 rounded-xl bg-surface-raised hover:bg-surface-hover text-foreground text-xs font-semibold border border-border/70 shadow-2xs transition-all active:scale-95 cursor-pointer group"
          >
            <UserPlus className="h-3.5 w-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
            <span>Mời</span>
          </button>

          {/* Settings button */}
          <button
            type="button"
            onClick={() => navigate('/app/settings')}
            aria-label="Cài đặt hệ thống"
            title="Cài đặt"
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-surface-raised hover:bg-surface-hover text-muted-foreground hover:text-foreground border border-border/70 shadow-2xs transition-all active:scale-95 cursor-pointer"
          >
            <Settings className="h-4 w-4" />
          </button>

          {/* Feedback / Messages */}
          <button
            type="button"
            onClick={() => navigate('/app/settings')}
            aria-label="Thông báo và phản hồi"
            title="Thông báo"
            className="relative flex h-8 w-8 items-center justify-center rounded-xl bg-surface-raised hover:bg-surface-hover text-muted-foreground hover:text-foreground border border-border/70 shadow-2xs transition-all active:scale-95 cursor-pointer"
          >
            <MessageSquare className="h-4 w-4" />
            <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground border border-card">
              3
            </span>
          </button>

          {/* User Profile Avatar */}
          <div
            onClick={() => navigate('/app/settings')}
            title="Hồ sơ người dùng (Ngọc Tuấn)"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-raised text-xs font-bold text-foreground border border-border shadow-2xs cursor-pointer hover:ring-2 hover:ring-primary/20 transition-all ml-1"
          >
            NT
          </div>
        </div>
      </header>

      {/* Pricing Modal */}
      <Dialog open={pricingOpen} onOpenChange={setPricingOpen}>
        <DialogContent className="sm:max-w-[540px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-xl font-bold font-heading">
              <span className="text-primary">ReCut</span> Gói thành viên
            </DialogTitle>
            <DialogDescription>
              Tăng tốc quy trình sáng tạo short-form video với GPU đám mây chuyên dụng.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="rounded-2xl border border-border p-4 bg-surface-raised flex flex-col justify-between">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Cá nhân</span>
                <div className="mt-2 text-2xl font-extrabold text-foreground font-heading">499.000₫<span className="text-xs font-normal text-muted-foreground">/tháng</span></div>
                <p className="mt-2 text-xs text-muted-foreground">500 lượt tạo creative AI, phân tích hook, storyboard chuẩn Beauty & Skincare.</p>
              </div>
              <button
                type="button"
                onClick={() => setPricingOpen(false)}
                className="mt-4 w-full h-9 rounded-xl border border-border bg-card font-semibold text-xs text-foreground hover:bg-surface-hover transition-colors"
              >
                Gói hiện tại
              </button>
            </div>

            <div className="rounded-2xl border-2 border-primary p-4 bg-primary/5 flex flex-col justify-between relative">
              <span className="absolute -top-2.5 right-4 rounded-full bg-primary px-2 py-0.5 text-[9px] font-bold text-primary-foreground uppercase tracking-wide">
                Khuyên dùng
              </span>
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-primary">Pro Studio</span>
                <div className="mt-2 text-2xl font-extrabold text-foreground font-heading">1.490.000₫<span className="text-xs font-normal text-muted-foreground">/tháng</span></div>
                <p className="mt-2 text-xs text-muted-foreground">Không giới hạn variants, ưu tiên hàng đợi GPU, Pattern Memory độc quyền.</p>
              </div>
              <button
                type="button"
                onClick={() => setPricingOpen(false)}
                className="mt-4 w-full h-9 rounded-xl bg-primary font-bold text-xs text-primary-foreground hover:bg-primary-hover transition-colors shadow-xs"
              >
                Nâng cấp Pro
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Invite Modal */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold font-heading">
              Mời thành viên vào Không gian
            </DialogTitle>
            <DialogDescription>
              Chia sẻ quyền truy cập vào các dự án và thư viện creative của bạn.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="flex gap-2">
              <input
                type="email"
                placeholder="email@example.com"
                className="flex-1 h-10 px-3 rounded-xl border border-border bg-surface-raised text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="h-10 px-4 rounded-xl bg-primary text-primary-foreground font-bold text-xs hover:bg-primary-hover transition-colors shadow-xs"
              >
                Gửi lời mời
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
