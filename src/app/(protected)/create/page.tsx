import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CreatePollForm } from "@/components/polls/CreatePollForm";
import { hasSupabaseEnv } from "@/lib/config/env";
import { listCategories } from "@/lib/queries/polls";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create Poll",
};

async function CreatePollContent() {
  const user = await getAuthenticatedUser();

  if (!user) {
    redirect("/login?next=%2Fcreate");
  }

  const categories = await listCategories();

  return (
    <CreatePollForm
      categories={categories}
      isSupabaseConfigured={hasSupabaseEnv()}
    />
  );
}

export default function CreatePollPage() {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
          Create a Public Poll
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Results stay completely hidden until your closing deadline passes in
          UTC.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
            Loading poll creation form...
          </div>
        }
      >
        <CreatePollContent />
      </Suspense>
    </main>
  );
}
