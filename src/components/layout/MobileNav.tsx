import { Link, useLocation } from "react-router-dom";
import { Home, User, Wallet, Trophy, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";

type Item = {
  href: string;
  icon: React.ElementType;
  label: string;
  color: string;
  shape: string;
};

const leftItems: Item[] = [
  { href: "/dashboard", icon: Home, label: "Home", color: "--nav-home", shape: "rounded-xl" },
  { href: "/tasks", icon: Trophy, label: "Earn", color: "--nav-earn", shape: "rounded-full" },
];

const rightItems: Item[] = [
  { href: "/machines", icon: TrendingUp, label: "Invest", color: "--nav-invest", shape: "diamond" },
  { href: "/profile", icon: User, label: "Profile", color: "--nav-profile", shape: "nav-hexagon" },
];

export function MobileNav() {
  const location = useLocation();

  const renderItem = (item: Item) => {
    const isActive = location.pathname === item.href;
    return (
      <Link
        key={item.label}
        to={item.href}
        className={cn(
          "group relative flex flex-1 flex-col items-center gap-1 px-1 py-1 text-[10px] font-medium tap-pop",
          isActive ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground"
        )}
      >
        <div
          style={{ "--nav-color": `var(${item.color})` } as React.CSSProperties}
          className={cn(
            "relative flex h-9 w-9 items-center justify-center transition-all duration-300",
            item.shape === "diamond" ? "rotate-45 rounded-lg" : item.shape,
            isActive ? "nav-shape nav-shape-active scale-110" : "nav-shape"
          )}
        >
          <item.icon className={cn("h-[18px] w-[18px]", item.shape === "diamond" && "-rotate-45", isActive && "stroke-[2.5]")} />
        </div>
        <span className={cn("transition-opacity", isActive ? "opacity-100" : "opacity-80")}>{item.label}</span>
      </Link>
    );
  };

  const walletActive = location.pathname === "/wallet";

  return (
    <nav
      className={cn(
        "fixed bottom-0 left-0 right-0 z-50 md:hidden",
        "rounded-t-3xl border-t border-border/40",
        "bg-card shadow-soft"
      )}
    >
      <div className="mx-auto flex max-w-lg items-end justify-around gap-0.5 px-2 py-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
        {renderItem(leftItems[0])}<span aria-hidden className="nav-divider" />{renderItem(leftItems[1])}<span aria-hidden className="nav-divider" />

        {/* Center wallet button */}
        <div className="relative flex flex-1 flex-col items-center">
          <Link
            to="/wallet"
            aria-label="Wallet"
            className={cn(
              "-mt-7 flex h-14 w-14 items-center justify-center rounded-full",
              "bg-primary text-primary-foreground",
              "border-4 border-background shadow-xl transition-transform duration-300 tap-pop",
              walletActive ? "ring-2 ring-primary/30" : ""
            )}
          >
            <Wallet className="h-6 w-6" strokeWidth={2.2} />
          </Link>
          <span
            className={cn(
              "mt-1 text-[10px] font-semibold",
              walletActive ? "text-primary" : "text-muted-foreground"
            )}
          >
            Wallet
          </span>
        </div>

        <span aria-hidden className="nav-divider" />{renderItem(rightItems[0])}<span aria-hidden className="nav-divider" />{renderItem(rightItems[1])}
      </div>
    </nav>
  );
}
