import { NextResponse } from "next/server";
import { z } from "zod";
import {
  apiError,
  mapZodFieldErrors,
  NO_STORE_HEADERS,
} from "@/lib/http/api-errors";
import { logError } from "@/lib/observability/logger";
import { getModeratorAuthState } from "@/lib/security/admin-guard";
import { dismissReportSchema } from "@/lib/validators/moderation";

const reportIdParamSchema = z.uuid("Invalid report ID.");

export async function POST(
  request: Request,
  context: { params: Promise<{ reportId: string }> }
) {
  const { reportId } = await context.params;
  const parsedParam = reportIdParamSchema.safeParse(reportId);
  if (!parsedParam.success) {
    return apiError(422, "INVALID_REPORT_ID", "Invalid report identifier.");
  }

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

  const parsed = dismissReportSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      422,
      "VALIDATION_ERROR",
      "Provide dismissal notes (3–1000 characters).",
      mapZodFieldErrors(parsed.error)
    );
  }

  const { data, error: rpcError } = await authState.supabase.rpc(
    "dismiss_report",
    {
      p_report_id: parsedParam.data,
      p_notes: parsed.data.notes,
    }
  );

  if (rpcError) {
    const token = rpcError.message?.trim() ?? "";
    if (token.includes("FORBIDDEN")) {
      return apiError(403, "FORBIDDEN", "Moderator or admin role is required.");
    }
    if (token.includes("REPORT_NOT_FOUND") || rpcError.code === "P0002") {
      return apiError(404, "REPORT_NOT_FOUND", "Report not found.");
    }
    if (token.includes("INVALID_STATE")) {
      return apiError(
        409,
        "INVALID_STATE",
        "Only open reports can be dismissed."
      );
    }
    if (token.includes("INVALID_NOTES") || rpcError.code === "22023") {
      return apiError(
        422,
        "INVALID_NOTES",
        "Dismissal notes must be between 3 and 1000 characters."
      );
    }

    logError("report_dismiss_rpc_failed", {
      reportId: parsedParam.data,
      code: rpcError.code ?? "unknown",
    });
    return apiError(
      500,
      "DISMISS_FAILED",
      "Unable to dismiss report right now."
    );
  }

  return NextResponse.json(data, {
    status: 200,
    headers: NO_STORE_HEADERS,
  });
}
