import { CreditCard, FileText, KeyRound, User } from "lucide-react";

import type { ItemType } from "../lib/api";

const META = {
  login: { icon: KeyRound, className: "bg-accent-soft text-accent" },
  note: { icon: FileText, className: "bg-raised text-muted" },
  card: { icon: CreditCard, className: "bg-warn/15 text-warn" },
  identity: { icon: User, className: "bg-ok/15 text-ok" },
} as const;

export function ItemIcon({ type, size = "md" }: { type: ItemType; size?: "sm" | "md" | "lg" }) {
  const { icon: Icon, className } = META[type] ?? META.login;
  const dimensions =
    size === "sm" ? "h-8 w-8 rounded-lg" : size === "lg" ? "h-12 w-12 rounded-xl" : "h-10 w-10 rounded-lg";
  const iconSize = size === "sm" ? 15 : size === "lg" ? 22 : 18;

  return (
    <span className={`flex shrink-0 items-center justify-center ${dimensions} ${className}`}>
      <Icon size={iconSize} aria-hidden />
    </span>
  );
}
