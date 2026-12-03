"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Download,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Palette,
  ShieldCheck,
  Sun,
  UserCog,
} from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";

import { ConfirmDeleteDialog } from "@/components/vault/confirm-delete-dialog";
import { useVault } from "@/components/vault/vault-provider";
import { FormAlert } from "@/components/auth/auth-shell";
import { PasswordInput } from "@/components/auth/password-input";
import { StrengthMeter } from "@/components/auth/strength-meter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createClient } from "@/lib/supabase/client";
import { formatDate } from "@/lib/utils";

interface NotificationPrefs {
  login_alerts: boolean;
  password_change_alerts: boolean;
  security_alerts: boolean;
}

export function SettingsView() {
  const router = useRouter();
  const { user, autoLockMinutes, setAutoLockMinutes, changeMasterPassword, items, folders } = useVault();
  const { theme, setTheme } = useTheme();
  const supabase = createClient();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [masterCurrent, setMasterCurrent] = useState("");
  const [masterNext, setMasterNext] = useState("");
  const [masterConfirm, setMasterConfirm] = useState("");
  const [masterBusy, setMasterBusy] = useState(false);
  const [masterError, setMasterError] = useState<string | null>(null);
  const [masterDone, setMasterDone] = useState(false);

  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!user) return;
    supabase
      .from("email_notification_preferences")
      .select("login_alerts, password_change_alerts, security_alerts")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) setPrefs(data as NotificationPrefs);
        else
          setPrefs({ login_alerts: true, password_change_alerts: true, security_alerts: true });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const updatePref = async (key: keyof NotificationPrefs, value: boolean) => {
    if (!user || !prefs) return;
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    const { error } = await supabase
      .from("email_notification_preferences")
      .update({ [key]: value })
      .eq("user_id", user.id);
    if (error) {
      toast.error("Could not save that preference");
      setPrefs(prefs);
      return;
    }
    toast.success("Preference saved");
  };

  const changeAccountPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords do not match");
      return;
    }
    if (newPassword.length < 12) {
      setPasswordError("Use at least 12 characters");
      return;
    }

    setPasswordBusy(true);
    try {
      if (!user?.email) throw new Error("Not signed in");

      // Re-authenticate before changing credentials.
      const { error: reauthError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      });
      if (reauthError) throw new Error("Current password is incorrect");

      const { data, error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw new Error(error.message);

      const { data: session } = await supabase.auth.getSession();
      void fetch("/api/auth/notify-password-changed", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(session.session ? { authorization: `Bearer ${session.session.access_token}` } : {}),
        },
        body: JSON.stringify({ kind: "changed" }),
      }).catch(() => undefined);

      void data;
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Account password updated");
    } catch (caught) {
      setPasswordError(caught instanceof Error ? caught.message : "Could not change the password");
    } finally {
      setPasswordBusy(false);
    }
  };

  const changeMaster = async (event: React.FormEvent) => {
    event.preventDefault();
    setMasterError(null);
    setMasterDone(false);
    if (masterNext !== masterConfirm) {
      setMasterError("Passwords do not match");
      return;
    }
    if (masterNext.length < 12) {
      setMasterError("Use at least 12 characters");
      return;
    }

    setMasterBusy(true);
    try {
      await changeMasterPassword(masterCurrent, masterNext);
      setMasterCurrent("");
      setMasterNext("");
      setMasterConfirm("");
      setMasterDone(true);
      toast.success("Master password changed", {
        description: "Your vault key was re-wrapped locally — items were not re-encrypted.",
      });
    } catch (caught) {
      setMasterError(caught instanceof Error ? caught.message : "Could not change the master password");
    } finally {
      setMasterBusy(false);
    }
  };

  const exportVault = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      account: user?.email,
      folders: folders.map((folder) => ({ id: folder.id, name: folder.name })),
      items: items
        .filter((item) => !item.deleted_at)
        .map((item) => ({
          type: item.item_type,
          folder: folders.find((folder) => folder.id === item.folder_id)?.name ?? null,
          favorite: item.is_favorite,
          ...item.payload,
        })),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `aegis-vault-export-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    toast.warning("Plaintext export downloaded", {
      description: "Delete it as soon as you have imported it somewhere safe.",
    });
  };

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      const response = await fetch("/api/account/delete", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(session.session ? { authorization: `Bearer ${session.session.access_token}` } : {}),
        },
        body: JSON.stringify({ confirmation: "DELETE MY ACCOUNT" }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "Could not delete the account");
      }

      await supabase.auth.signOut().catch(() => undefined);
      router.replace("/?deleted=1");
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "Could not delete the account");
      setDeleting(false);
      setDeleteOpen(false);
    }
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <UserCog className="h-6 w-6 text-primary" /> Settings
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">Account, vault, security and privacy.</p>
      </header>

      <Tabs defaultValue="account">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="account">Account</TabsTrigger>
          <TabsTrigger value="vault">Vault</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="appearance">Appearance</TabsTrigger>
          <TabsTrigger value="privacy">Privacy</TabsTrigger>
        </TabsList>

        {/* ---------------------------------------------------------------- */}
        <TabsContent value="account" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Account</CardTitle>
              <CardDescription>Your sign-in details.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Email</span>
                <span className="truncate font-medium">{user?.email}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Email verified</span>
                <span className="inline-flex items-center gap-1 text-success">
                  <ShieldCheck className="h-3.5 w-3.5" /> Verified
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Member since</span>
                <span>{formatDate(user?.created_at)}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Change account password</CardTitle>
              <CardDescription>
                This is the password you sign in with. It does not decrypt your vault.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={changeAccountPassword} className="grid gap-4 sm:grid-cols-3">
                <div>
                  <Label htmlFor="current-password">Current password</Label>
                  <div className="mt-1.5">
                    <PasswordInput
                      id="current-password"
                      value={currentPassword}
                      onChange={(event) => setCurrentPassword(event.target.value)}
                      autoComplete="current-password"
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="new-password">New password</Label>
                  <div className="mt-1.5">
                    <PasswordInput
                      id="new-password"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      autoComplete="new-password"
                    />
                  </div>
                  <div className="mt-2">
                    <StrengthMeter password={newPassword} compact />
                  </div>
                </div>
                <div>
                  <Label htmlFor="confirm-password">Confirm new password</Label>
                  <div className="mt-1.5">
                    <PasswordInput
                      id="confirm-password"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      autoComplete="new-password"
                    />
                  </div>
                </div>

                {passwordError ? (
                  <div className="sm:col-span-3">
                    <FormAlert>{passwordError}</FormAlert>
                  </div>
                ) : null}

                <div className="sm:col-span-3">
                  <Button type="submit" disabled={passwordBusy}>
                    {passwordBusy ? <Loader2 className="animate-spin" /> : null}
                    Update password
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------------------------------------------------------- */}
        <TabsContent value="vault" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Change master password</CardTitle>
              <CardDescription>
                Your vault key is re-wrapped locally. Existing items are not re-encrypted and never
                leave the browser.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={changeMaster} className="grid gap-4 sm:grid-cols-3">
                <div>
                  <Label htmlFor="master-current">Current master password</Label>
                  <div className="mt-1.5">
                    <PasswordInput
                      id="master-current"
                      value={masterCurrent}
                      onChange={(event) => setMasterCurrent(event.target.value)}
                      autoComplete="current-password"
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="master-new">New master password</Label>
                  <div className="mt-1.5">
                    <PasswordInput
                      id="master-new"
                      value={masterNext}
                      onChange={(event) => setMasterNext(event.target.value)}
                      autoComplete="new-password"
                    />
                  </div>
                  <div className="mt-2">
                    <StrengthMeter password={masterNext} compact />
                  </div>
                </div>
                <div>
                  <Label htmlFor="master-confirm">Confirm new master password</Label>
                  <div className="mt-1.5">
                    <PasswordInput
                      id="master-confirm"
                      value={masterConfirm}
                      onChange={(event) => setMasterConfirm(event.target.value)}
                      autoComplete="new-password"
                    />
                  </div>
                </div>

                {masterError ? (
                  <div className="sm:col-span-3">
                    <FormAlert>{masterError}</FormAlert>
                  </div>
                ) : null}
                {masterDone ? (
                  <div className="sm:col-span-3">
                    <FormAlert tone="success">Master password updated.</FormAlert>
                  </div>
                ) : null}

                <div className="sm:col-span-3">
                  <Button type="submit" disabled={masterBusy}>
                    {masterBusy ? <Loader2 className="animate-spin" /> : null}
                    Update master password
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Auto-lock</CardTitle>
              <CardDescription>
                The vault locks itself after this much inactivity, clearing the key from memory.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3">
              <Select
                value={String(autoLockMinutes)}
                onValueChange={(value) =>
                  void setAutoLockMinutes(Number(value))
                    .then(() => toast.success("Auto-lock updated"))
                    .catch(() => toast.error("Could not update auto-lock"))
                }
              >
                <SelectTrigger className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 5, 15, 30, 60, 120].map((minutes) => (
                    <SelectItem key={minutes} value={String(minutes)}>
                      {minutes} minute{minutes === 1 ? "" : "s"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-sm text-muted-foreground">
                Currently {autoLockMinutes} minute{autoLockMinutes === 1 ? "" : "s"}.
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------------------------------------------------------- */}
        <TabsContent value="security" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Security notifications</CardTitle>
              <CardDescription>Emails sent to {user?.email}.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {prefs ? (
                <>
                  {(
                    [
                      ["login_alerts", "Sign-in alerts", "Email me whenever my account is signed in to."],
                      [
                        "password_change_alerts",
                        "Password change alerts",
                        "Email me when my account password changes.",
                      ],
                      ["security_alerts", "Security alerts", "Important changes to my account settings."],
                    ] as const
                  ).map(([key, title, description]) => (
                    <div key={key} className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium">{title}</p>
                        <p className="text-xs text-muted-foreground">{description}</p>
                      </div>
                      <Switch
                        checked={prefs[key]}
                        onCheckedChange={(checked) => void updatePref(key, checked)}
                        aria-label={title}
                      />
                    </div>
                  ))}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Loading preferences…</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Active sessions</CardTitle>
              <CardDescription>
                Signing out everywhere revokes every refresh token for this account.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                variant="outline"
                onClick={async () => {
                  await supabase.auth.signOut({ scope: "global" });
                  router.replace("/login");
                }}
              >
                <LogOut /> Sign out everywhere
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------------------------------------------------------- */}
        <TabsContent value="appearance">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Palette className="h-4 w-4" /> Appearance
              </CardTitle>
              <CardDescription>Only this preference is stored in your browser.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 sm:grid-cols-3">
              {(
                [
                  ["light", "Light", Sun],
                  ["dark", "Dark", Moon],
                  ["system", "System", Monitor],
                ] as const
              ).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTheme(value)}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-3 text-sm transition-colors ${
                    theme === value
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-input hover:bg-accent"
                  }`}
                  aria-pressed={theme === value}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------------------------------------------------------- */}
        <TabsContent value="privacy" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Export vault data</CardTitle>
              <CardDescription>
                Downloads a JSON file of your decrypted items. Handle it carefully — it is not
                encrypted.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" onClick={exportVault} disabled={items.length === 0}>
                <Download /> Export as JSON
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Privacy</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm leading-relaxed text-muted-foreground">
              <p>
                Vault contents are encrypted in your browser with AES-256-GCM before they reach
                Supabase. The server stores ciphertext, your email, and metadata such as timestamps.
              </p>
              <p>
                Security analysis runs locally. No analytics or third-party trackers are loaded, and
                decrypted data is never logged.
              </p>
            </CardContent>
          </Card>

          <Card className="border-destructive/40">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-4 w-4" /> Delete account
              </CardTitle>
              <CardDescription>
                Permanently removes your account, vault items, folders and preferences.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
                Delete my account
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <ConfirmDeleteDialog
        open={deleteOpen}
        title="Delete your account permanently?"
        description="Every vault item, folder and preference is erased. Encrypted data cannot be recovered afterwards."
        confirmLabel={deleting ? "Deleting…" : "Delete everything"}
        onConfirm={() => void deleteAccount()}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
