import { Info, ShieldCheck, Wand2 } from "lucide-react";

import { GeneratorPanel } from "../components/GeneratorPanel";
import { copyToClipboard, useUi } from "../store/ui";

export default function GeneratorPage() {
  const pushToast = useUi((state) => state.pushToast);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-ink">
          <Wand2 size={22} className="text-accent" /> Password generator
        </h1>
        <p className="mt-1 text-sm text-muted">
          Cryptographically secure randomness, generated locally in your browser.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,28rem)_1fr]">
        <GeneratorPanel
          onUse={async (value) => {
            await copyToClipboard(value, "Password copied");
            pushToast("Paste it into the site, then save it in your vault", "info");
          }}
          useLabel="Copy"
        />

        <div className="space-y-4">
          <section className="card p-5">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldCheck size={15} className="text-ok" /> How this stays safe
            </h2>
            <ul className="space-y-2 text-sm leading-relaxed text-muted">
              <li>
                <strong className="text-ink">crypto.getRandomValues()</strong> fills a typed array
                from the OS CSPRNG. Math.random() is never used.
              </li>
              <li>
                <strong className="text-ink">Rejection sampling</strong> removes modulo bias, so
                every character in the pool is equally likely.
              </li>
              <li>
                <strong className="text-ink">Fisher–Yates shuffle</strong> with the same CSPRNG
                reorders guaranteed character classes.
              </li>
              <li>
                <strong className="text-ink">Nothing is stored</strong> — no network calls, no
                telemetry, no history.
              </li>
            </ul>
          </section>

          <section className="card p-5">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
              <Info size={15} className="text-accent" /> Picking a length
            </h2>
            <div className="overflow-hidden rounded-lg border border-line">
              <table className="w-full text-left text-xs">
                <thead className="bg-raised text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Length</th>
                    <th className="px-3 py-2 font-medium">Entropy</th>
                    <th className="px-3 py-2 font-medium">Typical use</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-muted">
                  {[
                    ["12", "≈ 71 bits", "Legacy site limits"],
                    ["16", "≈ 95 bits", "Everyday accounts"],
                    ["20", "≈ 119 bits", "Email, banking"],
                    ["32+", "≈ 190 bits", "API keys, recovery"],
                  ].map(([length, entropy, use]) => (
                    <tr key={length}>
                      <td className="px-3 py-2 font-mono text-ink">{length}</td>
                      <td className="px-3 py-2">{entropy}</td>
                      <td className="px-3 py-2">{use}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-muted">
              Passphrases trade raw entropy for memorability: 4 words from a 256-word list is about
              32 bits — fine for a device PIN, not for your master password. Use 6+ words, or a
              long random password.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
