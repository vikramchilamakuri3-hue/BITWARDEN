import type { Metadata, Viewport } from "next";

import { ThemeProvider } from "@/components/providers/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { appBaseUrl } from "@/lib/env";

import "./globals.css";

// Auth pages read search params and the vault must never be cached.
export const dynamic = "force-dynamic";

const base = appBaseUrl();

export const metadata: Metadata = {
  // Only set when an origin is actually known, so an unconfigured deployment
  // still builds instead of throwing during page-data collection.
  ...(base ? { metadataBase: new URL(base) } : {}),
  title: {
    default: "Aegis Vault — zero-knowledge password manager",
    template: "%s · Aegis Vault",
  },
  description:
    "A zero-knowledge password manager. Your master password never leaves your browser, and every vault item is encrypted with AES-256-GCM before it is stored.",
  applicationName: "Aegis Vault",
  robots: { index: true, follow: true },
  icons: {
    icon: [
      {
        url: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%232b4488'/%3E%3Cpath d='M16 7l7 3v6c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9v-6l7-3z' fill='none' stroke='%23cfe0ff' stroke-width='2'/%3E%3Ccircle cx='16' cy='15' r='2' fill='%23cfe0ff'/%3E%3C/svg%3E",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f7fc" },
    { media: "(prefers-color-scheme: dark)", color: "#0a1220" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
