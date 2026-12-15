import { NextResponse } from "next/server";
import { hasSupabaseEnv } from "@/lib/config/env";
import {
  apiError,
  mapZodFieldErrors,
  NO_STORE_HEADERS,
} from "@/lib/http/api-errors";
import { extractClientIp } from "@/lib/security/geo";
import { logError } from "@/lib/observability/logger";
import { checkPollCreationQuota } from "@/lib/security/rate-limit";
import { verifyTurnstileToken } from "@/lib/security/turnstile";
import { createClient } from "@/lib/supabase/server";
import { createPollRequestSchema } from "@/lib/validators/poll";

function mapCreatePollRpcError(error: {
  message?: string;
  code?: string;
}) {
  const token = error.message?.trim() ?? "";

  if (token.includes("EMAIL_NOT_VERIFIED")) {
    return apiError(
      403,
      "EMAIL_NOT_VERIFIED",
      "Please verify your email address before creating a poll."
    );
  }
  if (token.includes("USER_SUSPENDED")) {
    return apiError(
      403,
      "USER_SUSPENDED",
      "Your account is suspended and cannot create polls."
    );
  }
  if (token.includes("UNAUTHENTICATED")) {
    return apiError(401, "UNAUTHENTICATED", "Authentication is required.");
  }

  const validationMap: Array<[string, string]> = [
    ["INVALID_QUESTION", "Question must be between 10 and 240 characters."],
    ["INVALID_DESCRIPTION", "Description must be 2000 characters or fewer."],
    ["INVALID_CATEGORY", "Selected category does not exist."],
    ["INVALID_OPTIONS_COUNT", "Polls require between 2 and 10 options."],
    ["INVALID_OPTION_LABEL", "Each option must be 1 to 120 characters."],
    ["DUPLICATE_OPTION_LABEL", "Poll options must be unique."],
    ["INVALID_MAX_CHOICES", "Invalid max choices for the selected poll type."],
    [
      "INVALID_CLOSING_TIME",
      "Closing time must be between 1 hour and 90 days in the future.",
    ],
  ];

  for (const [key, message] of validationMap) {
    if (token.includes(key)) {
      return apiError(422, key, message);
    }
  }

  if (error.code === "22023" || error.code === "23514") {
    return apiError(422, "VALIDATION_ERROR", "Poll parameters failed checks.");
  }

  return apiError(
    500,
    "POLL_CREATE_FAILED",
    "Unable to create poll right now. Please try again."
  );
}

export async function POST(request: Request) {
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
      "Sign in with a verified account to create a poll."
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = createPollRequestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      422,
      "VALIDATION_ERROR",
      "Please fix the highlighted fields.",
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

  const quota = await checkPollCreationQuota(supabase, user.id);
  if (!quota.allowed) {
    const retryAfter = String(quota.retryAfterSeconds ?? 3600);
    return apiError(
      429,
      "RATE_LIMITED",
      "Daily poll creation limit reached (5 polls per 24 hours). Please try again later.",
      undefined,
      { "Retry-After": retryAfter }
    );
  }

  const { data, error: rpcError } = await supabase.rpc(
    "create_poll_with_options",
    {
      p_category_id: parsed.data.categoryId,
      p_question: parsed.data.question,
      p_description: parsed.data.description ?? null,
      p_poll_type: parsed.data.pollType,
      p_max_choices: parsed.data.maxChoices,
      p_closes_at: parsed.data.closesAt,
      p_options: parsed.data.options,
    }
  );

  if (rpcError) {
    logError("poll_create_rpc_failed", {
      code: rpcError.code ?? "unknown",
    });
    return mapCreatePollRpcError(rpcError);
  }

  const created = Array.isArray(data) ? data[0] : data;
  if (!created?.poll_id || !created?.slug) {
    return apiError(
      500,
      "POLL_CREATE_FAILED",
      "Poll creation did not return a valid identifier."
    );
  }

  return NextResponse.json(
    {
      pollId: created.poll_id,
      slug: created.slug,
    },
    {
      status: 201,
      headers: NO_STORE_HEADERS,
    }
  );
}
