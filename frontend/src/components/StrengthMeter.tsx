import { estimateStrength } from "../lib/generator";

export function StrengthMeter({ password, compact = false }: { password: string; compact?: boolean }) {
  const strength = estimateStrength(password);
  const segments = 5;

  return (
    <div className={compact ? "space-y-1" : "space-y-1.5"}>
      <div className="flex gap-1" role="img" aria-label={`Password strength: ${strength.label}`}>
        {Array.from({ length: segments }).map((_, index) => (
          <span
            key={index}
            className="h-1.5 flex-1 rounded-full transition-colors duration-300"
            style={{
              backgroundColor:
                password && index <= strength.score
                  ? strength.colour
                  : "rgb(var(--c-line))",
            }}
          />
        ))}
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium" style={{ color: password ? strength.colour : undefined }}>
          {password ? strength.label : "No password yet"}
        </span>
        {password ? (
          <span className="text-muted">
            {strength.entropy} bits · {strength.crackTime}
          </span>
        ) : null}
      </div>
      {!compact && password ? (
        <ul className="mt-1 space-y-0.5 text-xs text-muted">
          {strength.suggestions.slice(0, 3).map((suggestion) => (
            <li key={suggestion}>· {suggestion}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
