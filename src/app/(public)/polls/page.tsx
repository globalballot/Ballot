import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { PollFeedSection } from "@/components/polls/PollFeedSection";

export const metadata: Metadata = {
  title: "Explore Polls",
};

type PollsDirectoryPageProps = {
  searchParams: Promise<{ status?: string; category?: string }>;
};

export default function PollsDirectoryPage({
  searchParams,
}: PollsDirectoryPageProps) {
  return (
    <main className="mx-auto w-full max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            Public Poll Directory
          </h1>
          <p className="text-sm text-slate-600">
            Open worldwide for public inspection. Active poll tallies stay
            locked until each UTC closing time passes.
          </p>
        </div>
        <Link
          href="/create"
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          Create Poll
        </Link>
      </div>

      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
            Loading polls...
          </div>
        }
      >
        <PollFeedSection basePath="/polls" searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
