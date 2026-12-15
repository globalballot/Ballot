import Link from "next/link";
import { PlusCircle } from "lucide-react";
import { PollDirectory } from "@/components/polls/PollDirectory";
import { listCategories, listPolls } from "@/lib/queries/polls";
import { pollFilterSchema } from "@/lib/validators/poll";

type PollFeedSectionProps = {
  basePath: "/" | "/polls";
  searchParams: Promise<{ status?: string; category?: string }>;
};

function buildFilterHref(
  basePath: "/" | "/polls",
  status: "open" | "closed",
  categorySlug?: string
): string {
  const params = new URLSearchParams();
  params.set("status", status);
  if (categorySlug) {
    params.set("category", categorySlug);
  }
  return `${basePath}?${params.toString()}`;
}

export async function PollFeedSection({
  basePath,
  searchParams,
}: PollFeedSectionProps) {
  const rawParams = await searchParams;
  const parsed = pollFilterSchema.safeParse({
    status: rawParams.status ?? "open",
    category: rawParams.category,
  });

  const activeStatus: "open" | "closed" =
    parsed.success && parsed.data.status === "closed" ? "closed" : "open";
  const activeCategorySlug =
    parsed.success && parsed.data.category ? parsed.data.category : undefined;

  const [categories, polls] = await Promise.all([
    listCategories(),
    listPolls({
      status: activeStatus,
      categorySlug: activeCategorySlug,
      limit: 24,
    }),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <nav
          aria-label="Poll status filter"
          className="inline-flex rounded-xl border border-slate-200 bg-white p-1"
        >
          <Link
            href={buildFilterHref(basePath, "open", activeCategorySlug)}
            aria-current={activeStatus === "open" ? "page" : undefined}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              activeStatus === "open"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Open Polls
          </Link>
          <Link
            href={buildFilterHref(basePath, "closed", activeCategorySlug)}
            aria-current={activeStatus === "closed" ? "page" : undefined}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              activeStatus === "closed"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Closed Results
          </Link>
        </nav>

        <span className="text-xs text-slate-500">
          {polls.length} {polls.length === 1 ? "poll" : "polls"}
        </span>
      </div>

      {categories.length > 0 && (
        <nav
          aria-label="Category filter"
          className="flex flex-wrap items-center gap-2"
        >
          <Link
            href={buildFilterHref(basePath, activeStatus, undefined)}
            aria-current={!activeCategorySlug ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              !activeCategorySlug
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
            }`}
          >
            All Categories
          </Link>
          {categories.map((category) => {
            const isSelected = activeCategorySlug === category.slug;
            return (
              <Link
                key={category.id}
                href={buildFilterHref(basePath, activeStatus, category.slug)}
                aria-current={isSelected ? "page" : undefined}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  isSelected
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                }`}
              >
                {category.name}
              </Link>
            );
          })}
        </nav>
      )}

      {polls.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <h3 className="text-base font-semibold text-slate-900">
            No {activeStatus === "open" ? "open" : "closed"} polls match this
            filter
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
            {activeStatus === "open"
              ? "Be the first to launch an anonymous global poll in this category."
              : "Closed polls and published tallies appear here once their UTC deadline passes."}
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              href="/create"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800"
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>Create a Poll</span>
            </Link>
            {activeCategorySlug ? (
              <Link
                href={buildFilterHref(basePath, activeStatus, undefined)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Clear category filter
              </Link>
            ) : null}
          </div>
        </div>
      ) : (
        <PollDirectory polls={polls} />
      )}
    </div>
  );
}
