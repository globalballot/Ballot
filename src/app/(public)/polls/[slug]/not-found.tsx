import Link from "next/link";
import { ArrowLeft, SearchX } from "lucide-react";

export default function PollNotFound() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-12rem)] w-full max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xs">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-700">
          <SearchX className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-xl font-semibold text-slate-900">
          Poll not found
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          This poll may have been removed by moderators, may not exist, or the
          URL slug is invalid.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Home</span>
          </Link>
          <Link
            href="/polls"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Browse Polls
          </Link>
        </div>
      </div>
    </main>
  );
}
