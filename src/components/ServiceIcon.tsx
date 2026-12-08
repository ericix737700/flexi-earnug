import type { ElementType } from "react";
import { cn } from "@/lib/utils";

export type ServiceTone = "green" | "gold" | "teal" | "blue";

const toneClasses: Record<ServiceTone, string> = {
  green: "service-icon-green",
  gold: "service-icon-gold",
  teal: "service-icon-teal",
  blue: "service-icon-blue",
};

export function ServiceIcon({ icon: Icon, tone = "green", muted = false, compact = false }: {
  icon: ElementType;
  tone?: ServiceTone;
  muted?: boolean;
  compact?: boolean;
}) {
  return (
    <span aria-hidden="true" className={cn(
      "service-icon flex shrink-0 items-center justify-center rounded-lg border",
      compact ? "h-8 w-8" : "h-10 w-10",
      muted ? "border-border bg-muted text-muted-foreground" : toneClasses[tone],
    )}>
      <Icon className={compact ? "h-4 w-4" : "h-5 w-5"} strokeWidth={1.8} />
    </span>
  );
}