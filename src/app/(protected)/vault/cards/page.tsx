import type { Metadata } from "next";

import { ItemList } from "@/components/vault/item-list";

export const metadata: Metadata = { title: "Cards" };

export default function CardsPage() {
  return (
    <ItemList
      title="Cards"
      description="Card numbers, expiry dates and security codes are encrypted client-side. Nothing is ever sent in plaintext."
      type="card"
      emptyTitle="No cards saved"
      emptyDescription="Add a card to keep its number and security code encrypted at rest."
    />
  );
}
