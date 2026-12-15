import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { hasSupabaseEnv } from "@/lib/config/env";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { sanitizeNextPath } from "@/lib/validators/auth";
import { SignupForm } from "./SignupForm";

export const metadata: Metadata = {
  title: "Create Account",
};

type SignupPageProps = {
  searchParams: Promise<{ next?: string }>;
};

async function SignupContent({ searchParams }: SignupPageProps) {
  const params = await searchParams;
  const safeNext = sanitizeNextPath(params.next, "/");
  const user = await getAuthenticatedUser();

  if (user) {
    redirect(safeNext);
  }

  return (
    <SignupForm
      safeNext={safeNext}
      isSupabaseConfigured={hasSupabaseEnv()}
    />
  );
}

export default function SignupPage({ searchParams }: SignupPageProps) {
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
            Create a voter account
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Lightweight email registration for creating polls and casting one
            anonymous ballot per poll.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="space-y-4 py-4 text-sm text-slate-500">
              Loading registration form...
            </div>
          }
        >
          <SignupContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
