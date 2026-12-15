import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

const POLL_CREATION_DAILY_LIMIT = 5;
const VOTE_HOURLY_LIMIT = 30;
const REPORT_HOURLY_LIMIT = 10;

export interface QuotaCheckResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds?: number;
}

export async function checkPollCreationQuota(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<QuotaCheckResult> {
  if (typeof window !== "undefined") {
    throw new Error("checkPollCreationQuota() must only be called on the server.");
  }

  const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const { count, error } = await supabase
    .from("polls")
    .select("id", { count: "exact", head: true })
    .eq("creator_id", userId)
    .gte("created_at", sinceIso);

  if (error) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 60,
    };
  }

  const used = count ?? 0;
  if (used >= POLL_CREATION_DAILY_LIMIT) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 3600,
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, POLL_CREATION_DAILY_LIMIT - used),
  };
}

export async function checkVoteVelocityQuota(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<QuotaCheckResult> {
  if (typeof window !== "undefined") {
    throw new Error("checkVoteVelocityQuota() must only be called on the server.");
  }

  const sinceIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  const { count, error } = await supabase
    .from("voting_eligibility")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("voted_at", sinceIso);

  if (error) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 60,
    };
  }

  const used = count ?? 0;
  if (used >= VOTE_HOURLY_LIMIT) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 600,
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, VOTE_HOURLY_LIMIT - used),
  };
}

export async function checkReportVelocityQuota(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<QuotaCheckResult> {
  if (typeof window !== "undefined") {
    throw new Error(
      "checkReportVelocityQuota() must only be called on the server."
    );
  }

  const sinceIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  const { count, error } = await supabase
    .from("reports")
    .select("id", { count: "exact", head: true })
    .eq("reporter_id", userId)
    .gte("created_at", sinceIso);

  if (error) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 60,
    };
  }

  const used = count ?? 0;
  if (used >= REPORT_HOURLY_LIMIT) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 1800,
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, REPORT_HOURLY_LIMIT - used),
  };
}
