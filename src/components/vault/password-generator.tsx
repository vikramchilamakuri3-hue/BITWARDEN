"use client";

import { useEffect, useState } from "react";
import { Copy, Dices, RefreshCw, ShieldCheck } from "lucide-react";

import { StrengthMeter } from "@/components/auth/strength-meter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { copyToClipboard } from "@/lib/client/clipboard";
import {
  DEFAULT_PASSPHRASE_OPTIONS,
  DEFAULT_PASSWORD_OPTIONS,
  generatePassphrase,
  generatePassword,
  type PassphraseOptions,
  type PasswordOptions,
} from "@/lib/crypto/generator";
import { WORDLIST } from "@/lib/crypto/wordlist";

type Mode = "password" | "passphrase";

export function PasswordGenerator() {
  const [mode, setMode] = useState<Mode>("password");
  const [passwordOptions, setPasswordOptions] = useState<PasswordOptions>(DEFAULT_PASSWORD_OPTIONS);
  const [passphraseOptions, setPassphraseOptions] =
    useState<PassphraseOptions>(DEFAULT_PASSPHRASE_OPTIONS);
  const [value, setValue] = useState("");

  const regenerate = () => {
    setValue(
      mode === "password"
        ? generatePassword(passwordOptions)
        : generatePassphrase(passphraseOptions, WORDLIST),
    );
  };

  useEffect(() => {
    regenerate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, passwordOptions, passphraseOptions]);

  const entropy =
    mode === "passphrase"
      ? Math.round(passphraseOptions.words * Math.log2(WORDLIST.length))
      : Math.round(
          passwordOptions.length *
            Math.log2(
              Math.max(
                (passwordOptions.lowercase ? 26 : 0) +
                  (passwordOptions.uppercase ? 26 : 0) +
                  (passwordOptions.numbers ? 10 : 0) +
                  (passwordOptions.symbols ? 30 : 0),
                2,
              ),
            ),
        );

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Password generator</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Generated locally with <code className="rounded bg-muted px-1">crypto.getRandomValues()</code>{" "}
          and rejection sampling. Nothing is stored unless you save it.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,28rem)_1fr]">
        <Card>
          <CardContent className="space-y-4 p-5">
            <div className="inline-flex rounded-lg border bg-muted p-1">
              {(["password", "passphrase"] as Mode[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setMode(option)}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium capitalize transition-colors ${
                    mode === option ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
                  }`}
                  aria-pressed={mode === option}
                >
                  {option}
                </button>
              ))}
            </div>

            <div className="rounded-xl border bg-muted/40 p-3">
              <output className="block break-all font-mono text-[15px] leading-relaxed" aria-live="polite">
                {value}
              </output>
              <div className="mt-3">
                <StrengthMeter password={value} compact />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button className="flex-1" variant="outline" onClick={regenerate}>
                <RefreshCw /> Regenerate
              </Button>
              <Button variant="outline" onClick={() => void copyToClipboard(value, "Generated password copied")}>
                <Copy /> Copy
              </Button>
            </div>

            <div className="space-y-3 border-t pt-4">
              {mode === "password" ? (
                <>
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <Label htmlFor="length" className="mb-0">
                        Length
                      </Label>
                      <span className="font-mono text-sm tabular">{passwordOptions.length}</span>
                    </div>
                    <input
                      id="length"
                      type="range"
                      min={8}
                      max={64}
                      value={passwordOptions.length}
                      onChange={(event) =>
                        setPasswordOptions({ ...passwordOptions, length: Number(event.target.value) })
                      }
                      className="w-full accent-[hsl(var(--primary))]"
                    />
                    <p className="mt-1 text-xs text-muted-foreground">≈ {entropy} bits of entropy</p>
                  </div>

                  {(
                    [
                      ["uppercase", "Uppercase letters", "A–Z"],
                      ["lowercase", "Lowercase letters", "a–z"],
                      ["numbers", "Numbers", "0–9"],
                      ["symbols", "Symbols", "!@#$%…"],
                      ["avoidAmbiguous", "Avoid ambiguous characters", "No l, I, 1, O, 0"],
                    ] as const
                  ).map(([key, label, hint]) => (
                    <div key={key} className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm">{label}</p>
                        <p className="text-xs text-muted-foreground">{hint}</p>
                      </div>
                      <Switch
                        checked={passwordOptions[key]}
                        onCheckedChange={(checked) =>
                          setPasswordOptions({ ...passwordOptions, [key]: checked })
                        }
                        aria-label={label}
                      />
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <Label htmlFor="words" className="mb-0">
                        Words
                      </Label>
                      <span className="font-mono text-sm tabular">{passphraseOptions.words}</span>
                    </div>
                    <input
                      id="words"
                      type="range"
                      min={3}
                      max={10}
                      value={passphraseOptions.words}
                      onChange={(event) =>
                        setPassphraseOptions({ ...passphraseOptions, words: Number(event.target.value) })
                      }
                      className="w-full accent-[hsl(var(--primary))]"
                    />
                    <p className="mt-1 text-xs text-muted-foreground">
                      ≈ {entropy} bits from a {WORDLIST.length}-word list
                    </p>
                  </div>

                  <div>
                    <Label htmlFor="separator">Separator</Label>
                    <Select
                      value={passphraseOptions.separator}
                      onValueChange={(separator) => setPassphraseOptions({ ...passphraseOptions, separator })}
                    >
                      <SelectTrigger id="separator" className="mt-1.5">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="-">Hyphen ( - )</SelectItem>
                        <SelectItem value=".">Dot ( . )</SelectItem>
                        <SelectItem value="_">Underscore ( _ )</SelectItem>
                        <SelectItem value=" ">Space</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm">Capitalise words</p>
                    <Switch
                      checked={passphraseOptions.capitalize}
                      onCheckedChange={(capitalize) => setPassphraseOptions({ ...passphraseOptions, capitalize })}
                      aria-label="Capitalise words"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm">Add a number</p>
                    <Switch
                      checked={passphraseOptions.includeNumber}
                      onCheckedChange={(includeNumber) =>
                        setPassphraseOptions({ ...passphraseOptions, includeNumber })
                      }
                      aria-label="Add a number"
                    />
                  </div>
                </>
              )}
            </div>

            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <Dices className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Copying a generated password clears the clipboard after 30 seconds.
            </p>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <ShieldCheck className="h-4 w-4 text-success" /> How this stays safe
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm leading-relaxed text-muted-foreground">
              <p>
                <strong className="text-foreground">crypto.getRandomValues()</strong> fills a typed
                array from the operating system CSPRNG. Math.random() is never used.
              </p>
              <p>
                <strong className="text-foreground">Rejection sampling</strong> removes modulo bias,
                so every character is equally likely.
              </p>
              <p>
                <strong className="text-foreground">Nothing is stored</strong> — no history, no
                network request, no telemetry.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Picking a length</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-hidden rounded-lg border">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Length</th>
                      <th className="px-3 py-2 font-medium">Entropy</th>
                      <th className="px-3 py-2 font-medium">Typical use</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y text-muted-foreground">
                    {[
                      ["12", "≈ 71 bits", "Legacy site limits"],
                      ["16", "≈ 95 bits", "Everyday accounts"],
                      ["20", "≈ 119 bits", "Email, banking"],
                      ["32+", "≈ 190 bits", "API keys, recovery"],
                    ].map(([length, entropyLabel, use]) => (
                      <tr key={length}>
                        <td className="px-3 py-2 font-mono text-foreground">{length}</td>
                        <td className="px-3 py-2">{entropyLabel}</td>
                        <td className="px-3 py-2">{use}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                Passphrases trade raw entropy for memorability. Five words from a 256-word list is
                about 40 bits — good for a device PIN, not for your master password.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
