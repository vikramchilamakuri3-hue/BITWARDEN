"use client";

import { estimateStrength } from "@/lib/crypto/generator";
import { cn } from "@/lib/utils";

const COLOURS = [
  "bg-destructive",
  "bg-destructive",
  "bg-warning",
  "bg-success",
  "bg-success",
] as const;

export function StrengthMeter({ password, compact = false }: { password: string; compact?: boolean }) {
  const strength = estimateStrength(password);

  return (
    <div className={cn("space-y-1.5", compact && "space-y-1")}>
      <div className="flex gap-1" role="img" aria-label={`Password strength: ${strength.label}`}>
        {Array.from({ length: 5 }).map((_, index) => (
          <span
            key={index}
            className={cn(
              "h-1.5 flex-1 rounded-full transition-colors duration-300",
              password && index <= strength.score ? COLOURS[strength.score] : "bg-border",
            )}
          />
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 text-xs">
        <span
          className={cn(
            "font-medium",
            password ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {password ? strength.label : "No password yet"}
        </span>
        {password ? (
          <span className="text-muted-foreground tabular">
            {strength.entropy} bits · {strength.crackTime}
          </span>
        ) : null}
      </div>

      {!compact && password ? (
        <ul className="space-y-0.5 text-xs text-muted-foreground">
          {strength.suggestions.slice(0, 3).map((suggestion) => (
            <li key={suggestion}>· {suggestion}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
