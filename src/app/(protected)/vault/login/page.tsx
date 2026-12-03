import type { Metadata } from "next";

import { ItemList } from "@/components/vault/item-list";

export const metadata: Metadata = { title: "Logins" };

export default function LoginsPage() {
  return (
    <ItemList
      title="Logins"
      description="Usernames, passwords and website addresses, encrypted in your browser."
      type="login"
      emptyTitle="No logins yet"
      emptyDescription="Add your first login and it will be sealed with AES-256-GCM before it leaves this tab."
    />
  );
}
