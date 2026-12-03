"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CreditCard,
  Folder,
  Gauge,
  KeyRound,
  LogOut,
  Lock,
  Menu,
  Moon,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  StickyNote,
  Sun,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useTheme } from "next-themes";

import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useVault } from "@/components/vault/vault-provider";
import { useItemEditor } from "@/components/vault/item-editor-context";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  count?: number;
}

export function VaultShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { items, folders, user, lock } = useVault();
  const { openNew } = useItemEditor();
  const { theme, setTheme, resolvedTheme } = useTheme();

  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");

  const active = items.filter((item) => !item.deleted_at);

  const nav: NavItem[] = [
    { href: "/vault", label: "All items", icon: KeyRound, count: active.length },
    { href: "/vault/favorites", label: "Favorites", icon: Star, count: active.filter((i) => i.is_favorite).length },
    { href: "/vault/login", label: "Logins", icon: KeyRound, count: active.filter((i) => i.item_type === "login").length },
    { href: "/vault/secure-notes", label: "Secure notes", icon: StickyNote, count: active.filter((i) => i.item_type === "note").length },
    { href: "/vault/cards", label: "Cards", icon: CreditCard, count: active.filter((i) => i.item_type === "card").length },
    { href: "/vault/identities", label: "Identities", icon: User, count: active.filter((i) => i.item_type === "identity").length },
    { href: "/vault/folders", label: "Folders", icon: Folder, count: folders.length },
  ];

  const tools: NavItem[] = [
    { href: "/vault/generator", label: "Generator", icon: Sparkles },
    { href: "/vault/security", label: "Security", icon: ShieldCheck },
    { href: "/vault/trash", label: "Trash", icon: Trash2, count: items.filter((i) => i.deleted_at).length },
    { href: "/vault/settings", label: "Settings", icon: Gauge },
  ];

  React.useEffect(() => setMobileOpen(false), [pathname]);

  const isActive = (href: string) =>
    href === "/vault" ? pathname === "/vault" : pathname.startsWith(href);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/vault?q=${encodeURIComponent(trimmed)}` : "/vault");
  };

  const SidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 py-5">
        <Link href="/vault" aria-label="Aegis Vault home">
          <Brand />
        </Link>
        <button
          type="button"
          className="rounded-md p-1.5 text-muted-foreground hover:bg-accent lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4" aria-label="Vault">
        {nav.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              isActive(item.href)
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
            aria-current={isActive(item.href) ? "page" : undefined}
          >
            <item.icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{item.label}</span>
            {typeof item.count === "number" && item.count > 0 ? (
              <span className="ml-auto text-xs tabular text-muted-foreground">{item.count}</span>
            ) : null}
          </Link>
        ))}

        <p className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Tools
        </p>
        {tools.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              isActive(item.href)
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
            aria-current={isActive(item.href) ? "page" : undefined}
          >
            <item.icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{item.label}</span>
            {typeof item.count === "number" && item.count > 0 ? (
              <span className="ml-auto text-xs tabular text-muted-foreground">{item.count}</span>
            ) : null}
          </Link>
        ))}

        {folders.length > 0 ? (
          <>
            <p className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Folders
            </p>
            {folders.slice(0, 6).map((folder) => (
              <Link
                key={folder.id}
                href={`/vault?folder=${folder.id}`}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <Folder className="h-4 w-4 shrink-0" />
                <span className="truncate">{folder.name}</span>
              </Link>
            ))}
          </>
        ) : null}
      </nav>

      <div className="border-t px-3 py-3">
        <div className="flex items-center gap-2 rounded-lg px-2 py-1.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-xs font-semibold uppercase">
            {user?.email?.slice(0, 2) ?? "?"}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-medium">{user?.email}</span>
            <span className="block text-[11px] text-muted-foreground">Vault unlocked</span>
          </span>
        </div>
        <div className="mt-1 flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="flex-1 justify-start px-2 text-xs"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          >
            {resolvedTheme === "dark" ? <Sun /> : <Moon />}
            {resolvedTheme === "dark" ? "Light" : "Dark"}
          </Button>
          <Button variant="ghost" size="sm" className="px-2 text-xs" onClick={lock}>
            <Lock /> Lock
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="px-2 text-xs"
            aria-label="Sign out"
            onClick={async () => {
              await createClient().auth.signOut();
              router.replace("/login");
            }}
          >
            <LogOut />
          </Button>
        </div>
        <p className="mt-2 px-2 text-[10px] text-muted-foreground">v1.0.0 · AES-256-GCM</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r bg-card lg:block">
        {SidebarContent}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <aside className="absolute inset-y-0 left-0 w-72 border-r bg-card shadow-xl animate-in-fast">
            {SidebarContent}
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu />
            </Button>

            <form onSubmit={submitSearch} className="relative flex-1" role="search">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search your vault…"
                aria-label="Search your vault"
                className="pl-9"
              />
            </form>

            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label="Toggle theme"
            >
              {resolvedTheme === "dark" ? <Sun /> : <Moon />}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button className="shrink-0">
                  <Plus />
                  <span className="hidden sm:inline">New item</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuLabel>Create</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => openNew("login")}>
                  <KeyRound /> Login
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => openNew("note")}>
                  <StickyNote /> Secure note
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => openNew("card")}>
                  <CreditCard /> Card
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => openNew("identity")}>
                  <User /> Identity
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={lock}>
                  <Lock /> Lock vault
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>
    </div>
  );
}
