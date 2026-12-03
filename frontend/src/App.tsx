import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Loader2, ShieldCheck } from "lucide-react";

import { AppShell } from "./components/AppShell";
import { Toaster } from "./components/Toaster";
import DashboardPage from "./pages/DashboardPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import GeneratorPage from "./pages/GeneratorPage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import SecurityCenterPage from "./pages/SecurityCenterPage";
import SettingsPage from "./pages/SettingsPage";
import TrashPage from "./pages/TrashPage";
import UnlockPage from "./pages/UnlockPage";
import VaultPage from "./pages/VaultPage";
import VerifyEmailPage from "./pages/VerifyEmailPage";
import { useAuth } from "./store/auth";
import { useUi } from "./store/ui";
import { useVault } from "./store/vault";

function BootSplash() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-bg">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-ink">
        <ShieldCheck size={24} />
      </span>
      <p className="flex items-center gap-2 text-sm text-muted">
        <Loader2 size={15} className="animate-spin" /> Preparing your vault…
      </p>
    </div>
  );
}

function RequireVault({ children }: { children: React.ReactNode }) {
  const status = useAuth((state) => state.status);
  if (status === "initialising") return <BootSplash />;
  if (status === "anonymous") return <Navigate to="/login" replace />;
  if (status === "locked") return <Navigate to="/unlock" replace />;
  return <>{children}</>;
}

export default function App() {
  const status = useAuth((state) => state.status);
  const bootstrap = useAuth((state) => state.bootstrap);
  const theme = useUi((state) => state.theme);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  // The vault key lives in the auth store: drop decrypted data whenever it is gone.
  useEffect(() => {
    if (status !== "unlocked") {
      useVault.getState().reset();
      return;
    }
    void useVault.getState().load();
  }, [status]);

  if (status === "initialising") return <BootSplash />;

  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/unlock" element={<UnlockPage />} />

        <Route
          path="/app"
          element={
            <RequireVault>
              <AppShell />
            </RequireVault>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="vault" element={<VaultPage mode="all" />} />
          <Route path="vault/favorites" element={<VaultPage mode="favorites" />} />
          <Route path="vault/logins" element={<VaultPage mode="login" />} />
          <Route path="vault/notes" element={<VaultPage mode="note" />} />
          <Route path="vault/cards" element={<VaultPage mode="card" />} />
          <Route path="vault/identities" element={<VaultPage mode="identity" />} />
          <Route path="vault/folder/:folderId" element={<VaultPage mode="folder" />} />
          <Route path="generator" element={<GeneratorPage />} />
          <Route path="security" element={<SecurityCenterPage />} />
          <Route path="trash" element={<TrashPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/app" replace />} />
      </Routes>
      <Toaster />
    </>
  );
}
