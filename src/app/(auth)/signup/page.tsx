"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Loader2, Mail } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";

import { AuthShell, FormAlert } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiRequestError, postJson, friendlyAuthError } from "@/lib/client/api";
import { writeSignupSession } from "@/lib/client/signup-session";
import { signupSchema } from "@/lib/validation/schemas";

type FormValues = z.infer<typeof signupSchema>;

export default function SignupPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [debug, setDebug] = useState<Record<string, unknown> | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { email: "" },
    mode: "onSubmit",
  });

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    setDebug(null);
    try {
      const result = await postJson<{ message: string; expiresInSeconds: number }>(
        "/api/auth/send-otp",
        values,
      );

      writeSignupSession({ email: values.email, sentAt: Date.now() });

      toast.success("Verification code sent", {
        description: "Check your inbox — the code expires in 5 minutes.",
      });
      router.push(`/verify-email?email=${encodeURIComponent(values.email)}`);
      void result;
    } catch (error) {
      const message =
        error instanceof Error ? friendlyAuthError(error.message) : "Could not send the code";
      setServerError(message);
      if (error instanceof ApiRequestError && error.debug) setDebug(error.debug);
    }
  };

  return (
    <AuthShell
      title="Create your vault"
      subtitle="Start with your email address. We'll send a six-digit code to prove it's yours."
      footer={
        <p>
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div>
          <Label htmlFor="email">Email address</Label>
          <div className="relative mt-1.5">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              autoFocus
              placeholder="you@example.com"
              className="pl-9"
              aria-invalid={form.formState.errors.email ? true : undefined}
              aria-describedby={form.formState.errors.email ? "email-error" : undefined}
              {...form.register("email")}
            />
          </div>
          {form.formState.errors.email ? (
            <p id="email-error" className="mt-1.5 text-xs text-destructive">
              {form.formState.errors.email.message}
            </p>
          ) : null}
        </div>

        {serverError ? <FormAlert>{serverError}</FormAlert> : null}

        {debug ? (
          <div className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2.5 text-xs leading-relaxed text-warning">
            <p className="font-semibold">Email debug (visible because EMAIL_DEBUG=1)</p>
            <pre className="mt-1.5 overflow-x-auto whitespace-pre-wrap break-words font-mono text-[11px]">
{JSON.stringify(debug, null, 2)}
            </pre>
            <p className="mt-1.5">
              Remove EMAIL_DEBUG once email works — it exposes provider details to anyone
              using this form.
            </p>
          </div>
        ) : null}

        <Button type="submit" className="w-full" size="lg" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? (
            <>
              <Loader2 className="animate-spin" /> Sending code…
            </>
          ) : (
            <>
              Send verification code <ArrowRight />
            </>
          )}
        </Button>

        <p className="text-xs leading-relaxed text-muted-foreground">
          By continuing you agree to keep your master password safe. Aegis Vault is zero-knowledge:
          nobody — including us — can recover your vault if you lose it.
        </p>
      </form>
    </AuthShell>
  );
}
