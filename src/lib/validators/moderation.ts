import { z } from "zod";

export const REPORT_CATEGORIES = [
  "spam",
  "harassment",
  "hate_speech",
  "illegal_content",
  "misleading_rules",
  "other",
] as const;

export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const reportPollSchema = z.object({
  pollId: z.uuid("Invalid poll ID."),
  category: z.enum(REPORT_CATEGORIES).optional(),
  reason: z
    .string()
    .trim()
    .min(5, "Report reason must be at least 5 characters.")
    .max(500, "Report reason must be 500 characters or fewer."),
  turnstileToken: z
    .string()
    .trim()
    .min(1, "Bot verification token is required."),
});

export function formatReportReason(
  category: ReportCategory | undefined,
  reason: string
): string {
  const trimmed = reason.trim();
  if (!category) {
    return trimmed.slice(0, 500);
  }
  const prefixed = `[${category}] ${trimmed}`;
  return prefixed.slice(0, 500);
}

export const moderationActionSchema = z
  .object({
    action: z.enum([
      "flag_under_review",
      "restore_poll",
      "remove_poll",
      "suspend_user",
      "unsuspend_user",
    ]),
    targetPollId: z.uuid("Invalid target poll ID.").optional(),
    targetUserId: z.uuid("Invalid target user ID.").optional(),
    notes: z
      .string()
      .trim()
      .min(3, "Moderation notes must be at least 3 characters.")
      .max(1000, "Moderation notes must be 1000 characters or fewer."),
    resolveReports: z.boolean().optional(),
  })
  .refine((data) => Boolean(data.targetPollId || data.targetUserId), {
    message: "Specify at least a target poll or a target user.",
    path: ["targetPollId"],
  });

export const dismissReportSchema = z.object({
  notes: z
    .string()
    .trim()
    .min(3, "Dismissal notes must be at least 3 characters.")
    .max(1000, "Dismissal notes must be 1000 characters or fewer."),
});

export type ReportPollInput = z.infer<typeof reportPollSchema>;
export type ModerationActionInput = z.infer<typeof moderationActionSchema>;
export type DismissReportInput = z.infer<typeof dismissReportSchema>;
