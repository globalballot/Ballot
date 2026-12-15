import { Award, CheckCircle2, Globe2, Info, ShieldCheck } from "lucide-react";
import { LocalTimeDisplay } from "@/components/ui/LocalTimeDisplay";
import type {
  PollCountryTallyRecord,
  PollDetail,
  PollOptionWithTally,
} from "@/types/poll";

type PollResultsViewProps = {
  poll: PollDetail;
  options: PollOptionWithTally[];
  countryTallies: PollCountryTallyRecord[];
  hasUserVoted: boolean;
};

function formatRegionName(countryCode: string): string {
  if (countryCode === "OTHER") {
    return "Other / Unclassified regions";
  }

  try {
    const displayNames = new Intl.DisplayNames(["en"], { type: "region" });
    return displayNames.of(countryCode) ?? countryCode;
  } catch {
    return countryCode;
  }
}

export function PollResultsView({
  poll,
  options,
  countryTallies,
  hasUserVoted,
}: PollResultsViewProps) {
  if (poll.status !== "closed") {
    return null;
  }

  const totalBallots = poll.total_ballots ?? 0;
  const closedAtIso = poll.closed_at ?? poll.closes_at;

  const sortedOptions = [...options].sort((a, b) => {
    const diff = (b.vote_count ?? 0) - (a.vote_count ?? 0);
    if (diff !== 0) return diff;
    return a.position - b.position;
  });

  const highestVotes = sortedOptions.reduce(
    (max, option) => Math.max(max, option.vote_count ?? 0),
    0
  );

  const sortedCountries = [...countryTallies].sort((a, b) => {
    if (a.country_code === "OTHER") return 1;
    if (b.country_code === "OTHER") return -1;
    if (b.ballot_count !== a.ballot_count) {
      return b.ballot_count - a.ballot_count;
    }
    return a.country_code.localeCompare(b.country_code);
  });

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">
              Published Final Results
            </h2>
            <p className="text-xs text-slate-600">
              {poll.poll_type === "multiple_choice"
                ? `Multiple choice (up to ${poll.max_choices} selections) · Percentages show share of total ballots selecting each option.`
                : "Single choice · Percentages show share of total ballots."}
            </p>
          </div>

          <div className="flex flex-col items-start gap-1 text-left sm:items-end sm:text-right">
            <span className="text-lg font-semibold tabular-nums text-slate-900">
              {totalBallots.toLocaleString("en-US")}{" "}
              {totalBallots === 1 ? "ballot" : "ballots"}
            </span>
            <span className="text-xs text-slate-600">
              <LocalTimeDisplay utcIso={closedAtIso} label="Closed" />
            </span>
          </div>
        </div>

        {hasUserVoted && (
          <div
            className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800"
            role="status"
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>You participated in this poll</span>
          </div>
        )}

        {totalBallots === 0 ? (
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 px-5 py-6 text-center text-sm text-slate-600">
            This poll closed with 0 recorded ballots.
          </div>
        ) : (
          <ul className="mt-6 space-y-5">
            {sortedOptions.map((option) => {
              const count = option.vote_count ?? 0;
              const rawPercent =
                totalBallots > 0 ? (count / totalBallots) * 100 : 0;
              const percentClamped = Math.min(Math.max(rawPercent, 0), 100);
              const isLeader = highestVotes > 0 && count === highestVotes;

              return (
                <li key={option.id} className="space-y-2">
                  <div className="flex items-baseline justify-between gap-4 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={
                          isLeader
                            ? "font-semibold text-slate-900"
                            : "font-medium text-slate-800"
                        }
                      >
                        {option.label}
                      </span>
                      {isLeader && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white">
                          <Award className="h-3 w-3" aria-hidden="true" />
                          <span>Leading</span>
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 tabular-nums text-slate-700">
                      {count.toLocaleString("en-US")} (
                      {rawPercent.toFixed(1)}%)
                    </span>
                  </div>

                  <div
                    role="progressbar"
                    aria-label={option.label}
                    aria-valuenow={Math.round(percentClamped)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-3 w-full overflow-hidden rounded-full bg-slate-100"
                  >
                    <div
                      className={`h-full rounded-full transition-all ${
                        isLeader ? "bg-slate-900" : "bg-slate-400"
                      }`}
                      style={{ width: `${percentClamped}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-center gap-2">
          <Globe2 className="h-5 w-5 text-slate-700" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-900">
            Global Region Breakdown
          </h3>
        </div>

        {sortedCountries.length === 0 ? (
          <p className="mt-3 text-xs leading-relaxed text-slate-600">
            Regional breakdown is suppressed for this poll because no region
            reached the minimum 10-ballot anonymity threshold.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {sortedCountries.map((row) => {
              const regionName = formatRegionName(row.country_code);
              const share =
                totalBallots > 0
                  ? ((row.ballot_count / totalBallots) * 100).toFixed(1)
                  : "0.0";

              return (
                <li
                  key={row.country_code}
                  className="flex items-center justify-between gap-4 py-2.5 text-sm"
                >
                  <span className="font-medium text-slate-800">
                    {regionName}
                  </span>
                  <span className="tabular-nums text-slate-600">
                    {row.ballot_count.toLocaleString("en-US")} ({share}%)
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-600">
          <p className="flex items-start gap-2">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-slate-500"
              aria-hidden="true"
            />
            <span>
              To protect voter anonymity, countries with fewer than 10 ballots
              are grouped under Other / Unclassified regions.
            </span>
          </p>
          <p className="flex items-start gap-2">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-slate-500"
              aria-hidden="true"
            />
            <span>
              Ballot results reflect verified participants who chose to vote and
              are not a statistically representative global survey.
            </span>
          </p>
        </div>
      </section>
    </div>
  );
}
