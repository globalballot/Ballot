import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { hasSupabaseEnv } from "@/lib/config/env";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { sanitizeNextPath } from "@/lib/validators/auth";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: "Sign In",
};

const ERROR_MESSAGES: Record<string, string> = {
  auth_callback_failed:
    "Sign-in verification link expired or could not be verified. Please try again.",
  missing_auth_code:
    "Verification code was missing from the callback link. Please request a new link.",
  supabase_not_configured:
    "Supabase environment variables are not configured yet.",
};

type LoginPageProps = {
  searchParams: Promise<{ next?: string; error?: string }>;
};

async function LoginContent({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const safeNext = sanitizeNextPath(params.next, "/");
  const user = await getAuthenticatedUser();

  if (user) {
    redirect(safeNext);
  }

  const initialErrorMessage =
    params.error && params.error in ERROR_MESSAGES
      ? ERROR_MESSAGES[params.error]
      : null;

  return (
    <LoginForm
      safeNext={safeNext}
      isSupabaseConfigured={hasSupabaseEnv()}
      initialErrorMessage={initialErrorMessage}
    />
  );
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-8rem)] w-full max-w-md flex-col justify-center px-4 py-12">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="mb-6">
          <Link
            href="/"
            className="text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-800"
          >
            Ballot
          </Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            Sign in to participate
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Browsing polls is open worldwide. Accounts prevent duplicate votes
            while keeping your ballot choices publicly anonymous.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="space-y-4 py-4 text-sm text-slate-500">
              Loading sign-in form...
            </div>
          }
        >
          <LoginContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
