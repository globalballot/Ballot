"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, Mail, AlertCircle, CheckCircle2 } from "lucide-react";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import { tryCreateClient } from "@/lib/supabase/client";
import {
  magicLinkSchema,
  signInPasswordSchema,
} from "@/lib/validators/auth";

type LoginMode = "password" | "magic_link";

type LoginFormProps = {
  safeNext: string;
  isSupabaseConfigured: boolean;
  initialErrorMessage: string | null;
};

type FieldErrors = {
  email?: string;
  password?: string;
};

export function LoginForm({
  safeNext,
  isSupabaseConfigured,
  initialErrorMessage,
}: LoginFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<LoginMode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(initialErrorMessage);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function switchMode(nextMode: LoginMode) {
    setMode(nextMode);
    setFieldErrors({});
    setFormError(null);
    setSuccessMessage(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);
    setSuccessMessage(null);

    if (!isSupabaseConfigured) {
      setFormError(
        "Supabase is not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local to sign in."
      );
      return;
    }

    const clientResult = tryCreateClient();
    if (!clientResult.ok) {
      setFormError(clientResult.error);
      return;
    }

    if (mode === "password") {
      const parsed = signInPasswordSchema.safeParse({ email, password });
      if (!parsed.success) {
        const nextErrors: FieldErrors = {};
        parsed.error.issues.forEach((issue) => {
          const field = issue.path[0];
          if (field === "email" && !nextErrors.email) {
            nextErrors.email = issue.message;
          }
          if (field === "password" && !nextErrors.password) {
            nextErrors.password = issue.message;
          }
        });
        setFieldErrors(nextErrors);
        return;
      }

      setIsSubmitting(true);
      const { error } = await clientResult.client.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      setIsSubmitting(false);

      if (error) {
        setFormError(error.message);
        return;
      }

      router.push(safeNext);
      router.refresh();
      return;
    }

    const parsedMagic = magicLinkSchema.safeParse({ email });
    if (!parsedMagic.success) {
      setFieldErrors({
        email: parsedMagic.error.issues[0]?.message ?? "Enter a valid email.",
      });
      return;
    }

    setIsSubmitting(true);
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
    const { error } = await clientResult.client.auth.signInWithOtp({
      email: parsedMagic.data.email,
      options: {
        emailRedirectTo: redirectTo,
      },
    });
    setIsSubmitting(false);

    if (error) {
      setFormError(error.message);
      return;
    }

    setSuccessMessage(
      `Magic link sent to ${parsedMagic.data.email}. Open the link in your inbox to continue.`
    );
  }

  return (
    <div className="space-y-6">
      {!isSupabaseConfigured && (
        <div
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          role="status"
        >
          <p className="font-medium">Local configuration needed</p>
          <p className="mt-1 text-xs leading-relaxed text-amber-800">
            Copy <code className="font-mono">.env.example</code> to{" "}
            <code className="font-mono">.env.local</code> and add your free
            Supabase project URL and anon key to test live authentication.
          </p>
        </div>
      )}

      <div
        className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1"
        role="tablist"
        aria-label="Sign-in method"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "password"}
          onClick={() => switchMode("password")}
          className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
            mode === "password"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          <span>Password</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "magic_link"}
          onClick={() => switchMode("magic_link")}
          className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
            mode === "magic_link"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Mail className="h-4 w-4" aria-hidden="true" />
          <span>Magic Link</span>
        </button>
      </div>

      {formError && (
        <div
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
          role="alert"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      )}

      {successMessage && (
        <div
          className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900"
          role="status"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <span>{successMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="login-email"
            className="block text-sm font-medium text-slate-800"
          >
            Email address
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={
              fieldErrors.email ? "login-email-error" : undefined
            }
            placeholder="you@example.com"
            className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-2 focus:outline-offset-0 focus:outline-slate-900/20"
          />
          {fieldErrors.email && (
            <p
              id="login-email-error"
              className="mt-1.5 text-xs text-red-700"
              role="alert"
            >
              {fieldErrors.email}
            </p>
          )}
        </div>

        {mode === "password" && (
          <div>
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-slate-800"
            >
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={
                fieldErrors.password ? "login-password-error" : undefined
              }
              placeholder="Enter your password"
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-2 focus:outline-offset-0 focus:outline-slate-900/20"
            />
            {fieldErrors.password && (
              <p
                id="login-password-error"
                className="mt-1.5 text-xs text-red-700"
                role="alert"
              >
                {fieldErrors.password}
              </p>
            )}
          </div>
        )}

        <TurnstileWidget action="login" />

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex w-full items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          {isSubmitting
            ? "Working..."
            : mode === "password"
              ? "Sign In"
              : "Send Magic Link"}
        </button>
      </form>

      <p className="text-center text-sm text-slate-600">
        Need an account to vote or create a poll?{" "}
        <Link
          href={
            safeNext !== "/"
              ? `/signup?next=${encodeURIComponent(safeNext)}`
              : "/signup"
          }
          className="font-medium text-slate-900 underline underline-offset-4 hover:text-slate-700"
        >
          Create one free
        </Link>
      </p>
    </div>
  );
}
