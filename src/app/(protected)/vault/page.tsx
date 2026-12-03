import type { Metadata } from "next";

import { VaultDashboard } from "@/components/vault/vault-dashboard";

export const metadata: Metadata = { title: "Dashboard" };

export default function VaultHomePage() {
  return <VaultDashboard />;
}
