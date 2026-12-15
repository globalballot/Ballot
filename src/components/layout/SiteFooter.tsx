import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="space-y-1">
          <p className="text-sm font-bold tracking-tight text-slate-900">
            Ballot
          </p>
          <p className="max-w-2xl leading-relaxed">
            Global anonymous voting. Results stay sealed until polls close.
            Voter eligibility is stored separately from cast votes, and all
            user-created polls are subject to community reporting and
            moderation.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-4">
          <Link href="/polls" className="hover:text-slate-900 hover:underline">
            Explore Polls
          </Link>
          <Link href="/create" className="hover:text-slate-900 hover:underline">
            Create Poll
          </Link>
          <Link
            href="/admin/moderation"
            className="hover:text-slate-900 hover:underline"
          >
            Moderation
          </Link>
        </div>
      </div>
    </footer>
  );
}
