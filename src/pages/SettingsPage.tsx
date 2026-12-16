import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { useNavigate } from 'react-router-dom';
import { RotateCcw, Settings as SettingsIcon, Bell, Globe, Shield, CreditCard, ChevronDown } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useReCutStore } from '@/store/useReCutStore';
import { toast } from 'sonner';
import { useAuth } from '@/app/providers/AppProviders';
import { useMe } from '@/features/admin';

import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';

type SettingsLanguage = 'en' | 'vi';

interface SettingsLanguageOption {
  readonly code: SettingsLanguage;
  readonly label: string;
}

const SETTINGS_LANGUAGE_KEY = 'recut-app-language';
const SETTINGS_LANGUAGE_OPTIONS: readonly SettingsLanguageOption[] = [
  { code: 'en', label: 'English' },
  { code: 'vi', label: 'Tiếng Việt' },
];

function readSettingsLanguage(): SettingsLanguage {
  try {
    return localStorage.getItem(SETTINGS_LANGUAGE_KEY) === 'en' ? 'en' : 'vi';
  } catch {
    return 'vi';
  }
}

export function SettingsPage() {
  const navigate = useNavigate();
  const auth = useAuth();
  const me = useMe({ enabled: auth.status === 'AUTHENTICATED' });
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const logoutLock = useRef(false);
  const [signingOut, setSigningOut] = useState(false);
  const confirmed = auth.status === 'AUTHENTICATED' && !me.isError && me.data?.status === 'active';
  const handleLogout = async () => {
    if (logoutLock.current) return;
    logoutLock.current = true;
    setSigningOut(true);
    setLogoutError(null);
    try {
      if (!await auth.signOut()) {
        setLogoutError('Không thể đăng xuất. Vui lòng thử lại.');
        return;
      }
      navigate('/auth', { replace: true });
      window.dispatchEvent(new PopStateEvent('popstate'));
    } catch {
      setLogoutError('Không thể đăng xuất. Vui lòng thử lại.');
    } finally {
      logoutLock.current = false;
      setSigningOut(false);
    }
  };
  const resetDemo = useReCutStore((s) => s.resetDemo);
  const demoMode = useReCutStore((s) => s.demoMode);

  const handleReset = () => {
    resetDemo();
    toast.success('Đã đặt lại demo về trạng thái ban đầu.');
    navigate('/');
  };

  return (
    <div className="mx-auto max-w-[900px] px-6 py-8">
      <PageHeader
        title="Cài đặt"
        subtitle="Quản lý tài khoản, demo và tùy chọn hệ thống."
      />

      <div className="mt-8 space-y-6">
        <section aria-labelledby="settings-account-title" className="rounded-xl border border-border bg-surface p-5">
          <h2 id="settings-account-title" className="text-base font-semibold text-ink">Tài khoản</h2>
          <div className="mt-4 flex flex-col gap-4 rounded-lg bg-surface-alt p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-2">
              <p role="status" className="text-sm font-medium text-ink">{confirmed
                ? 'Đã đăng nhập'
                : auth.status === 'AUTHENTICATED'
                  ? me.isError ? 'Chưa thể xác minh tài khoản' : 'Đang xác minh tài khoản…'
                  : 'Chưa đăng nhập'}</p>
              {confirmed && me.data && <>
                {me.data.fullName && <p className="break-words text-sm text-ink">{me.data.fullName}</p>}
                <p className="break-all text-sm text-muted-foreground">{me.data.email}</p>
                <StatusBadge variant="muted">{me.data.role === 'admin' ? 'Quản trị viên' : me.data.role === 'reviewer' ? 'Người đánh giá' : 'Người dùng'}</StatusBadge>
              </>}
              {auth.status === 'AUTHENTICATED' && me.isError && <Button variant="outline" onClick={() => { void me.refetch(); }}>Thử lại</Button>}
            </div>
            {auth.status === 'AUTHENTICATED' && <Button variant="outline"
              className="shrink-0 border-destructive/30 text-destructive hover:bg-destructive/10"
              disabled={auth.logoutPending || signingOut} onClick={() => { void handleLogout(); }}>
              {auth.logoutPending || signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
            </Button>}
          </div>
          {logoutError && <p role="alert" className="mt-3 text-sm text-destructive">{logoutError}</p>}
        </section>
        {/* Demo section */}
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center gap-2">
            <SettingsIcon className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-base font-semibold text-ink">Chế độ demo</h2>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Đặt lại toàn bộ dữ liệu demo về trạng thái ban đầu. Điều này sẽ khôi phục dự án, creative, dữ liệu hiệu suất, giả thuyết, biến thể, thử nghiệm và bộ nhớ học hỏi về giá trị mặc định.
          </p>
          <div className="mt-4 flex items-center justify-between rounded-lg bg-surface-alt px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-ink">Trạng thái demo</span>
              <StatusBadge variant={demoMode ? 'success' : 'muted'}>
                {demoMode ? 'Đang hoạt động' : 'Chưa kích hoạt'}
              </StatusBadge>
            </div>
            <Button
              onClick={handleReset}
              variant="outline"
              className="border-primary/30 text-primary hover:bg-primary/10"
            >
              <RotateCcw className="mr-2 h-4 w-4" />
              Đặt lại demo
            </Button>
          </div>
        </div>

        {/* General settings */}
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-base font-semibold text-ink">Cài đặt chung</h2>
          </div>
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between rounded-lg bg-surface-alt px-4 py-3">
              <span className="text-sm text-muted-foreground">Chế độ hiển thị (Sáng / Tối)</span>
              <ThemeToggle className="h-8 w-8" />
            </div>
            <div className="flex items-center justify-between gap-4 rounded-lg bg-surface-alt px-4 py-3">
              <span className="text-sm text-muted-foreground">Ngôn ngữ</span>
              <SettingsLanguageSelect />
            </div>
            <SettingRow label="Múi giờ" value="ICT (UTC+7)" />
            <SettingRow label="Đơn vị tiền tệ" value="VND (đ)" />
          </div>
        </div>

        {/* Notifications */}
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-base font-semibold text-ink">Thông báo</h2>
          </div>
          <div className="mt-4 space-y-3">
            <ToggleRow label="Email thông báo" defaultChecked />
            <ToggleRow label="Thông báo trong ứng dụng" defaultChecked />
            <ToggleRow label="Thông báo thử nghiệm hoàn tất" defaultChecked />
            <ToggleRow label="Thông báo bài học mới" defaultChecked={false} />
          </div>
        </div>

        {/* Security */}
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-base font-semibold text-ink">Bảo mật</h2>
          </div>
          <div className="mt-4 space-y-3">
            <ToggleRow label="Xác thực hai yếu tố" defaultChecked={false} />
            <ToggleRow label="Lịch sử đăng nhập" defaultChecked />
          </div>
        </div>

        {/* Billing */}
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-base font-semibold text-ink">Thanh toán</h2>
          </div>
          <div className="mt-4 rounded-lg bg-surface-alt p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-ink">Gói Pro</p>
                <p className="text-xs text-muted-foreground">Đã sử dụng 78% giới hạn</p>
              </div>
              <Button className="bg-primary hover:bg-primary-hover active:bg-primary-active text-white">
                Nâng cấp gói
              </Button>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-border">
              <div className="h-full rounded-full bg-primary" style={{ width: '78%' }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SettingsLanguageSelect() {
  const [language, setLanguage] = useState<SettingsLanguage>(readSettingsLanguage);
  const [isOpen, setIsOpen] = useState(false);
  const [pendingFocusIndex, setPendingFocusIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const activeIndex = SETTINGS_LANGUAGE_OPTIONS.findIndex((item) => item.code === language);
  const activeOption = SETTINGS_LANGUAGE_OPTIONS[activeIndex === -1 ? 1 : activeIndex];

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || pendingFocusIndex === null) return;
    optionRefs.current[pendingFocusIndex]?.focus();
    setPendingFocusIndex(null);
  }, [isOpen, pendingFocusIndex]);

  const handleSelect = (option: SettingsLanguageOption) => {
    setLanguage(option.code);
    try {
      localStorage.setItem(SETTINGS_LANGUAGE_KEY, option.code);
    } catch {
      /* Memory-only selection remains usable when browser storage is blocked. */
    }
    setIsOpen(false);
    triggerRef.current?.focus();
    if (option.code !== language) {
      toast.success(`Đã chọn ngôn ngữ: ${option.label}`);
    }
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const currentIndex = activeIndex === -1 ? 1 : activeIndex;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setPendingFocusIndex((currentIndex + 1) % SETTINGS_LANGUAGE_OPTIONS.length);
      setIsOpen(true);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setPendingFocusIndex(
        (currentIndex - 1 + SETTINGS_LANGUAGE_OPTIONS.length) % SETTINGS_LANGUAGE_OPTIONS.length,
      );
      setIsOpen(true);
    }
  };

  const handleOptionKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      optionRefs.current[(index + 1) % SETTINGS_LANGUAGE_OPTIONS.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      optionRefs.current[
        (index - 1 + SETTINGS_LANGUAGE_OPTIONS.length) % SETTINGS_LANGUAGE_OPTIONS.length
      ]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      optionRefs.current[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      optionRefs.current[SETTINGS_LANGUAGE_OPTIONS.length - 1]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === 'Tab') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0">
      <button
        ref={triggerRef}
        type="button"
        lang={language}
        title={activeOption.label}
        aria-label={`Ngôn ngữ: ${activeOption.label}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm font-semibold leading-none transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [@media(pointer:coarse)]:h-10 ${
          isOpen
            ? 'border-foreground/75 bg-surface text-foreground shadow-sm dark:border-white dark:bg-[#0F1422] dark:text-white dark:shadow-[0_0_0_1px_rgba(255,255,255,0.12)]'
            : 'border-border-strong bg-surface text-foreground hover:border-border-selected hover:bg-surface-hover dark:border-white/55 dark:bg-[#0B0F1A]/95 dark:text-white dark:hover:border-white/90 dark:hover:bg-[#111727]'
        }`}
      >
        <Globe className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span className="whitespace-nowrap">{activeOption.label}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 opacity-90 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
          strokeWidth={2}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Chọn ngôn ngữ"
          className="absolute right-0 top-full z-50 mt-2 min-w-[196px] rounded-2xl border border-border bg-popover p-1.5 shadow-lg backdrop-blur-xl dark:border-white/10 dark:bg-[#090D16] dark:shadow-[0_18px_44px_rgba(0,0,0,0.75)]"
        >
          {SETTINGS_LANGUAGE_OPTIONS.map((option, index) => {
            const isSelected = language === option.code;
            return (
              <button
                key={option.code}
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                type="button"
                role="option"
                lang={option.code}
                aria-selected={isSelected}
                onClick={() => handleSelect(option)}
                onKeyDown={(event) => handleOptionKeyDown(event, index)}
                className={`flex w-full cursor-pointer items-center whitespace-nowrap rounded-xl px-3.5 py-2.5 text-left text-sm leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-10 ${
                  isSelected
                    ? 'bg-surface-selected font-semibold text-foreground dark:bg-[#15203B] dark:text-white'
                    : 'font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SettingRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded-lg bg-surface-alt px-4 py-3">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm font-medium text-ink">{value}</span>
    </div>
  );
}

function ToggleRow({ label, defaultChecked }: { label: string; defaultChecked: boolean }) {
  return (
    <div className="flex items-center justify-between rounded-lg bg-surface-alt px-4 py-3">
      <span className="text-sm text-ink">{label}</span>
      <Switch defaultChecked={defaultChecked} />
    </div>
  );
}
