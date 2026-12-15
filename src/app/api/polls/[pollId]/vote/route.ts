import { NextResponse } from "next/server";
import { z } from "zod";
import { hasSupabaseEnv } from "@/lib/config/env";
import {
  apiError,
  mapZodFieldErrors,
  NO_STORE_HEADERS,
} from "@/lib/http/api-errors";
import { extractClientIp, extractCountryCode } from "@/lib/security/geo";
import { logError } from "@/lib/observability/logger";
import { checkVoteVelocityQuota } from "@/lib/security/rate-limit";
import { verifyTurnstileToken } from "@/lib/security/turnstile";
import { createClient } from "@/lib/supabase/server";
import { castVoteSchema } from "@/lib/validators/poll";

const pollIdParamSchema = z.uuid("Invalid poll ID.");

function mapCastVoteRpcError(error: { message?: string; code?: string }) {
  const token = error.message?.trim() ?? "";

  if (token.includes("ALREADY_VOTED") || error.code === "23505") {
    return apiError(
      409,
      "ALREADY_VOTED",
      "An anonymous ballot has already been recorded for your account on this poll."
    );
  }
  if (token.includes("POLL_CLOSED")) {
    return apiError(
      410,
      "POLL_CLOSED",
      "This poll is closed or paused and is no longer accepting ballots."
    );
  }
  if (token.includes("POLL_NOT_FOUND") || error.code === "P0002") {
    return apiError(404, "POLL_NOT_FOUND", "Poll not found.");
  }
  if (token.includes("EMAIL_NOT_VERIFIED")) {
    return apiError(
      403,
      "EMAIL_NOT_VERIFIED",
      "Verify your email address before casting a vote."
    );
  }
  if (token.includes("USER_SUSPENDED")) {
    return apiError(
      403,
      "USER_SUSPENDED",
      "Your account is suspended and cannot cast votes."
    );
  }
  if (token.includes("UNAUTHENTICATED")) {
    return apiError(401, "UNAUTHENTICATED", "Authentication is required.");
  }
  if (token.includes("INVALID_OPTION") || error.code === "22023") {
    return apiError(
      422,
      "INVALID_OPTION",
      "Selected option(s) are invalid for this poll."
    );
  }

  return apiError(
    500,
    "VOTE_FAILED",
    "Unable to record your ballot right now. Please try again."
  );
}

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
      "Sign in with a verified account to cast your anonymous ballot."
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

  // Ignore any client-supplied country field; derive strictly from trusted headers
  const parsed = castVoteSchema.safeParse({
    pollId: parsedParam.data,
    optionIds: rawBody.optionIds,
    turnstileToken: rawBody.turnstileToken,
  });

  if (!parsed.success) {
    return apiError(
      422,
      "VALIDATION_ERROR",
      "Invalid ballot submission.",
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

  const quota = await checkVoteVelocityQuota(supabase, user.id);
  if (!quota.allowed) {
    const retryAfter = String(quota.retryAfterSeconds ?? 600);
    return apiError(
      429,
      "RATE_LIMITED",
      "Voting rate limit reached (30 ballots per hour). Please wait before voting again.",
      undefined,
      { "Retry-After": retryAfter }
    );
  }

  const countryCode = extractCountryCode(request.headers);

  const { error: rpcError } = await supabase.rpc("cast_vote", {
    p_poll_id: parsed.data.pollId,
    p_option_ids: parsed.data.optionIds,
    p_country_code: countryCode,
  });

  if (rpcError) {
    logError("cast_vote_rpc_failed", {
      pollId: parsed.data.pollId,
      code: rpcError.code ?? "unknown",
    });
    return mapCastVoteRpcError(rpcError);
  }

  return NextResponse.json(
    {
      status: "recorded",
      pollId: parsed.data.pollId,
    },
    {
      status: 201,
      headers: NO_STORE_HEADERS,
    }
  );
}
