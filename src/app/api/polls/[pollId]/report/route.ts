import { NextResponse } from "next/server";
import { z } from "zod";
import { hasSupabaseEnv } from "@/lib/config/env";
import {
  apiError,
  mapZodFieldErrors,
  NO_STORE_HEADERS,
} from "@/lib/http/api-errors";
import { extractClientIp } from "@/lib/security/geo";
import { logError } from "@/lib/observability/logger";
import { checkReportVelocityQuota } from "@/lib/security/rate-limit";
import { verifyTurnstileToken } from "@/lib/security/turnstile";
import { createClient } from "@/lib/supabase/server";
import {
  formatReportReason,
  reportPollSchema,
} from "@/lib/validators/moderation";

const pollIdParamSchema = z.uuid("Invalid poll ID.");

export async function POST(
  request: Request,
  context: { params: Promise<{ pollId: string }> }
) {
  const { pollId } = await context.params;
  const parsedParam = pollIdParamSchema.safeParse(pollId);
  if (!parsedParam.success) {
    return apiError(422, "INVALID_POLL_ID", "Invalid poll identifier.");
  }

  if (!hasSupabaseEnv()) {
    return apiError(
      503,
      "SERVICE_UNAVAILABLE",
      "Supabase environment is not configured."
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return apiError(
      401,
      "UNAUTHENTICATED",
      "Sign in with a verified account to report a poll."
    );
  }

  if (!user.email_confirmed_at) {
    return apiError(
      403,
      "EMAIL_NOT_VERIFIED",
      "Verify your email address before submitting a report."
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const rawBody =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : {};

  const parsed = reportPollSchema.safeParse({
    pollId: parsedParam.data,
    category: rawBody.category,
    reason: rawBody.reason,
    turnstileToken: rawBody.turnstileToken,
  });

  if (!parsed.success) {
    return apiError(
      422,
      "VALIDATION_ERROR",
      "Please fix the highlighted report fields.",
      mapZodFieldErrors(parsed.error)
    );
  }

  const turnstile = await verifyTurnstileToken(
    parsed.data.turnstileToken,
    extractClientIp(request.headers)
  );
  if (!turnstile.ok) {
    return apiError(
      400,
      "CAPTCHA_FAILED",
      "Human verification failed. Please complete the Turnstile check and try again."
    );
  }

  const quota = await checkReportVelocityQuota(supabase, user.id);
  if (!quota.allowed) {
    const retryAfter = String(quota.retryAfterSeconds ?? 1800);
    return apiError(
      429,
      "RATE_LIMITED",
      "Report rate limit reached (10 reports per hour). Please try again later.",
      undefined,
      { "Retry-After": retryAfter }
    );
  }

  const { data: targetPoll, error: pollLookupError } = await supabase
    .from("polls")
    .select("id, status")
    .eq("id", parsed.data.pollId)
    .in("status", ["open", "closed", "under_review"])
    .maybeSingle();

  if (pollLookupError || !targetPoll) {
    return apiError(
      404,
      "POLL_NOT_FOUND",
      "Poll not found or already removed."
    );
  }

  const storedReason = formatReportReason(
    parsed.data.category,
    parsed.data.reason
  );

  const { data: insertedReport, error: insertError } = await supabase
    .from("reports")
    .insert({
      poll_id: parsed.data.pollId,
      reporter_id: user.id,
      reason: storedReason,
      status: "open",
    })
    .select("id")
    .single();

  if (insertError) {
    if (insertError.code === "23505") {
      return apiError(
        409,
        "ALREADY_REPORTED",
        "You have already reported this poll."
      );
    }

    if (insertError.code === "42501") {
      return apiError(
        403,
        "USER_SUSPENDED",
        "Your account is not permitted to submit reports."
      );
    }

    logError("report_insert_failed", {
      pollId: parsed.data.pollId,
      code: insertError.code ?? "unknown",
    });
    return apiError(
      500,
      "REPORT_FAILED",
      "Unable to submit report right now. Please try again."
    );
  }

  return NextResponse.json(
    {
      status: "reported",
      reportId: insertedReport.id,
    },
    {
      status: 201,
      headers: NO_STORE_HEADERS,
    }
  );
}
