import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { ModerationActionPanel } from "@/components/admin/ModerationActionPanel";
import { LocalTimeDisplay } from "@/components/ui/LocalTimeDisplay";
import { PollStatusBadge } from "@/components/ui/PollStatusBadge";
import {
  getOpenReportsQueue,
  getRecentModerationActions,
  getUnderReviewPolls,
} from "@/lib/queries/moderation";
import { getModeratorAuthState } from "@/lib/security/admin-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Moderation Queue",
};

type ModerationTab = "reports" | "under_review" | "audit";

type AdminModerationPageProps = {
  searchParams: Promise<{ tab?: string }>;
};

const ACTION_LABELS: Record<string, string> = {
  flag_under_review: "Placed under review",
  restore_poll: "Restored poll",
  remove_poll: "Removed poll",
  suspend_user: "Suspended user",
  unsuspend_user: "Unsuspended user",
};

function resolveTab(rawTab: string | undefined): ModerationTab {
  if (rawTab === "under_review" || rawTab === "audit") {
    return rawTab;
  }
  return "reports";
}

async function ModerationDashboardContent({
  searchParams,
}: AdminModerationPageProps) {
  const authState = await getModeratorAuthState();

  if (authState.status === "unauthenticated") {
    redirect("/login?next=%2Fadmin%2Fmoderation");
  }

  if (authState.status === "forbidden") {
    return (
      <div
        className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-950"
        role="alert"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert
            className="mt-0.5 h-5 w-5 shrink-0 text-red-700"
            aria-hidden="true"
          />
          <div className="space-y-2">
            <h2 className="text-base font-semibold">403 — Access Denied</h2>
            <p className="text-sm leading-relaxed text-red-900">
              Moderator or administrator privileges are required to view the
              Ballot moderation queue.
            </p>
            <Link
              href="/"
              className="inline-block rounded-lg border border-red-300 bg-white px-3.5 py-1.5 text-xs font-medium text-red-900 hover:bg-red-100"
            >
              Return to Ballot Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const params = await searchParams;
  const activeTab = resolveTab(params.tab);

  const [openReports, underReviewPolls, recentActions] = await Promise.all([
    getOpenReportsQueue(authState.supabase),
    getUnderReviewPolls(authState.supabase),
    getRecentModerationActions(authState.supabase, 50),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
          <ShieldCheck
            className="h-4 w-4 text-emerald-700"
            aria-hidden="true"
          />
          <span>Signed in with {authState.role} privileges</span>
        </span>
        <span>
          Privacy safeguard: voter identities and cast ballots remain strictly
          hidden.
        </span>
      </div>

      <section
        aria-label="Moderation summary"
        className="grid gap-4 sm:grid-cols-3"
      >
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Open Reports
          </p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
            {openReports.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Polls Under Review
          </p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
            {underReviewPolls.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Recent Actions
          </p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
            {recentActions.length}
          </p>
        </div>
      </section>

      <nav
        aria-label="Moderation queue views"
        className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1"
      >
        <Link
          href="/admin/moderation?tab=reports"
          aria-current={activeTab === "reports" ? "page" : undefined}
          className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === "reports"
              ? "bg-slate-900 text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Open Reports ({openReports.length})
        </Link>
        <Link
          href="/admin/moderation?tab=under_review"
          aria-current={activeTab === "under_review" ? "page" : undefined}
          className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === "under_review"
              ? "bg-slate-900 text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Under Review ({underReviewPolls.length})
        </Link>
        <Link
          href="/admin/moderation?tab=audit"
          aria-current={activeTab === "audit" ? "page" : undefined}
          className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === "audit"
              ? "bg-slate-900 text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Audit Log ({recentActions.length})
        </Link>
      </nav>

      {activeTab === "reports" && (
        <section aria-label="Open poll reports" className="space-y-4">
          {openReports.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center text-sm text-slate-600">
              No open reports awaiting review.
            </div>
          ) : (
            openReports.map((report) => (
              <article
                key={report.id}
                className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <PollStatusBadge status={report.poll.status} />
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {report.pollOpenReportCount} open{" "}
                        {report.pollOpenReportCount === 1
                          ? "report"
                          : "reports"}{" "}
                        on poll
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {report.poll.question}
                    </h3>
                  </div>

                  <Link
                    href={`/polls/${report.poll.slug}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <span>Inspect poll</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-800">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                    Reported Reason
                  </p>
                  <p className="mt-1">{report.reason}</p>
                </div>

                <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                  <LocalTimeDisplay
                    utcIso={report.created_at}
                    label="Reported"
                  />
                  <LocalTimeDisplay
                    utcIso={report.poll.closes_at}
                    label="Poll closes"
                  />
                  <span className="font-mono text-slate-500">
                    Creator ID: {report.poll.creator_id.slice(0, 8)}…
                  </span>
                </div>

                <ModerationActionPanel
                  poll={{
                    id: report.poll.id,
                    slug: report.poll.slug,
                    status: report.poll.status,
                    creator_id: report.poll.creator_id,
                  }}
                  reportId={report.id}
                />
              </article>
            ))
          )}
        </section>
      )}

      {activeTab === "under_review" && (
        <section aria-label="Polls under review" className="space-y-4">
          {underReviewPolls.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center text-sm text-slate-600">
              No polls are currently paused under review.
            </div>
          ) : (
            underReviewPolls.map((poll) => (
              <article
                key={poll.id}
                className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <PollStatusBadge status={poll.status} />
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
                        <AlertTriangle
                          className="h-3 w-3"
                          aria-hidden="true"
                        />
                        <span>
                          {poll.openReportCount} open ·{" "}
                          {poll.resolvedReportCount} resolved reports
                        </span>
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {poll.question}
                    </h3>
                  </div>

                  <Link
                    href={`/polls/${poll.slug}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <span>Inspect poll</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                  <LocalTimeDisplay
                    utcIso={poll.created_at}
                    label="Created"
                  />
                  <LocalTimeDisplay
                    utcIso={poll.closes_at}
                    label="Deadline"
                  />
                  <span className="font-mono text-slate-500">
                    Creator ID: {poll.creator_id.slice(0, 8)}…
                  </span>
                </div>

                <ModerationActionPanel
                  poll={{
                    id: poll.id,
                    slug: poll.slug,
                    status: poll.status,
                    creator_id: poll.creator_id,
                  }}
                />
              </article>
            ))
          )}
        </section>
      )}

      {activeTab === "audit" && (
        <section
          aria-label="Recent moderation audit log"
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
        >
          {recentActions.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-600">
              No moderation actions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      Action
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Target
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Audit Notes
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Timestamp
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {recentActions.map((entry) => (
                    <tr key={entry.id} className="align-top">
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                        {ACTION_LABELS[entry.action] ?? entry.action}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {entry.poll ? (
                          <Link
                            href={`/polls/${entry.poll.slug}`}
                            className="font-medium text-slate-900 underline underline-offset-2 hover:text-slate-700"
                          >
                            {entry.poll.question}
                          </Link>
                        ) : entry.target_user_id ? (
                          <span className="font-mono text-slate-600">
                            User {entry.target_user_id.slice(0, 8)}…
                          </span>
                        ) : (
                          <span className="font-mono text-slate-500">
                            Poll {entry.target_poll_id?.slice(0, 8) ?? "N/A"}…
                          </span>
                        )}
                      </td>
                      <td className="max-w-md px-4 py-3 text-xs leading-relaxed text-slate-700">
                        {entry.notes}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                        <LocalTimeDisplay utcIso={entry.created_at} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default function AdminModerationPage({
  searchParams,
}: AdminModerationPageProps) {
  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
          Moderation Dashboard
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Triage community reports, review paused polls, and inspect immutable
          moderation audit logs.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
            Checking moderator authorization...
          </div>
        }
      >
        <ModerationDashboardContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
