import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  CreditCard,
  FileText,
  Folder,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Star,
  Sun,
  Trash2,
  User,
  Wand2,
  X,
} from "lucide-react";

import { useAuth } from "../store/auth";
import { useUi } from "../store/ui";
import { useVault } from "../store/vault";
import { ItemEditor } from "./ItemEditor";

const APP_VERSION = "1.0.0";

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const items = useVault((state) => state.items);
  const folders = useVault((state) => state.folders);
  const user = useAuth((state) => state.user);
  const lock = useAuth((state) => state.lock);
  const logout = useAuth((state) => state.logout);
  const theme = useUi((state) => state.theme);
  const toggleTheme = useUi((state) => state.toggleTheme);
  const navigate = useNavigate();

  const counts = {
    all: items.length,
    favorites: items.filter((item) => item.favorite).length,
    login: items.filter((item) => item.itemType === "login").length,
    note: items.filter((item) => item.itemType === "note").length,
    card: items.filter((item) => item.itemType === "card").length,
    identity: items.filter((item) => item.itemType === "identity").length,
  };

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `nav-item ${isActive ? "nav-item-active" : ""}`;

  const close = () => onNavigate?.();

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-accent-ink">
          <ShieldCheck size={19} />
        </span>
        <div>
          <p className="text-sm font-semibold leading-tight text-ink">Aegis Vault</p>
          <p className="text-[11px] text-muted">Zero-knowledge</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4" aria-label="Vault navigation">
        <NavLink to="/app" end className={linkClass} onClick={close}>
          <LayoutDashboard size={17} /> Dashboard
        </NavLink>
        <NavLink to="/app/vault" end className={linkClass} onClick={close}>
          <KeyRound size={17} /> All items
          <span className="ml-auto text-xs text-muted">{counts.all}</span>
        </NavLink>
        <NavLink to="/app/vault/favorites" className={linkClass} onClick={close}>
          <Star size={17} /> Favorites
          <span className="ml-auto text-xs text-muted">{counts.favorites}</span>
        </NavLink>

        <p className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted">
          Categories
        </p>
        <NavLink to="/app/vault/logins" className={linkClass} onClick={close}>
          <KeyRound size={17} /> Logins
          <span className="ml-auto text-xs text-muted">{counts.login}</span>
        </NavLink>
        <NavLink to="/app/vault/notes" className={linkClass} onClick={close}>
          <FileText size={17} /> Secure notes
          <span className="ml-auto text-xs text-muted">{counts.note}</span>
        </NavLink>
        <NavLink to="/app/vault/cards" className={linkClass} onClick={close}>
          <CreditCard size={17} /> Cards
          <span className="ml-auto text-xs text-muted">{counts.card}</span>
        </NavLink>
        <NavLink to="/app/vault/identities" className={linkClass} onClick={close}>
          <User size={17} /> Identities
          <span className="ml-auto text-xs text-muted">{counts.identity}</span>
        </NavLink>

        {folders.length > 0 ? (
          <>
            <p className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted">
              Folders
            </p>
            {folders.map((folder) => (
              <NavLink
                key={folder.id}
                to={`/app/vault/folder/${folder.id}`}
                className={linkClass}
                onClick={close}
              >
                <Folder size={17} /> <span className="truncate">{folder.name}</span>
                <span className="ml-auto text-xs text-muted">
                  {items.filter((item) => item.folderId === folder.id).length}
                </span>
              </NavLink>
            ))}
          </>
        ) : null}

        <p className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted">
          Tools
        </p>
        <NavLink to="/app/generator" className={linkClass} onClick={close}>
          <Wand2 size={17} /> Generator
        </NavLink>
        <NavLink to="/app/security" className={linkClass} onClick={close}>
          <ShieldCheck size={17} /> Security centre
        </NavLink>
        <NavLink to="/app/trash" className={linkClass} onClick={close}>
          <Trash2 size={17} /> Recently deleted
        </NavLink>
        <NavLink to="/app/settings" className={linkClass} onClick={close}>
          <Settings size={17} /> Settings
        </NavLink>
      </nav>

      <div className="border-t border-line px-3 py-3">
        <div className="mb-2 flex items-center gap-2 rounded-lg px-2 py-1.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-raised text-xs font-semibold uppercase text-ink">
            {user?.email.slice(0, 2) ?? "?"}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-medium text-ink">{user?.email}</span>
            <span className="block text-[11px] text-muted">Vault unlocked</span>
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className="btn-ghost flex-1 justify-start px-2 text-xs" onClick={toggleTheme}>
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            {theme === "dark" ? "Light" : "Dark"}
          </button>
          <button
            type="button"
            className="btn-ghost px-2 text-xs"
            onClick={() => {
              lock();
              navigate("/unlock");
            }}
            title="Lock the vault"
          >
            <Lock size={15} /> Lock
          </button>
          <button
            type="button"
            className="btn-ghost px-2 text-xs"
            onClick={async () => {
              await logout();
              navigate("/login");
            }}
            title="Sign out"
          >
            <LogOut size={15} />
          </button>
        </div>
        <p className="mt-2 px-2 text-[10px] text-muted">v{APP_VERSION} · AES-256-GCM</p>
      </div>
    </div>
  );
}

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchParams] = useSearchParams();
  const [term, setTerm] = useState(searchParams.get("q") ?? "");
  const navigate = useNavigate();
  const location = useLocation();
  const openEditor = useUi((state) => state.openEditor);
  const theme = useUi((state) => state.theme);
  const toggleTheme = useUi((state) => state.toggleTheme);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-bg">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-line bg-panel lg:block">
        <SidebarContent />
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-navy-950/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-72 border-r border-line bg-panel shadow-pop animate-slide-in">
            <button
              type="button"
              className="btn-ghost absolute right-3 top-4 p-1.5"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
            >
              <X size={18} />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
            <button
              type="button"
              className="btn-ghost p-2 lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={19} />
            </button>

            <form
              className="relative flex-1"
              onSubmit={(event) => {
                event.preventDefault();
                navigate(term.trim() ? `/app/vault?q=${encodeURIComponent(term.trim())}` : "/app/vault");
              }}
              role="search"
            >
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={term}
                onChange={(event) => setTerm(event.target.value)}
                placeholder="Search your vault…"
                aria-label="Search your vault"
                className="input pl-9"
              />
            </form>

            <button
              type="button"
              className="btn-ghost p-2 lg:hidden"
              onClick={toggleTheme}
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            <button type="button" className="btn-primary shrink-0" onClick={() => openEditor(null)}>
              <Plus size={16} />
              <span className="hidden sm:inline">New item</span>
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          <Outlet />
        </main>
      </div>

      <ItemEditor />
    </div>
  );
}
