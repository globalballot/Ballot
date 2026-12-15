import { Suspense } from "react";
import Link from "next/link";
import { Globe2, Lock, ShieldCheck } from "lucide-react";
import { PollFeedSection } from "@/components/polls/PollFeedSection";

const CORE_RULES = [
  {
    title: "1. Global Public Access",
    description:
      "Anyone anywhere in the world can browse open and closed polls without barriers. A lightweight verified account is required only to create polls or vote.",
    icon: Globe2,
  },
  {
    title: "2. Publicly Anonymous Ballots",
    description:
      "Voter eligibility records are stored strictly apart from cast ballot choices. No public endpoint, view, or log links your identity to your vote.",
    icon: ShieldCheck,
  },
  {
    title: "3. Results Hidden Until Closure",
    description:
      "Vote counts and partial tallies remain completely sealed until the UTC closing deadline passes and the poll transitions to closed.",
    icon: Lock,
  },
] as const;

type HomePageProps = {
  searchParams: Promise<{ status?: string; category?: string }>;
};

export default function HomePage({ searchParams }: HomePageProps) {
  return (
    <main className="mx-auto w-full max-w-6xl space-y-12 px-4 py-10 sm:px-6 sm:py-12">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-10">
        <div className="max-w-3xl space-y-4">
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
            Ballot: Global anonymous voting. Results stay sealed until polls
            close.
          </h1>
          <p className="text-base leading-relaxed text-slate-600">
            Browse public polls worldwide on Ballot in your local timezone.
            Lightweight verified accounts ensure one vote per eligible voter
            while keeping cast choices unlinked and preventing early bandwagon
            bias.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/polls"
              className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Explore Polls
            </Link>
            <Link
              href="/create"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Create a Poll
            </Link>
          </div>
        </div>

        <div className="mt-8 grid gap-4 border-t border-slate-100 pt-8 sm:grid-cols-3">
          {CORE_RULES.map((rule) => {
            const Icon = rule.icon;
            return (
              <div
                key={rule.title}
                className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4"
              >
                <Icon
                  className="h-5 w-5 text-slate-800"
                  aria-hidden="true"
                />
                <h2 className="mt-3 text-sm font-semibold text-slate-900">
                  {rule.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {rule.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="poll-directory-heading" className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              id="poll-directory-heading"
              className="text-xl font-semibold tracking-tight text-slate-900"
            >
              Global Polls Directory
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              All timestamps are stored in UTC and automatically converted to
              your local timezone.
            </p>
          </div>
          <Link
            href="/polls"
            className="text-sm font-medium text-slate-900 underline underline-offset-4 hover:text-slate-700"
          >
            View full directory
          </Link>
        </div>

        <Suspense
          fallback={
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
              Loading polls...
            </div>
          }
        >
          <PollFeedSection basePath="/" searchParams={searchParams} />
        </Suspense>
      </section>
    </main>
  );
}
