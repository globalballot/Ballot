import { NextResponse } from "next/server";
import {
  apiError,
  mapZodFieldErrors,
  NO_STORE_HEADERS,
} from "@/lib/http/api-errors";
import { logError } from "@/lib/observability/logger";
import { getModeratorAuthState } from "@/lib/security/admin-guard";
import { moderationActionSchema } from "@/lib/validators/moderation";

function mapModerationRpcError(error: { message?: string; code?: string }) {
  const token = error.message?.trim() ?? "";

  if (token.includes("FORBIDDEN")) {
    return apiError(403, "FORBIDDEN", "Moderator or admin role is required.");
  }
  if (token.includes("CANNOT_MODERATE_SELF")) {
    return apiError(
      403,
      "CANNOT_MODERATE_SELF",
      "You cannot suspend or unsuspend your own account."
    );
  }
  if (token.includes("CANNOT_MODERATE_ADMIN")) {
    return apiError(
      403,
      "CANNOT_MODERATE_ADMIN",
      "Only administrators can moderate administrator accounts."
    );
  }
  if (token.includes("POLL_NOT_FOUND")) {
    return apiError(404, "POLL_NOT_FOUND", "Target poll was not found.");
  }
  if (token.includes("USER_NOT_FOUND")) {
    return apiError(404, "USER_NOT_FOUND", "Target user was not found.");
  }
  if (token.includes("INVALID_STATE")) {
    return apiError(
      409,
      "INVALID_STATE",
      "This action is not valid for the poll's current status."
    );
  }
  if (
    token.includes("INVALID_NOTES") ||
    token.includes("INVALID_TARGET") ||
    token.includes("INVALID_ACTION") ||
    error.code === "22023"
  ) {
    return apiError(
      422,
      "VALIDATION_ERROR",
      "Moderation action parameters or audit notes are invalid."
    );
  }

  return apiError(
    500,
    "MODERATION_ACTION_FAILED",
    "Unable to apply moderation action right now."
  );
}

export async function POST(request: Request) {
  const authState = await getModeratorAuthState();
  if (authState.status === "unauthenticated") {
    return apiError(401, "UNAUTHENTICATED", "Authentication is required.");
  }
  if (authState.status === "forbidden") {
    return apiError(403, "FORBIDDEN", "Moderator or admin role is required.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = moderationActionSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      422,
      "VALIDATION_ERROR",
      "Please fix the highlighted moderation fields.",
      mapZodFieldErrors(parsed.error)
    );
  }

  const { data, error: rpcError } = await authState.supabase.rpc(
    "apply_moderation_action",
    {
      p_action: parsed.data.action,
      p_notes: parsed.data.notes,
      p_target_poll_id: parsed.data.targetPollId ?? null,
      p_target_user_id: parsed.data.targetUserId ?? null,
      p_resolve_reports: parsed.data.resolveReports ?? true,
    }
  );

  if (rpcError) {
    logError("moderation_action_rpc_failed", {
      action: parsed.data.action,
      code: rpcError.code ?? "unknown",
    });
    return mapModerationRpcError(rpcError);
  }

  return NextResponse.json(data, {
    status: 200,
    headers: NO_STORE_HEADERS,
  });
}
