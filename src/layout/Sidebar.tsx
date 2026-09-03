import { useEffect, useState, type ComponentType } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  BarChart2,
  Brain,
  Dna,
  FolderKanban,
  Grid2X2,
  Home,
  Search,
  Sparkles,
  TestTube2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useReCutStore } from "@/store/useReCutStore";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { ThemeSelector } from "@/components/theme/ThemeSelector";

const topNav = [
  { to: "/app", label: "Trang chủ", icon: Home },
  { to: "/app/projects", label: "Dự án", icon: FolderKanban },
  { to: "/app/creative-library", label: "Creative Library", icon: Grid2X2 },
];

const intelligenceNav = [
  { to: "/app/product-dna", label: "Product DNA", icon: Dna },
  { to: "/app/confidence-memory", label: "Pattern Memory", icon: Brain },
];

const testLearnNav = [
  { to: "/app/experiments", label: "Thử nghiệm", icon: TestTube2 },
  { to: "/app/reports", label: "Báo cáo", icon: BarChart2 },
];

const searchItems = [...topNav, ...intelligenceNav, ...testLearnNav];

interface SidebarProps {
  onNavigate?: () => void;
}

export function Sidebar({ onNavigate }: SidebarProps) {
  const navigate = useNavigate();
  const demoMode = useReCutStore((state) => state.demoMode);
  const [searchOpen, setSearchOpen] = useState(false);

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
    setSearchOpen(false);
    navigate(to);
    onNavigate?.();
  };

  return (
    <>
      <aside className="flex h-full w-[248px] flex-col overflow-hidden rounded-[24px] border border-sidebar-border bg-sidebar text-sidebar-foreground shadow-[0_8px_40px_rgba(0,0,0,0.035)] lg:rounded-[28px]">
        <div className="flex h-16 shrink-0 items-center gap-2.5 px-6">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-primary text-primary-foreground shadow-sm">
            <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current">
              <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
            </svg>
          </div>
          <span className="flex-1 text-[22px] font-extrabold tracking-tight text-sidebar-foreground">
            ReCut
          </span>
        </div>

        <div className="px-4 py-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-9 w-full items-center gap-2 rounded-lg border border-sidebar-border bg-sidebar-accent px-3 text-sm text-muted-foreground transition-colors hover:text-sidebar-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Search className="h-4 w-4" />
            <span className="flex-1 text-left text-xs">Tìm kiếm...</span>
            <kbd className="rounded border border-sidebar-border bg-sidebar px-1.5 py-0.5 font-sans text-[9px] font-bold text-muted-foreground shadow-sm">
              ⌘K
            </kbd>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-4 pb-4 pt-2 scrollbar-thin">
          <div className="space-y-0.5">
            {topNav.map((item) => (
              <NavItem key={item.to} {...item} onClick={onNavigate} />
            ))}
          </div>

          <NavSectionLabel className="mt-6">INTELLIGENCE</NavSectionLabel>
          <div className="space-y-0.5">
            {intelligenceNav.map((item) => (
              <NavItem key={item.to} {...item} onClick={onNavigate} />
            ))}
          </div>

          <NavSectionLabel className="mt-6">TEST & LEARN</NavSectionLabel>
          <div className="space-y-0.5">
            {testLearnNav.map((item) => (
              <NavItem key={item.to} {...item} onClick={onNavigate} />
            ))}
          </div>
        </nav>

        {demoMode && (
          <div className="mx-4 mb-3 flex items-center justify-center gap-2 rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            Dữ liệu demo
          </div>
        )}

        <div className="px-4 pb-1">
          <ThemeSelector />
        </div>

        {/* Upgrade Card */}
        <div className="p-4 pt-2">
          <div className="group relative overflow-hidden rounded-xl border border-primary/15 bg-primary/5 p-3 shadow-sm transition-shadow hover:shadow-md">
            <div className="flex items-start gap-2">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-primary">
                  Nâng cấp ReCut Pro
                </h4>
                <p className="mt-0.5 text-[10px] text-muted-foreground line-clamp-2">
                  Mở khóa AI sâu hơn, báo cáo chi tiết và insight độc quyền.
                </p>
              </div>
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

interface NavSectionLabelProps {
  children: string;
  className?: string;
}

function NavSectionLabel({ children, className }: NavSectionLabelProps) {
  return (
    <div className={cn("mb-1.5 px-3", className)}>
      <span className="text-[9px] font-bold uppercase tracking-[0.15em] text-muted-foreground/70">
        {children}
      </span>
    </div>
  );
}

interface NavItemProps {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  onClick?: () => void;
}

function NavItem({ to, label, icon: Icon, onClick }: NavItemProps) {
  return (
    <NavLink
      to={to}
      end={to === "/app"}
      onClick={onClick}
      className={({ isActive }) =>
        cn(
          "relative flex h-9 items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors",
          isActive
            ? "bg-primary/10 text-primary font-semibold"
            : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        )
      }
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{label}</span>
    </NavLink>
  );
}
