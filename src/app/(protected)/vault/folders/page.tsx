import type { Metadata } from "next";

import { FolderManager } from "@/components/vault/folder-manager";

export const metadata: Metadata = { title: "Folders" };

export default function FoldersPage() {
  return <FolderManager />;
}
