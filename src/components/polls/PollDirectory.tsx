import Link from "next/link";
import { ArrowRight, CalendarClock, ListChecks, Lock } from "lucide-react";
import { LocalTimeDisplay } from "@/components/ui/LocalTimeDisplay";
import { PollStatusBadge } from "@/components/ui/PollStatusBadge";
import type { PollSummary } from "@/types/poll";

type PollDirectoryProps = {
  polls: PollSummary[];
};

export function PollDirectory({ polls }: PollDirectoryProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {polls.map((poll) => (
        <article
          key={poll.id}
          className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs transition-colors hover:border-slate-300"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                  {poll.category.name}
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-600">
                  <ListChecks className="h-3 w-3" aria-hidden="true" />
                  <span>
                    {poll.poll_type === "multiple_choice"
                      ? `Up to ${poll.max_choices} choices`
                      : "Single choice"}
                  </span>
                </span>
              </div>
              <PollStatusBadge status={poll.status} />
            </div>

            <h3 className="text-lg font-semibold leading-snug text-slate-900">
              <Link
                href={`/polls/${poll.slug}`}
                className="hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
              >
                {poll.question}
              </Link>
            </h3>

            {poll.description ? (
              <p className="line-clamp-3 text-sm leading-relaxed text-slate-600">
                {poll.description}
              </p>
            ) : null}
          </div>

          <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <CalendarClock
                className="h-3.5 w-3.5 shrink-0 text-slate-500"
                aria-hidden="true"
              />
              <LocalTimeDisplay
                utcIso={poll.closes_at}
                label={poll.status === "closed" ? "Closed" : "Closes"}
                showCountdown={poll.status === "open"}
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              {poll.status === "closed" &&
              typeof poll.total_ballots === "number" ? (
                <span className="text-xs font-medium text-slate-700">
                  {poll.total_ballots.toLocaleString("en-US")} verified ballots
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  <span>Results sealed until closure</span>
                </span>
              )}

              <Link
                href={`/polls/${poll.slug}`}
                className="inline-flex items-center gap-1 text-sm font-medium text-slate-900 hover:text-slate-700"
              >
                <span>
                  {poll.status === "closed" ? "View results" : "Vote / View"}
                </span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
