"use client";

import { toast } from "sonner";

/** Copy to the clipboard and clear it again after 30 seconds. */
export async function copyToClipboard(value: string, label = "Copied"): Promise<void> {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const area = document.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    document.body.removeChild(area);
  }

  toast.success(`${label} — clears in 30s`);

  window.setTimeout(async () => {
    try {
      const current = await navigator.clipboard.readText();
      if (current === value) await navigator.clipboard.writeText("");
    } catch {
      // Clipboard reads can be blocked; nothing to clear in that case.
    }
  }, 30_000);
}
