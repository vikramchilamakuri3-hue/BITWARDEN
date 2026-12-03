import type { Metadata } from "next";

import { VaultClient } from "@/components/vault/vault-client";

export const metadata: Metadata = {
  title: "Vault",
  robots: { index: false, follow: false },
};

export default function VaultLayout({ children }: { children: React.ReactNode }) {
  return <VaultClient>{children}</VaultClient>;
}
