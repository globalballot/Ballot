"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Lock } from "lucide-react";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import { tryCreateClient } from "@/lib/supabase/client";
import { signUpSchema } from "@/lib/validators/auth";

type SignupFormProps = {
  safeNext: string;
  isSupabaseConfigured: boolean;
};

type FieldErrors = {
  email?: string;
  password?: string;
  confirmPassword?: string;
};

export function SignupForm({
  safeNext,
  isSupabaseConfigured,
}: SignupFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successEmail, setSuccessEmail] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);
    setSuccessEmail(null);

    const parsed = signUpSchema.safeParse({
      email,
      password,
      confirmPassword,
    });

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
        if (field === "confirmPassword" && !nextErrors.confirmPassword) {
          nextErrors.confirmPassword = issue.message;
        }
      });
      setFieldErrors(nextErrors);
      return;
    }

    if (!isSupabaseConfigured) {
      setFormError(
        "Supabase is not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local to register."
      );
      return;
    }

    const clientResult = tryCreateClient();
    if (!clientResult.ok) {
      setFormError(clientResult.error);
      return;
    }

    setIsSubmitting(true);
    const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
    const { error } = await clientResult.client.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        emailRedirectTo,
      },
    });
    setIsSubmitting(false);

    if (error) {
      setFormError(error.message);
      return;
    }

    setSuccessEmail(parsed.data.email);
  }

  return (
    <div className="space-y-6">
      <div
        className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs leading-relaxed text-slate-700"
        role="note"
      >
        <Lock
          className="mt-0.5 h-4 w-4 shrink-0 text-slate-600"
          aria-hidden="true"
        />
        <div>
          <p className="font-medium text-slate-900">
            Email verification &amp; ballot privacy
          </p>
          <p className="mt-0.5">
            Verified accounts enforce one vote per eligible account per poll to
            stop duplicate ballots, while your cast choices remain stored
            separately and publicly anonymous.
          </p>
        </div>
      </div>

      {!isSupabaseConfigured && (
        <div
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          role="status"
        >
          <p className="font-medium">Local configuration needed</p>
          <p className="mt-1 text-xs leading-relaxed text-amber-800">
            Copy <code className="font-mono">.env.example</code> to{" "}
            <code className="font-mono">.env.local</code> and configure your
            free Supabase project keys to test account registration.
          </p>
        </div>
      )}

      {formError && (
        <div
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
          role="alert"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      )}

      {successEmail ? (
        <div
          className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
          role="status"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <div>
              <p className="font-medium">Verify your email address</p>
              <p className="mt-1 text-xs leading-relaxed text-emerald-800">
                We sent a verification link to{" "}
                <span className="font-medium">{successEmail}</span>. Confirm your
                email before creating polls or casting votes.
              </p>
            </div>
          </div>
          <Link
            href={
              safeNext !== "/"
                ? `/login?next=${encodeURIComponent(safeNext)}`
                : "/login"
            }
            className="inline-block text-xs font-medium text-emerald-900 underline underline-offset-4"
          >
            Return to Sign In
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="signup-email"
              className="block text-sm font-medium text-slate-800"
            >
              Email address
            </label>
            <input
              id="signup-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={
                fieldErrors.email ? "signup-email-error" : undefined
              }
              placeholder="you@example.com"
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-2 focus:outline-offset-0 focus:outline-slate-900/20"
            />
            {fieldErrors.email && (
              <p
                id="signup-email-error"
                className="mt-1.5 text-xs text-red-700"
                role="alert"
              >
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="signup-password"
              className="block text-sm font-medium text-slate-800"
            >
              Password
            </label>
            <input
              id="signup-password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={
                fieldErrors.password
                  ? "signup-password-error"
                  : "signup-password-hint"
              }
              placeholder="At least 8 characters"
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-2 focus:outline-offset-0 focus:outline-slate-900/20"
            />
            <p id="signup-password-hint" className="mt-1 text-xs text-slate-500">
              Minimum 8 characters.
            </p>
            {fieldErrors.password && (
              <p
                id="signup-password-error"
                className="mt-1 text-xs text-red-700"
                role="alert"
              >
                {fieldErrors.password}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="signup-confirm-password"
              className="block text-sm font-medium text-slate-800"
            >
              Confirm password
            </label>
            <input
              id="signup-confirm-password"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              aria-describedby={
                fieldErrors.confirmPassword
                  ? "signup-confirm-password-error"
                  : undefined
              }
              placeholder="Re-enter your password"
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-2 focus:outline-offset-0 focus:outline-slate-900/20"
            />
            {fieldErrors.confirmPassword && (
              <p
                id="signup-confirm-password-error"
                className="mt-1.5 text-xs text-red-700"
                role="alert"
              >
                {fieldErrors.confirmPassword}
              </p>
            )}
          </div>

          <TurnstileWidget action="signup" />

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex w-full items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            {isSubmitting ? "Creating account..." : "Create Account"}
          </button>
        </form>
      )}

      <p className="text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link
          href={
            safeNext !== "/"
              ? `/login?next=${encodeURIComponent(safeNext)}`
              : "/login"
          }
          className="font-medium text-slate-900 underline underline-offset-4 hover:text-slate-700"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
