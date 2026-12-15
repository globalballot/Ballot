import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import type { ModerationActionType, PollStatus } from "@/types/poll";

export interface OpenReportQueueItem {
  id: string;
  poll_id: string;
  reason: string;
  created_at: string;
  poll: {
    id: string;
    slug: string;
    question: string;
    status: PollStatus;
    creator_id: string;
    closes_at: string;
    created_at: string;
  };
  pollOpenReportCount: number;
}

export interface UnderReviewPollItem {
  id: string;
  slug: string;
  question: string;
  status: PollStatus;
  creator_id: string;
  closes_at: string;
  created_at: string;
  openReportCount: number;
  resolvedReportCount: number;
}

export interface RecentModerationActionItem {
  id: string;
  action: ModerationActionType;
  notes: string;
  target_poll_id: string | null;
  target_user_id: string | null;
  created_at: string;
  poll: {
    slug: string;
    question: string;
  } | null;
}

type ReportJoinRow = {
  id: string;
  poll_id: string;
  reason: string;
  created_at: string;
  polls:
    | OpenReportQueueItem["poll"]
    | OpenReportQueueItem["poll"][]
    | null;
};

type ActionJoinRow = {
  id: string;
  action: ModerationActionType;
  notes: string;
  target_poll_id: string | null;
  target_user_id: string | null;
  created_at: string;
  polls:
    | { slug: string; question: string }
    | { slug: string; question: string }[]
    | null;
};

function unwrapSingle<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export async function getOpenReportsQueue(
  supabase: SupabaseClient<Database>
): Promise<OpenReportQueueItem[]> {
  const { data, error } = await supabase
    .from("reports")
    .select(
      "id, poll_id, reason, created_at, polls!inner(id, slug, question, status, creator_id, closes_at, created_at)"
    )
    .eq("status", "open")
    .order("created_at", { ascending: true })
    .limit(100);

  if (error || !data) {
    return [];
  }

  const rows = data as unknown as ReportJoinRow[];
  const countByPoll = new Map<string, number>();

  for (const row of rows) {
    countByPoll.set(row.poll_id, (countByPoll.get(row.poll_id) ?? 0) + 1);
  }

  return rows
    .map((row): OpenReportQueueItem | null => {
      const poll = unwrapSingle(row.polls);
      if (!poll) return null;

      return {
        id: row.id,
        poll_id: row.poll_id,
        reason: row.reason,
        created_at: row.created_at,
        poll,
        pollOpenReportCount: countByPoll.get(row.poll_id) ?? 1,
      };
    })
    .filter((item): item is OpenReportQueueItem => item !== null);
}

export async function getUnderReviewPolls(
  supabase: SupabaseClient<Database>
): Promise<UnderReviewPollItem[]> {
  const { data: polls, error } = await supabase
    .from("polls")
    .select("id, slug, question, status, creator_id, closes_at, created_at")
    .eq("status", "under_review")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error || !polls || polls.length === 0) {
    return [];
  }

  const pollIds = polls.map((p) => p.id);
  const { data: reportRows } = await supabase
    .from("reports")
    .select("poll_id, status")
    .in("poll_id", pollIds);

  const counts = new Map<string, { open: number; resolved: number }>();
  for (const row of reportRows ?? []) {
    const entry = counts.get(row.poll_id) ?? { open: 0, resolved: 0 };
    if (row.status === "open") entry.open += 1;
    if (row.status === "resolved") entry.resolved += 1;
    counts.set(row.poll_id, entry);
  }

  return polls.map((poll) => {
    const c = counts.get(poll.id) ?? { open: 0, resolved: 0 };
    return {
      ...poll,
      openReportCount: c.open,
      resolvedReportCount: c.resolved,
    };
  });
}

export async function getRecentModerationActions(
  supabase: SupabaseClient<Database>,
  limit = 50
): Promise<RecentModerationActionItem[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 100);

  const { data, error } = await supabase
    .from("moderation_actions")
    .select(
      "id, action, notes, target_poll_id, target_user_id, created_at, polls(slug, question)"
    )
    .order("created_at", { ascending: false })
    .limit(safeLimit);

  if (error || !data) {
    return [];
  }

  return (data as unknown as ActionJoinRow[]).map((row) => ({
    id: row.id,
    action: row.action,
    notes: row.notes,
    target_poll_id: row.target_poll_id,
    target_user_id: row.target_user_id,
    created_at: row.created_at,
    poll: unwrapSingle(row.polls),
  }));
}
