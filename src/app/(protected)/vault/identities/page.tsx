import type { Metadata } from "next";

import { ItemList } from "@/components/vault/item-list";

export const metadata: Metadata = { title: "Identities" };

export default function IdentitiesPage() {
  return (
    <ItemList
      title="Identities"
      description="Names, addresses and contact details, stored as ciphertext."
      type="identity"
      emptyTitle="No identities yet"
      emptyDescription="Keep a reusable identity for forms and checkouts without retyping it."
    />
  );
}
