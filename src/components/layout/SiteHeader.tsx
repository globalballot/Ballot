import { Suspense } from "react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { LogOut, ShieldCheck } from "lucide-react";
import { signOutAction } from "@/app/(auth)/actions";
import { hasSupabaseEnv } from "@/lib/config/env";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";

async function HeaderAuthControls() {
  const user = await getAuthenticatedUser();

  if (!user) {
    return (
      <div className="flex items-center gap-2 sm:gap-3">
        <Link
          href="/login"
          className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          Sign In
        </Link>
        <Link
          href="/signup"
          className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          Get Started
        </Link>
      </div>
    );
  }

  let isModerator = false;
  if (hasSupabaseEnv()) {
    try {
      const supabase = await createClient();
      const { data: profile } = await supabase
        .from("users")
        .select("role, is_suspended")
        .eq("id", user.id)
        .maybeSingle();

      isModerator = Boolean(
        profile &&
          !profile.is_suspended &&
          (profile.role === "moderator" || profile.role === "admin")
      );
    } catch (err) {
      unstable_rethrow(err);
      isModerator = false;
    }
  }

  return (
    <div className="flex items-center gap-2 sm:gap-3">
      {isModerator ? (
        <Link
          href="/admin/moderation"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Moderation</span>
        </Link>
      ) : null}
      <span
        className="hidden max-w-[180px] truncate rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 sm:inline-block"
        title={user.email ?? "Signed in"}
      >
        {user.email ?? "Verified account"}
      </span>
      <form action={signOutAction}>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </form>
    </div>
  );
}

function HeaderAuthFallback() {
  return (
    <div className="flex items-center gap-2" aria-hidden="true">
      <div className="h-8 w-16 rounded-lg bg-slate-100" />
      <div className="h-8 w-24 rounded-lg bg-slate-200" />
    </div>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="text-lg font-bold tracking-tight text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            Ballot
          </Link>

          <nav aria-label="Primary navigation" className="hidden sm:block">
            <ul className="flex items-center gap-1">
              <li>
                <Link
                  href="/polls"
                  className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                >
                  Explore Polls
                </Link>
              </li>
              <li>
                <Link
                  href="/create"
                  className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                >
                  Create Poll
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        <Suspense fallback={<HeaderAuthFallback />}>
          <HeaderAuthControls />
        </Suspense>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="flex items-center gap-4 border-t border-slate-100 px-4 py-2 sm:hidden"
      >
        <Link
          href="/polls"
          className="text-xs font-medium text-slate-700 hover:text-slate-900"
        >
          Explore Polls
        </Link>
        <Link
          href="/create"
          className="text-xs font-medium text-slate-700 hover:text-slate-900"
        >
          Create Poll
        </Link>
      </nav>
    </header>
  );
}
