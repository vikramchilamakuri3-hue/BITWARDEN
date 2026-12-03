import type { Metadata } from "next";

import { ItemList } from "@/components/vault/item-list";

export const metadata: Metadata = { title: "Favorites" };

export default function FavoritesPage() {
  return (
    <ItemList
      title="Favorites"
      description="The items you reach for most, across every category."
      favoritesOnly
      emptyTitle="No favorites yet"
      emptyDescription="Star an item anywhere in your vault and it will show up here."
    />
  );
}
