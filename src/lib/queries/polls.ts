import { hasSupabaseEnv } from "@/lib/config/env";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { pollFilterSchema, pollSlugSchema } from "@/lib/validators/poll";
import type {
  CategoryRecord,
  PollCountryTallyRecord,
  PollDetail,
  PollOptionWithTally,
  PollSummary,
} from "@/types/poll";

type ListPollsParams = {
  status?: "all" | "open" | "closed";
  categorySlug?: string;
  limit?: number;
};

type PollJoinRow = {
  id: string;
  slug: string;
  category_id: number;
  question: string;
  description: string | null;
  poll_type: "single_choice" | "multiple_choice";
  max_choices: number;
  status: "open" | "closed" | "under_review" | "removed";
  opens_at: string;
  closes_at: string;
  closed_at: string | null;
  total_ballots: number | null;
  created_at: string;
  categories: CategoryRecord | CategoryRecord[] | null;
};

function unwrapCategory(
  relation: CategoryRecord | CategoryRecord[] | null
): CategoryRecord | null {
  if (!relation) return null;
  return Array.isArray(relation) ? (relation[0] ?? null) : relation;
}

export async function listCategories(): Promise<CategoryRecord[]> {
  if (!hasSupabaseEnv()) {
    return [];
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .select("id, slug, name, description, sort_order")
    .order("sort_order", { ascending: true })
    .order("id", { ascending: true });

  if (error || !data) {
    return [];
  }

  return data;
}

export async function listPolls(
  params: ListPollsParams = {}
): Promise<PollSummary[]> {
  if (!hasSupabaseEnv()) {
    return [];
  }

  const parsedFilters = pollFilterSchema.safeParse({
    status: params.status ?? "all",
    category: params.categorySlug,
  });

  const statusFilter = parsedFilters.success ? parsedFilters.data.status : "all";
  const categorySlug = parsedFilters.success ? parsedFilters.data.category : undefined;
  const safeLimit = Math.min(Math.max(params.limit ?? 20, 1), 50);

  const supabase = await createClient();

  let query = supabase
    .from("polls")
    .select(
      "id, slug, category_id, question, description, poll_type, max_choices, status, opens_at, closes_at, closed_at, total_ballots, created_at, categories!inner(id, slug, name, description, sort_order)"
    )
    .order("created_at", { ascending: false })
    .limit(safeLimit);

  if (statusFilter === "open") {
    query = query.eq("status", "open");
  } else if (statusFilter === "closed") {
    query = query.eq("status", "closed");
  } else {
    query = query.in("status", ["open", "closed"]);
  }

  if (categorySlug) {
    query = query.eq("categories.slug", categorySlug);
  }

  const { data, error } = await query;
  if (error || !data) {
    return [];
  }

  return (data as unknown as PollJoinRow[])
    .map((row): PollSummary | null => {
      const category = unwrapCategory(row.categories);
      if (!category) return null;

      return {
        id: row.id,
        slug: row.slug,
        category_id: row.category_id,
        category,
        question: row.question,
        description: row.description,
        poll_type: row.poll_type,
        max_choices: row.max_choices,
        status: row.status,
        opens_at: row.opens_at,
        closes_at: row.closes_at,
        closed_at: row.closed_at,
        // Never expose ballot counts unless the poll is officially closed
        total_ballots: row.status === "closed" ? row.total_ballots : null,
        created_at: row.created_at,
      };
    })
    .filter((item): item is PollSummary => item !== null);
}

export async function getPollBySlug(slug: string): Promise<PollDetail | null> {
  const parsedSlug = pollSlugSchema.safeParse(slug);
  if (!parsedSlug.success || !hasSupabaseEnv()) {
    return null;
  }

  const supabase = await createClient();

  const { data: pollData, error: pollError } = await supabase
    .from("polls")
    .select(
      "id, slug, category_id, question, description, poll_type, max_choices, status, opens_at, closes_at, closed_at, total_ballots, created_at, categories!inner(id, slug, name, description, sort_order)"
    )
    .eq("slug", parsedSlug.data)
    .in("status", ["open", "closed", "under_review"])
    .maybeSingle();

  if (pollError || !pollData) {
    return null;
  }

  const rawPoll = pollData as unknown as PollJoinRow;
  const category = unwrapCategory(rawPoll.categories);
  if (!category) {
    return null;
  }

  const { data: optionsData, error: optionsError } = await supabase
    .from("poll_options")
    .select("id, poll_id, label, position")
    .eq("poll_id", rawPoll.id)
    .order("position", { ascending: true });

  if (optionsError || !optionsData) {
    return null;
  }

  const isClosed = rawPoll.status === "closed";
  let options: PollOptionWithTally[] = optionsData.map((opt) => ({
    ...opt,
  }));
  let countryTallies: PollCountryTallyRecord[] | undefined;

  // Strictly enforce hidden-results invariant: only read tallies after closure
  if (isClosed) {
    const [{ data: optionTallies }, { data: countryRows }] = await Promise.all([
      supabase
        .from("poll_option_tallies")
        .select("option_id, vote_count")
        .eq("poll_id", rawPoll.id),
      supabase
        .from("poll_country_tallies")
        .select("poll_id, country_code, ballot_count")
        .eq("poll_id", rawPoll.id)
        .order("ballot_count", { ascending: false }),
    ]);

    const tallyByOption = new Map(
      (optionTallies ?? []).map((row) => [row.option_id, row.vote_count])
    );

    options = optionsData.map((opt) => ({
      ...opt,
      vote_count: tallyByOption.get(opt.id) ?? 0,
    }));

    countryTallies = countryRows ?? [];
  }

  let hasVoted = false;
  const user = await getAuthenticatedUser();
  if (user) {
    const { data: eligibility } = await supabase
      .from("voting_eligibility")
      .select("id")
      .eq("poll_id", rawPoll.id)
      .eq("user_id", user.id)
      .maybeSingle();

    hasVoted = Boolean(eligibility);
  }

  return {
    id: rawPoll.id,
    slug: rawPoll.slug,
    category_id: rawPoll.category_id,
    category,
    question: rawPoll.question,
    description: rawPoll.description,
    poll_type: rawPoll.poll_type,
    max_choices: rawPoll.max_choices,
    status: rawPoll.status,
    opens_at: rawPoll.opens_at,
    closes_at: rawPoll.closes_at,
    closed_at: rawPoll.closed_at,
    total_ballots: isClosed ? rawPoll.total_ballots : null,
    created_at: rawPoll.created_at,
    options,
    country_tallies: isClosed ? countryTallies : undefined,
    has_voted: hasVoted,
  };
}
