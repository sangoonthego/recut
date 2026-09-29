import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { useEffect, useRef, useState, type ComponentType } from "react";
import { NavLink, useNavigate, useLocation } from "react-router-dom";
import {
  Brain,
  ChevronRight,
  FolderKanban,
  Grid2X2,
  Home,
  Search,
  TestTube2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

const mainNav = [
  { to: "/app", label: "Trang chủ", icon: Home },
  { to: "/app/projects", label: "Dự án", icon: FolderKanban },
  { to: "/app/creative-library", label: "Creative Library", icon: Grid2X2 },
  { to: "/app/confidence-memory", label: "Pattern Memory", icon: Brain },
  { to: "/app/experiments", label: "Thử nghiệm", icon: TestTube2 },
];

const searchItems = mainNav;

interface SidebarProps {
  onNavigate?: () => void;
  isMobileDrawer?: boolean;
}

export function Sidebar({ onNavigate, isMobileDrawer = false }: SidebarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchOpen, setSearchOpen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocusWithin, setIsFocusWithin] = useState(false);
  const closeTimeoutRef = useRef<number | null>(null);

  const isExpanded = isMobileDrawer || isHovered || isFocusWithin;

  // Auto-collapse immediately when route changes
  useEffect(() => {
    setIsHovered(false);
    setIsFocusWithin(false);
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [location.pathname]);

  const handleMouseEnter = () => {
    if (isMobileDrawer) return;
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    if (isMobileDrawer) return;
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
    }
    closeTimeoutRef.current = window.setTimeout(() => {
      setIsHovered(false);
      closeTimeoutRef.current = null;
    }, 120);
  };

  const handleFocus = () => {
    if (!isMobileDrawer) setIsFocusWithin(true);
  };

  const handleBlur = (e: React.FocusEvent) => {
    if (isMobileDrawer) return;
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setIsFocusWithin(false);
    }
  };

  // Immediate collapse when clicking any navigation link
  const handleItemClick = (callback?: () => void) => {
    setIsHovered(false);
    setIsFocusWithin(false);
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    callback?.();
    onNavigate?.();
  };

  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    };
  }, []);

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

  return (
    <>
      <aside
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
        aria-label="ReCut Navigation Rail"
        className={cn(
          "flex flex-col select-none",
          isMobileDrawer
            ? "h-full w-full bg-sidebar border-none"
            : cn(
                "fixed top-0 left-0 bottom-0 z-40 border-none",
                "transition-[width,background-color] duration-200 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)]",
                isExpanded
                  ? "w-[228px] bg-sidebar border-none shadow-none"
                  : "w-[72px] bg-transparent border-none shadow-none"
              )
        )}
      >
        {/* Brand Mark Row — Fixed 56px center slot within px-2 (centers mark at x=36px) */}
        <div className="h-16 shrink-0 flex items-center px-2">
          <div
            onClick={() => goTo("/app")}
            className="w-full flex items-center h-12 rounded-xl cursor-pointer group"
          >
            <div className="w-[56px] min-w-[56px] h-full flex items-center justify-center shrink-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-primary text-primary-foreground shadow-xs transition-transform group-hover:scale-105">
                <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current">
                  <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
                </svg>
              </div>
            </div>
            <div
              className={cn(
                "overflow-hidden whitespace-nowrap transition-all duration-150 pl-1.5",
                isExpanded
                  ? "opacity-100 translate-x-0"
                  : "opacity-0 -translate-x-2 pointer-events-none"
              )}
            >
              <span className="text-xl font-extrabold tracking-tight text-foreground">
                ReCut
              </span>
            </div>
          </div>
        </div>

        {/* Global Search Action */}
        <div className="px-2 py-1">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Tìm kiếm nhanh (⌘K)"
            className="w-full h-10 flex items-center rounded-xl transition-colors duration-150 text-muted-foreground hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer group"
          >
            <div className="w-[56px] min-w-[56px] h-full flex items-center justify-center shrink-0">
              <div className="h-9 w-9 flex items-center justify-center rounded-xl text-muted-foreground group-hover:text-foreground">
                <Search className="h-5 w-5 stroke-[1.8]" />
              </div>
            </div>
            <div
              className={cn(
                "flex items-center justify-between flex-1 overflow-hidden whitespace-nowrap pr-3 transition-all duration-150",
                isExpanded
                  ? "opacity-100 translate-x-0"
                  : "opacity-0 -translate-x-2 pointer-events-none"
              )}
            >
              <span className="text-[13px] font-medium text-left">Tìm kiếm...</span>
              <kbd className="rounded border border-border bg-surface-raised px-1.5 py-0.5 font-sans text-[9px] font-bold text-muted-foreground shadow-2xs">
                ⌘K
              </kbd>
            </div>
          </button>
        </div>

        {/* Navigation List */}
        <nav className="flex-1 overflow-y-auto px-2 py-1 scrollbar-none space-y-0.5">
          {mainNav.map((item) => (
            <NavItem
              key={item.to}
              {...item}
              isExpanded={isExpanded}
              onClick={() => handleItemClick()}
            />
          ))}
        </nav>

        {/* Theme Toggle Utility */}
        <div className="px-2 py-1">
          <ThemeToggle
            className={cn(
              "w-full h-10 border-0 bg-transparent hover:bg-surface-raised transition-colors duration-150 justify-start",
              !isExpanded && "px-0 justify-center"
            )}
            showLabel={isExpanded}
          />
        </div>

        {/* Bottom Profile Row */}
        <div className="mt-auto px-2 pb-3 pt-2">
          <div
            onClick={() => goTo("/app/settings")}
            aria-label="Tài khoản người dùng"
            className="w-full h-11 flex items-center rounded-xl transition-colors duration-150 text-muted-foreground hover:bg-surface-raised hover:text-foreground cursor-pointer group"
          >
            <div className="w-[56px] min-w-[56px] h-full flex items-center justify-center shrink-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-raised text-xs font-bold text-foreground border border-border">
                NT
              </div>
            </div>
            <div
              className={cn(
                "flex items-center justify-between flex-1 overflow-hidden whitespace-nowrap pr-2 transition-all duration-150",
                isExpanded
                  ? "opacity-100 translate-x-0"
                  : "opacity-0 -translate-x-2 pointer-events-none"
              )}
            >
              <div className="min-w-0 flex flex-col text-left">
                <span className="text-xs font-bold text-foreground truncate">Ngọc Tuấn</span>
                <span className="text-[10px] text-muted-foreground truncate">Pro Workspace</span>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground/60 shrink-0" />
            </div>
          </div>
        </div>
      </aside>

      <CommandDialog open={searchOpen} onOpenChange={setSearchOpen}>
        <CommandInput placeholder="Tìm trang hoặc tính năng…" />
        <CommandList>
          <CommandEmpty>Không tìm thấy kết quả.</CommandEmpty>
          <CommandGroup heading="Điều hướng">
            {searchItems.map((item) => {
              const Icon = item.icon;
              return (
                <CommandItem key={item.to} onSelect={() => goTo(item.to)}>
                  <Icon className="mr-2 h-4 w-4" />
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
          "w-full h-[46px] flex items-center rounded-xl transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer group relative",
          isActive
            ? "text-foreground font-semibold"
            : "text-muted-foreground hover:bg-surface-raised hover:text-foreground"
        )
      }
    >
      {({ isActive }) => (
        <>
          {/* Spatial Invariant Icon Slot: 56px inside px-2 -> center at x=36px */}
          <div className="w-[56px] min-w-[56px] h-full flex items-center justify-center shrink-0">
            <div
              className={cn(
                "h-9 w-9 flex items-center justify-center rounded-xl transition-all duration-150 relative",
                isActive
                  ? "bg-primary text-primary-foreground font-bold shadow-xs"
                  : "text-muted-foreground group-hover:bg-surface-raised group-hover:text-foreground"
              )}
            >
              {/* Optional left indicator: 2px #FE2C55 */}
              {isActive && (
                <span className="absolute -left-1.5 top-2 bottom-2 w-[2.5px] rounded-full bg-primary" />
              )}
              <Icon className="h-5 w-5 stroke-[1.8]" />
              {badge && (
                <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-primary ring-2 ring-sidebar" />
              )}
            </div>
          </div>

          {/* Label Container: Revealed strictly on expansion */}
          <div
            className={cn(
              "flex items-center justify-between flex-1 overflow-hidden whitespace-nowrap pr-3 transition-all duration-150",
              isExpanded
                ? "opacity-100 translate-x-0"
                : "opacity-0 -translate-x-2 pointer-events-none"
            )}
          >
            <span
              className={cn(
                "text-[13px] font-medium truncate",
                isActive ? "text-primary font-bold" : "text-muted-foreground group-hover:text-foreground"
              )}
            >
              {label}
            </span>
            {badge && (
              <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                {badge}
              </span>
            )}
          </div>
        </>
      )}
    </NavLink>
  );
}
