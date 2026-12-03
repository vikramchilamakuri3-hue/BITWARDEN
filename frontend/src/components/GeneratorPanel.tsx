import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, Dices, RefreshCw } from "lucide-react";

import {
  DEFAULT_PASSPHRASE_OPTIONS,
  DEFAULT_PASSWORD_OPTIONS,
  generatePassphrase,
  generatePassword,
  type PassphraseOptions,
  type PasswordOptions,
} from "../lib/generator";
import { WORDLIST } from "../lib/wordlist";
import { copyToClipboard } from "../store/ui";
import { StrengthMeter } from "./StrengthMeter";

type Mode = "password" | "passphrase";

interface GeneratorPanelProps {
  onUse?: (value: string) => void;
  useLabel?: string;
}

function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-1 py-1.5">
      <span>
        <span className="block text-sm text-ink">{label}</span>
        {hint ? <span className="block text-xs text-muted">{hint}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
          checked ? "bg-accent" : "bg-line"
        }`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-[18px]" : "translate-x-0.5"
          }`}
        />
      </button>
    </label>
  );
}

export function GeneratorPanel({ onUse, useLabel = "Use this password" }: GeneratorPanelProps) {
  const [mode, setMode] = useState<Mode>("password");
  const [options, setOptions] = useState<PasswordOptions>(DEFAULT_PASSWORD_OPTIONS);
  const [phraseOptions, setPhraseOptions] = useState<PassphraseOptions>(DEFAULT_PASSPHRASE_OPTIONS);
  const [value, setValue] = useState("");
  const [copied, setCopied] = useState(false);

  const regenerate = useCallback(() => {
    setValue(
      mode === "password"
        ? generatePassword(options)
        : generatePassphrase(phraseOptions, WORDLIST),
    );
    setCopied(false);
  }, [mode, options, phraseOptions]);

  useEffect(() => {
    regenerate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, options, phraseOptions]);

  const entropyHint = useMemo(() => {
    if (mode === "passphrase") return `≈ ${phraseOptions.words * 8} bits of entropy`;
    const pools =
      (options.lowercase ? 26 : 0) +
      (options.uppercase ? 26 : 0) +
      (options.numbers ? 10 : 0) +
      (options.symbols ? 30 : 0);
    return `≈ ${Math.round(options.length * Math.log2(Math.max(pools, 2)))} bits of entropy`;
  }, [mode, options, phraseOptions]);

  return (
    <div className="card p-4 sm:p-5">
      <div className="mb-4 inline-flex rounded-lg border border-line bg-raised p-1">
        {(["password", "passphrase"] as Mode[]).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setMode(option)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium capitalize transition-colors ${
              mode === option ? "bg-panel text-ink shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            {option}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-line bg-raised/60 p-3">
        <output
          className="block break-all font-mono text-[15px] leading-relaxed text-ink"
          aria-live="polite"
        >
          {value}
        </output>
        <div className="mt-3">
          <StrengthMeter password={value} compact />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-secondary flex-1" onClick={regenerate}>
          <RefreshCw size={15} /> Regenerate
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={async () => {
            await copyToClipboard(value, "Generated password copied");
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1600);
          }}
        >
          {copied ? <Check size={15} /> : <Copy size={15} />} Copy
        </button>
        {onUse ? (
          <button type="button" className="btn-primary" onClick={() => onUse(value)}>
            {useLabel}
          </button>
        ) : null}
      </div>

      <div className="mt-5 space-y-3 border-t border-line pt-4">
        {mode === "password" ? (
          <>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="length" className="label mb-0">
                  Length
                </label>
                <span className="font-mono text-sm text-ink">{options.length}</span>
              </div>
              <input
                id="length"
                type="range"
                min={5}
                max={64}
                value={options.length}
                onChange={(event) =>
                  setOptions({ ...options, length: Number(event.target.value) })
                }
                className="w-full accent-[rgb(var(--c-accent))]"
              />
              <p className="mt-1 text-xs text-muted">{entropyHint}</p>
            </div>
            <Toggle
              label="Uppercase"
              checked={options.uppercase}
              onChange={(uppercase) => setOptions({ ...options, uppercase })}
              hint="A–Z"
            />
            <Toggle
              label="Lowercase"
              checked={options.lowercase}
              onChange={(lowercase) => setOptions({ ...options, lowercase })}
              hint="a–z"
            />
            <Toggle
              label="Numbers"
              checked={options.numbers}
              onChange={(numbers) => setOptions({ ...options, numbers })}
              hint="0–9"
            />
            <Toggle
              label="Symbols"
              checked={options.symbols}
              onChange={(symbols) => setOptions({ ...options, symbols })}
              hint="!@#$%…"
            />
            <Toggle
              label="Exclude ambiguous"
              checked={options.excludeAmbiguous}
              onChange={(excludeAmbiguous) => setOptions({ ...options, excludeAmbiguous })}
              hint="No l, I, 1, O, 0"
            />
          </>
        ) : (
          <>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="words" className="label mb-0">
                  Words
                </label>
                <span className="font-mono text-sm text-ink">{phraseOptions.words}</span>
              </div>
              <input
                id="words"
                type="range"
                min={3}
                max={10}
                value={phraseOptions.words}
                onChange={(event) =>
                  setPhraseOptions({ ...phraseOptions, words: Number(event.target.value) })
                }
                className="w-full accent-[rgb(var(--c-accent))]"
              />
              <p className="mt-1 text-xs text-muted">{entropyHint} from a 256-word list</p>
            </div>
            <div>
              <label htmlFor="separator" className="label">
                Separator
              </label>
              <select
                id="separator"
                className="input"
                value={phraseOptions.separator}
                onChange={(event) =>
                  setPhraseOptions({ ...phraseOptions, separator: event.target.value })
                }
              >
                <option value="-">Hyphen ( - )</option>
                <option value=".">Dot ( . )</option>
                <option value="_">Underscore ( _ )</option>
                <option value=" ">Space</option>
              </select>
            </div>
            <Toggle
              label="Capitalise words"
              checked={phraseOptions.capitalise}
              onChange={(capitalise) => setPhraseOptions({ ...phraseOptions, capitalise })}
            />
            <Toggle
              label="Add a number"
              checked={phraseOptions.includeNumber}
              onChange={(includeNumber) => setPhraseOptions({ ...phraseOptions, includeNumber })}
            />
          </>
        )}
      </div>

      <p className="mt-4 flex items-start gap-1.5 text-xs text-muted">
        <Dices size={14} className="mt-0.5 shrink-0" />
        Generated with crypto.getRandomValues() and rejection sampling — never Math.random().
      </p>
    </div>
  );
}
