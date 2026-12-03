"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

const LENGTH = 6;

export interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  ariaLabel?: string;
}

/**
 * Six-digit one-time-code field.
 *
 * - one box per digit, focus advances automatically
 * - Backspace walks backwards, arrows move between boxes
 * - pasting a code fills every box at once
 * - `inputMode="numeric"` gives mobile users the number pad
 */
export function OtpInput({
  value,
  onChange,
  onComplete,
  disabled = false,
  invalid = false,
  autoFocus = true,
  ariaLabel = "Verification code",
}: OtpInputProps) {
  const refs = React.useRef<Array<HTMLInputElement | null>>([]);
  const digits = React.useMemo(() => {
    const padded = value.padEnd(LENGTH, " ").slice(0, LENGTH);
    return padded.split("").map((char) => (char === " " ? "" : char));
  }, [value]);

  const setDigit = (index: number, digit: string) => {
    const next = [...digits];
    next[index] = digit;
    const joined = next.join("").replace(/\s/g, "");
    onChange(joined);
    if (joined.length === LENGTH) onComplete?.(joined);
  };

  const handleChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, "");
    if (!cleaned) {
      setDigit(index, "");
      return;
    }
    // Typing or pasting several characters at once.
    if (cleaned.length > 1) {
      const from = index;
      const chars = cleaned.slice(0, LENGTH - from).split("");
      const next = [...digits];
      chars.forEach((char, offset) => {
        next[from + offset] = char;
      });
      const joined = next.join("").replace(/\s/g, "");
      onChange(joined);
      const lastIndex = Math.min(from + chars.length, LENGTH - 1);
      refs.current[lastIndex]?.focus();
      if (joined.length === LENGTH) onComplete?.(joined);
      return;
    }

    setDigit(index, cleaned);
    if (index < LENGTH - 1) refs.current[index + 1]?.focus();
  };

  const handleKeyDown = (index: number, event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace") {
      event.preventDefault();
      if (digits[index]) {
        setDigit(index, "");
        return;
      }
      if (index > 0) {
        refs.current[index - 1]?.focus();
        setDigit(index - 1, "");
      }
    }
    if (event.key === "ArrowLeft" && index > 0) refs.current[index - 1]?.focus();
    if (event.key === "ArrowRight" && index < LENGTH - 1) refs.current[index + 1]?.focus();
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, LENGTH);
    if (!text) return;
    event.preventDefault();
    onChange(text);
    const focusIndex = Math.min(text.length, LENGTH - 1);
    refs.current[focusIndex]?.focus();
    if (text.length === LENGTH) onComplete?.(text);
  };

  return (
    <div
      className="flex justify-between gap-2 sm:gap-3"
      role="group"
      aria-label={ariaLabel}
    >
      {Array.from({ length: LENGTH }).map((_, index) => (
        <input
          key={index}
          ref={(element) => {
            refs.current[index] = element;
          }}
          value={digits[index] ?? ""}
          onChange={(event) => handleChange(index, event.target.value)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={handlePaste}
          onFocus={(event) => event.currentTarget.select()}
          autoFocus={autoFocus && index === 0}
          disabled={disabled}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={LENGTH}
          aria-label={`Digit ${index + 1} of ${LENGTH}`}
          aria-invalid={invalid || undefined}
          className={cn(
            "h-14 w-full max-w-[3.5rem] rounded-lg border bg-card text-center text-2xl font-semibold tabular text-foreground shadow-sm transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            "disabled:opacity-60",
            invalid ? "border-destructive" : "border-input",
          )}
        />
      ))}
    </div>
  );
}
