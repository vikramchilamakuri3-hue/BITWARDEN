import { create } from "zustand";

import type { DecryptedItem } from "../types";

export type Theme = "light" | "dark";

export interface Toast {
  id: string;
  message: string;
  tone: "success" | "error" | "info";
}

interface UiState {
  theme: Theme;
  toasts: Toast[];
  editorOpen: boolean;
  editingItem: DecryptedItem | null;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  pushToast: (message: string, tone?: Toast["tone"]) => void;
  dismissToast: (id: string) => void;
  openEditor: (item?: DecryptedItem | null) => void;
  closeEditor: () => void;
}

const STORAGE_KEY = "aegis.theme";

function initialTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
  window.localStorage.setItem(STORAGE_KEY, theme);
}

export const useUi = create<UiState>()((set, get) => ({
  theme: initialTheme(),
  toasts: [],
  editorOpen: false,
  editingItem: null,

  openEditor(item = null) {
    set({ editorOpen: true, editingItem: item });
  },

  closeEditor() {
    set({ editorOpen: false, editingItem: null });
  },

  setTheme(theme) {
    applyTheme(theme);
    set({ theme });
  },

  toggleTheme() {
    const next: Theme = get().theme === "dark" ? "light" : "dark";
    applyTheme(next);
    set({ theme: next });
  },

  pushToast(message, tone = "info") {
    const id = Math.random().toString(36).slice(2);
    set({ toasts: [...get().toasts, { id, message, tone }] });
    window.setTimeout(() => {
      set({ toasts: get().toasts.filter((toast) => toast.id !== id) });
    }, 4000);
  },

  dismissToast(id) {
    set({ toasts: get().toasts.filter((toast) => toast.id !== id) });
  },
}));

/** Copy text and clear it from the clipboard after 30 seconds. */
export async function copyToClipboard(value: string, label = "Copied"): Promise<void> {
  const { pushToast } = useUi.getState();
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
  pushToast(`${label} — clears in 30s`, "success");

  window.setTimeout(async () => {
    try {
      const current = await navigator.clipboard.readText();
      if (current === value) await navigator.clipboard.writeText("");
    } catch {
      /* clipboard read may be blocked; nothing to clean up then */
    }
  }, 30_000);
}
