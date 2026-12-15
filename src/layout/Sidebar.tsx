import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { useEffect, useState, type ComponentType } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  // Brain,
  FolderKanban,
  GraduationCap,
  // Grid2X2,
  Home,
  LayoutGrid,
  MoreHorizontal,
  Palette,
  PanelLeftClose,
  Plug,
  Plus,
  Search,
  Settings,
  // TestTube2,
  LogOut,
  CreditCard,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from '@/app/providers/AppProviders';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const mainNav = [
  { to: "/app", label: "Trang chủ", icon: Home },
  { to: "/app/projects", label: "Dự án", icon: FolderKanban },
  { to: "/app/design-generation", label: "Thiết kế quảng cáo", icon: Palette },
  // Temporarily hidden nav items (routes retained in AppRouter):
  // { to: "/app/creative-library", label: "Creative Library", icon: Grid2X2 },
  // { to: "/app/confidence-memory", label: "Pattern Memory", icon: Brain },
  // { to: "/app/experiments", label: "Thử nghiệm", icon: TestTube2 },
];

const extraNav = [
  { to: "/app/projects", label: "Tất cả công cụ", icon: LayoutGrid },
];

const searchItems = [...mainNav, ...extraNav];

interface SidebarProps {
  onNavigate?: () => void;
  isMobileDrawer?: boolean;
}

export function Sidebar({ onNavigate, isMobileDrawer = false }: SidebarProps) {
  const navigate = useNavigate();
  const { status: authStatus, subject, logoutPending, signOut } = useAuth();
  const [searchOpen, setSearchOpen] = useState(false);

  // User preference for pinning collapsed vs expanded (Magnific style)
  const [isPinnedCollapsed, setIsPinnedCollapsed] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("recut-sidebar-collapsed") === "true";
    }
    return false;
  });

  const toggleCollapse = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsPinnedCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("recut-sidebar-collapsed", String(next));
      return next;
    });
  };

  // Strictly controlled by user toggle / mobile drawer, NO hover auto-expansion
  const isExpanded = isMobileDrawer || !isPinnedCollapsed;

  const handleItemClick = (callback?: () => void) => {
    callback?.();
    onNavigate?.();
  };

  useEffect(() => {
    const openSearch = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    };

    window.addEventListener("keydown", openSearch);
    return () => window.removeEventListener("keydown", openSearch);
  }, []);

  const goTo = (to: string) => {
    handleItemClick(() => {
      setSearchOpen(false);
      navigate(to);
    });
  };

  const handleSignOut = () => {
    void signOut().then(success => { if (success) goTo('/auth'); });
  };

  return (
    <>
      <aside
        aria-label="ReCut Navigation Rail"
        className={cn(
          "flex flex-col select-none",
          isMobileDrawer
            ? "h-full w-full bg-white dark:bg-[#141414] border-none overflow-y-auto"
            : cn(
                "h-full rounded-2xl border border-border/70 bg-white dark:bg-[#141414] shadow-xs overflow-hidden",
                "transition-[width] duration-200 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)]",
                isExpanded ? "w-[204px]" : "w-[58px]"
              )
        )}
      >
        {/* Brand Mark Row + Panel Collapse Toggle (Magnific style) */}
        <div className="h-12 shrink-0 flex items-center justify-between px-2.5">
          {isExpanded ? (
            <>
              <div
                onClick={() => goTo("/app")}
                className="flex items-center h-9 rounded-xl cursor-pointer group min-w-0 pl-1.5"
              >
                <div className="h-full flex items-center justify-center shrink-0 w-6">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary text-white shadow-xs transition-transform group-hover:scale-105">
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current">
                      <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
                    </svg>
                  </div>
                </div>
                <div className="overflow-hidden whitespace-nowrap pl-2">
                  <span className="text-[15px] font-extrabold tracking-tight text-foreground font-heading">
                    ReCut
                  </span>
                </div>
              </div>

              {!isMobileDrawer && (
                <button
                  type="button"
                  onClick={toggleCollapse}
                  aria-label="Thu gọn thanh điều hướng"
                  title="Thu gọn thanh điều hướng"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-black/5 dark:hover:bg-white/5 hover:text-foreground transition-colors shrink-0 cursor-pointer"
                >
                  <PanelLeftClose className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          ) : (
            <div className="w-full flex items-center justify-center">
              <button
                type="button"
                onClick={toggleCollapse}
                aria-label="Mở rộng thanh điều hướng"
                title="Mở rộng thanh điều hướng"
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-white shadow-xs hover:scale-105 transition-transform cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current">
                  <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
                </svg>
              </button>
            </div>
          )}
        </div>

        {/* Create Action Button (Magnific style: small pink square with plus + "Tạo" text) */}
        <div className="px-2.5 py-1 shrink-0">
          <button
            type="button"
            onClick={() => goTo("/app/projects")}
            className={cn(
              "group flex items-center rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer text-left",
              isExpanded ? "w-full h-[34px] px-2 gap-2.5" : "w-8 h-8 mx-auto justify-center"
            )}
            title="Tạo dự án mới"
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-primary text-white shadow-xs group-hover:scale-105 transition-transform">
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
            </span>
            {isExpanded && (
              <span className="text-[13px] font-semibold text-foreground tracking-tight">
                Tạo
              </span>
            )}
          </button>
        </div>

        {/* Navigation List (Magnific style clean icons + soft gray active pill) */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-1 scrollbar-none space-y-0.5">
          {mainNav.map((item) => (
            <NavItem
              key={item.to}
              {...item}
              isExpanded={isExpanded}
              onClick={() => handleItemClick()}
            />
          ))}

          {/* Global Search Nav Item */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Tìm kiếm (⌘K)"
            title={!isExpanded ? "Tìm kiếm (⌘K)" : undefined}
            className={cn(
              "w-full h-[34px] flex items-center rounded-lg text-muted-foreground hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-foreground transition-colors duration-150 cursor-pointer group px-2",
              !isExpanded && "justify-center px-0"
            )}
          >
            <div className="flex items-center justify-center shrink-0 w-5 h-5">
              <Search className="h-4 w-4 stroke-[1.75] text-muted-foreground group-hover:text-foreground" />
            </div>
            {isExpanded && (
              <div className="flex items-center justify-between flex-1 overflow-hidden whitespace-nowrap pl-2.5 pr-1">
                <span className="text-[13px] font-normal text-muted-foreground group-hover:text-foreground truncate">
                  Tìm kiếm
                </span>
              </div>
            )}
          </button>

          {/* Divider Line */}
          <div className="pt-2 pb-1">
            <div className="h-px w-full bg-border/50" />
          </div>

          {/* Extra tools (Tất cả công cụ) */}
          {extraNav.map((item) => (
            <NavItem
              key={item.label}
              {...item}
              isExpanded={isExpanded}
              onClick={() => handleItemClick()}
            />
          ))}
        </nav>

        {/* Bottom Toolbar (Magnific style 4-icon row) */}
        <div className="mt-auto px-2.5 pb-3.5 pt-2 shrink-0">
          {isExpanded ? (
            <div className="flex items-center justify-between px-1">
              {/* Tool 1: Plug / API integration with pink dot */}
              <button
                type="button"
                onClick={() => goTo("/app/projects")}
                className="relative flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-black/5 dark:hover:bg-white/5 hover:text-foreground transition-colors cursor-pointer"
                title="Tích hợp & API"
                aria-label="Tích hợp & API"
              >
                <Plug className="h-4 w-4" />
                <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-primary" />
              </button>

              {/* Tool 2: GraduationCap / Tutorials */}
              <button
                type="button"
                onClick={() => goTo("/app")}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-black/5 dark:hover:bg-white/5 hover:text-foreground transition-colors cursor-pointer"
                title="Hướng dẫn sử dụng"
                aria-label="Hướng dẫn sử dụng"
              >
                <GraduationCap className="h-4 w-4" />
              </button>

              {/* Tool 3: Theme Toggle */}
              <ThemeToggle
                className="h-7 w-7 border-0 bg-transparent hover:bg-black/5 dark:hover:bg-white/5 text-muted-foreground hover:text-foreground transition-colors p-0 justify-center shadow-none"
                showLabel={false}
              />

              {/* Tool 4: More options / User Account */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-black/5 dark:hover:bg-white/5 hover:text-foreground transition-colors cursor-pointer"
                    title="Tài khoản & Cài đặt"
                    aria-label="Tài khoản & Cài đặt"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52 rounded-xl p-1.5">
                  <DropdownMenuLabel className="font-normal px-2 py-1.5">
                    <div className="flex items-center gap-2">
                      <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-white text-[10px] font-bold">
                        RC
                      </div>
                      <div className="min-w-0 flex flex-col">
                        <span className="text-xs font-bold text-foreground truncate">{authStatus === 'AUTHENTICATED' ? 'Tài khoản ReCut' : 'Bản demo ReCut'}</span>
                        <span className="text-[10px] text-muted-foreground truncate">{subject ? 'Phiên riêng tư' : 'Dữ liệu demo'}</span>
                      </div>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => goTo("/app/settings")} className="cursor-pointer gap-2 rounded-lg text-xs">
                    <Settings className="h-3.5 w-3.5 text-muted-foreground" />
                    Cài đặt tài khoản
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => goTo("/app/projects")} className="cursor-pointer gap-2 rounded-lg text-xs">
                    <CreditCard className="h-3.5 w-3.5 text-muted-foreground" />
                    Quản lý gói & Bảng giá
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={authStatus !== 'AUTHENTICATED' || !subject || logoutPending || import.meta.env.VITE_AUTH_MODE === 'dev'} onClick={handleSignOut} className="cursor-pointer gap-2 rounded-lg text-xs text-destructive">
                    <LogOut className="h-3.5 w-3.5" />
                    {logoutPending ? 'Đang đăng xuất…' : 'Đăng xuất'}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : (
            /* Collapsed Column */
            <div className="flex flex-col items-center gap-2">
              <ThemeToggle
                className="h-8 w-8 border-0 bg-transparent hover:bg-black/5 dark:hover:bg-white/5 text-muted-foreground hover:text-foreground transition-colors p-0 justify-center shadow-none"
                showLabel={false}
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-muted/60 text-muted-foreground hover:text-foreground text-[10px] font-bold border border-border/60"
                    title="Tài khoản ReCut"
                  >
                    RC
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" side="right" className="w-48 rounded-xl p-1.5 ml-2">
                  <DropdownMenuLabel className="text-xs font-bold">Tài khoản ReCut</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => goTo("/app/settings")} className="text-xs cursor-pointer">
                    Cài đặt
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={authStatus !== 'AUTHENTICATED' || !subject || logoutPending || import.meta.env.VITE_AUTH_MODE === 'dev'} onClick={handleSignOut} className="text-xs text-destructive cursor-pointer">
                    {logoutPending ? 'Đang đăng xuất…' : 'Đăng xuất'}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>
      </aside>

      <CommandDialog open={searchOpen} onOpenChange={setSearchOpen}>
        <CommandInput placeholder="Tìm trang hoặc tính năng…" />
        <CommandList className="h-[296px] max-h-[296px]">
          <CommandEmpty className="py-16 text-center text-sm text-muted-foreground">
            Không tìm thấy kết quả.
          </CommandEmpty>
          <CommandGroup heading="Điều hướng">
            {searchItems.map((item) => {
              const Icon = item.icon;
              return (
                <CommandItem
                  key={`${item.to}-${item.label}`}
                  onSelect={() => goTo(item.to)}
                >
                  <Icon className="mr-2.5 h-4 w-4 shrink-0" />
                  {item.label}
                </CommandItem>
              );
            })}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}

interface NavItemProps {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  isExpanded: boolean;
  onClick?: () => void;
  badge?: string | number;
}

function NavItem({ to, label, icon: Icon, isExpanded, onClick, badge }: NavItemProps) {
  return (
    <NavLink
      to={to}
      end={to === "/app"}
      onClick={onClick}
      aria-label={label}
      title={!isExpanded ? label : undefined}
      className={({ isActive }) =>
        cn(
          "w-full h-[34px] flex items-center rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer group px-2",
          isActive
            ? "bg-[#EAEAEA] dark:bg-[#222222] text-foreground font-semibold shadow-2xs"
            : "text-muted-foreground hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-foreground",
          !isExpanded && "justify-center px-0"
        )
      }
    >
      {({ isActive }) => (
        <>
          <div className="flex items-center justify-center shrink-0 w-5 h-5">
            <Icon
              className={cn(
                "h-4 w-4 transition-colors stroke-[1.75]",
                isActive
                  ? "text-foreground"
                  : "text-muted-foreground group-hover:text-foreground"
              )}
            />
          </div>

          {isExpanded && (
            <div className="flex items-center justify-between flex-1 overflow-hidden whitespace-nowrap pl-2.5 pr-1 transition-all duration-150">
              <span
                className={cn(
                  "text-[13px] tracking-tight truncate",
                  isActive
                    ? "text-foreground font-semibold"
                    : "font-normal text-muted-foreground group-hover:text-foreground"
                )}
              >
                {label}
              </span>
              {badge && (
                <span className="rounded-full bg-primary/10 px-1.5 py-0.2 text-[9px] font-bold text-primary">
                  {badge}
                </span>
              )}
            </div>
          )}
        </>
      )}
    </NavLink>
  );
}
