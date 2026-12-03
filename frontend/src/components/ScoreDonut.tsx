interface ScoreDonutProps {
  score: number;
  grade: string;
  size?: number;
}

export function ScoreDonut({ score, grade, size = 132 }: ScoreDonutProps) {
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const offset = circumference - (clamped / 100) * circumference;

  const colour =
    clamped >= 75
      ? "rgb(var(--c-ok))"
      : clamped >= 50
        ? "rgb(var(--c-warn))"
        : "rgb(var(--c-danger))";

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" role="img" aria-label={`Security score ${clamped} out of 100`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgb(var(--c-line))"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={colour}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-semibold tabular-nums text-ink">{clamped}</span>
        <span className="text-[11px] font-medium uppercase tracking-wide" style={{ color: colour }}>
          {grade}
        </span>
      </div>
    </div>
  );
}
