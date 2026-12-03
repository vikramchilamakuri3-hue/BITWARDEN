import { ShieldCheck } from "lucide-react";

import { cn } from "@/lib/utils";

export function Brand({
  className,
  size = "md",
  tone = "default",
}: {
  className?: string;
  size?: "sm" | "md" | "lg";
  tone?: "default" | "inverse";
}) {
  const box = size === "sm" ? "h-8 w-8 rounded-lg" : size === "lg" ? "h-11 w-11 rounded-xl" : "h-9 w-9 rounded-lg";
  const icon = size === "sm" ? 16 : size === "lg" ? 22 : 18;
  const text = size === "sm" ? "text-sm" : size === "lg" ? "text-xl" : "text-base";

  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "flex shrink-0 items-center justify-center",
          box,
          tone === "inverse" ? "bg-white/10 text-white backdrop-blur" : "bg-primary text-primary-foreground",
        )}
      >
        <ShieldCheck size={icon} aria-hidden />
      </span>
      <span
        className={cn(
          "font-semibold tracking-tight",
          text,
          tone === "inverse" ? "text-white" : "text-foreground",
        )}
      >
        Aegis Vault
      </span>
    </span>
  );
}
