import type { Metadata } from "next";

import { ItemList } from "@/components/vault/item-list";

export const metadata: Metadata = { title: "Secure notes" };

export default function SecureNotesPage() {
  return (
    <ItemList
      title="Secure notes"
      description="Free-form text that is encrypted exactly like the rest of your vault."
      type="note"
      emptyTitle="No secure notes yet"
      emptyDescription="Store recovery codes, licence keys or anything else that should stay private."
    />
  );
}
