import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { PollResultsView } from "@/components/polls/PollResultsView";
import { ReportPollButton } from "@/components/polls/ReportPollButton";
import { VotingCard } from "@/components/polls/VotingCard";
import { LocalTimeDisplay } from "@/components/ui/LocalTimeDisplay";
import { PollStatusBadge } from "@/components/ui/PollStatusBadge";
import { getPollBySlug } from "@/lib/queries/polls";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { pollSlugSchema } from "@/lib/validators/poll";

export const metadata: Metadata = {
  title: "Poll Details",
};

type PollDetailPageProps = {
  params: Promise<{ slug: string }>;
};

async function PollDetailContent({ params }: PollDetailPageProps) {
  const { slug } = await params;
  const parsedSlug = pollSlugSchema.safeParse(slug);
  if (!parsedSlug.success) {
    notFound();
  }

  const [poll, user] = await Promise.all([
    getPollBySlug(parsedSlug.data),
    getAuthenticatedUser(),
  ]);

  if (!poll) {
    notFound();
  }

  const isClosed = poll.status === "closed";
  const isUnderReview = poll.status === "under_review";

  return (
    <article className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
            {poll.category.name}
          </span>
          <PollStatusBadge status={poll.status} />
        </div>

        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
          {poll.question}
        </h1>
        {poll.description ? (
          <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
            {poll.description}
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-4 text-xs text-slate-600">
          <div className="flex items-center gap-1.5">
            <CalendarClock
              className="h-4 w-4 text-slate-500"
              aria-hidden="true"
            />
            <LocalTimeDisplay
              utcIso={poll.closes_at}
              label={isClosed ? "Closed" : "Closes"}
              showCountdown={poll.status === "open"}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <ShieldCheck
              className="h-4 w-4 text-slate-500"
              aria-hidden="true"
            />
            <span>Ballots publicly anonymous</span>
          </div>
        </div>
      </div>

      {!isClosed && (
        <div
          className={`flex items-start gap-3 rounded-2xl border px-5 py-4 text-sm ${
            isUnderReview
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : "border-slate-300 bg-slate-100 text-slate-800"
          }`}
          role="status"
        >
          {isUnderReview ? (
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
              aria-hidden="true"
            />
          ) : (
            <Lock
              className="mt-0.5 h-5 w-5 shrink-0 text-slate-700"
              aria-hidden="true"
            />
          )}
          <div>
            <p className="font-semibold">
              {isUnderReview
                ? "Poll paused for moderation review"
                : "Results remain hidden until closure"}
            </p>
            <p className="mt-1 text-xs leading-relaxed opacity-90">
              {isUnderReview
                ? "Voting and result tallies are suspended while moderators review a community report."
                : "To prevent partial-tally bias, vote counts stay sealed until the UTC closing deadline passes and the poll transitions to closed."}
            </p>
          </div>
        </div>
      )}

      {isClosed ? (
        <PollResultsView
          poll={poll}
          options={poll.options}
          countryTallies={poll.country_tallies ?? []}
          hasUserVoted={Boolean(poll.has_voted)}
        />
      ) : (
        <VotingCard
          pollId={poll.id}
          pollSlug={poll.slug}
          pollType={poll.poll_type}
          maxChoices={poll.max_choices}
          status={poll.status}
          closesAt={poll.closes_at}
          options={poll.options.map((opt) => ({
            id: opt.id,
            poll_id: opt.poll_id,
            label: opt.label,
            position: opt.position,
          }))}
          isAuthenticated={Boolean(user)}
          initialHasVoted={Boolean(poll.has_voted)}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        <span>
          Notice abuse or policy violations? Flag this poll for moderator
          review.
        </span>
        <ReportPollButton
          pollId={poll.id}
          pollSlug={poll.slug}
          isAuthenticated={Boolean(user)}
        />
      </div>
    </article>
  );
}

export default function PollDetailPage({ params }: PollDetailPageProps) {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      <Link
        href="/polls"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Back to polls</span>
      </Link>

      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
            Loading poll details...
          </div>
        }
      >
        <PollDetailContent params={params} />
      </Suspense>
    </main>
  );
}
