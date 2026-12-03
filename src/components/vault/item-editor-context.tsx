"use client";

import * as React from "react";

import { ItemDialog } from "@/components/vault/item-dialog";
import type { ItemType, VaultItem } from "@/types";

interface EditorState {
  open: boolean;
  item: VaultItem | null;
  initialType: ItemType;
}

interface ItemEditorContextValue {
  openNew: (type?: ItemType) => void;
  openEdit: (item: VaultItem) => void;
  close: () => void;
}

const ItemEditorContext = React.createContext<ItemEditorContextValue | null>(null);

export function useItemEditor(): ItemEditorContextValue {
  const context = React.useContext(ItemEditorContext);
  if (!context) throw new Error("useItemEditor must be used inside <ItemEditorProvider>");
  return context;
}

export function ItemEditorProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<EditorState>({
    open: false,
    item: null,
    initialType: "login",
  });

  const value = React.useMemo<ItemEditorContextValue>(
    () => ({
      openNew: (type = "login") => setState({ open: true, item: null, initialType: type }),
      openEdit: (item) => setState({ open: true, item, initialType: item.item_type }),
      close: () => setState((current) => ({ ...current, open: false })),
    }),
    [],
  );

  return (
    <ItemEditorContext.Provider value={value}>
      {children}
      <ItemDialog
        open={state.open}
        item={state.item}
        initialType={state.initialType}
        onClose={value.close}
      />
    </ItemEditorContext.Provider>
  );
}
