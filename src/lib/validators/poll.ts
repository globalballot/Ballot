import { z } from "zod";

const ONE_HOUR_MS = 60 * 60 * 1000;
const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

export const pollSlugSchema = z
  .string()
  .trim()
  .min(1, "Poll identifier is required.")
  .max(120, "Poll identifier is too long.")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Invalid poll slug format.");

export const pollFilterSchema = z.object({
  status: z.enum(["all", "open", "closed"]).default("all"),
  category: z.string().trim().optional(),
});

const createPollShape = {
  question: z
    .string()
    .trim()
    .min(10, "Question must be at least 10 characters.")
    .max(240, "Question must be 240 characters or fewer."),
  description: z.preprocess(
    (value) => {
      if (typeof value !== "string") return value;
      const trimmed = value.trim();
      return trimmed === "" ? undefined : trimmed;
    },
    z
      .string()
      .max(2000, "Description must be 2000 characters or fewer.")
      .optional()
  ),
  categoryId: z.coerce
    .number()
    .int("Category ID must be a whole number.")
    .min(1, "Select a valid category.")
    .max(32767, "Invalid category."),
  pollType: z.enum(["single_choice", "multiple_choice"]),
  maxChoices: z.coerce
    .number()
    .int("Max choices must be a whole number.")
    .min(1, "At least 1 choice is required.")
    .max(10, "Maximum 10 choices allowed."),
  closesAt: z.iso.datetime({
    offset: true,
    message: "Closing time must be a valid ISO-8601 UTC timestamp.",
  }),
  options: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Option label cannot be empty.")
        .max(120, "Option label must be 120 characters or fewer.")
    )
    .min(2, "Provide at least 2 poll options.")
    .max(10, "Provide at most 10 poll options."),
};

type CreatePollBase = {
  pollType: "single_choice" | "multiple_choice";
  maxChoices: number;
  closesAt: string;
  options: string[];
};

function validateCreatePollRules(
  data: CreatePollBase,
  ctx: z.RefinementCtx
): void {
  const seen = new Set<string>();
  data.options.forEach((opt, idx) => {
    const normalized = opt.toLowerCase();
    if (seen.has(normalized)) {
      ctx.addIssue({
        code: "custom",
        message: "Poll options must be unique.",
        path: ["options", idx],
      });
    }
    seen.add(normalized);
  });

  if (data.pollType === "single_choice" && data.maxChoices !== 1) {
    ctx.addIssue({
      code: "custom",
      message: "Single-choice polls must allow exactly 1 choice.",
      path: ["maxChoices"],
    });
  }

  if (data.pollType === "multiple_choice") {
    if (data.maxChoices < 2) {
      ctx.addIssue({
        code: "custom",
        message: "Multiple-choice polls must allow at least 2 choices.",
        path: ["maxChoices"],
      });
    } else if (data.maxChoices > data.options.length) {
      ctx.addIssue({
        code: "custom",
        message: "Max choices cannot exceed the number of poll options.",
        path: ["maxChoices"],
      });
    }
  }

  const closesMs = Date.parse(data.closesAt);
  const nowMs = Date.now();
  if (Number.isNaN(closesMs)) {
    ctx.addIssue({
      code: "custom",
      message: "Closing time is invalid.",
      path: ["closesAt"],
    });
    return;
  }

  if (closesMs <= nowMs + ONE_HOUR_MS) {
    ctx.addIssue({
      code: "custom",
      message: "Closing time must be more than 1 hour in the future.",
      path: ["closesAt"],
    });
  } else if (closesMs > nowMs + NINETY_DAYS_MS) {
    ctx.addIssue({
      code: "custom",
      message: "Closing time cannot be more than 90 days in the future.",
      path: ["closesAt"],
    });
  }
}

export const createPollSchema = z
  .object(createPollShape)
  .superRefine(validateCreatePollRules);

export const createPollRequestSchema = z
  .object({
    ...createPollShape,
    turnstileToken: z
      .string()
      .trim()
      .min(1, "Bot verification token is required."),
  })
  .superRefine(validateCreatePollRules);

export const castVoteSchema = z.object({
  pollId: z.uuid("Invalid poll ID."),
  optionIds: z
    .array(z.uuid("Invalid option ID."))
    .min(1, "Select at least one option.")
    .max(10, "Too many options selected.")
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Duplicate options are not allowed."
    ),
  turnstileToken: z
    .string()
    .trim()
    .min(1, "Bot verification token is required."),
});

export type CreatePollInput = z.infer<typeof createPollSchema>;
export type CreatePollRequestInput = z.infer<typeof createPollRequestSchema>;
export type CastVoteInput = z.infer<typeof castVoteSchema>;
