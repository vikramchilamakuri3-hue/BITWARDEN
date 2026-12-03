import type { Metadata } from "next";

import { TrashView } from "@/components/vault/trash-view";

export const metadata: Metadata = { title: "Trash" };

export default function TrashPage() {
  return <TrashView />;
}
