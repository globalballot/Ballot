import { describe, expect, it } from "vitest";
import {
  moderationActionSchema,
  reportPollSchema,
} from "@/lib/validators/moderation";
import { castVoteSchema, createPollSchema } from "@/lib/validators/poll";

const VALID_POLL_ID = "11111111-1111-4111-8111-111111111111";
const VALID_OPT_1 = "22222222-2222-4222-8222-222222222221";
const VALID_OPT_2 = "22222222-2222-4222-8222-222222222222";
const VALID_USER_ID = "33333333-3333-4333-8333-333333333333";

function futureIso(offsetMs: number): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

describe("createPollSchema", () => {
  const validClosing = () => futureIso(2 * 60 * 60 * 1000);

  it("accepts boundary question lengths of 10 and 240 chars and rejects 9 and 241", () => {
    const base = {
      categoryId: 1,
      pollType: "single_choice" as const,
      maxChoices: 1,
      closesAt: validClosing(),
      options: ["Yes", "No"],
    };

    expect(
      createPollSchema.safeParse({ ...base, question: "a".repeat(9) }).success
    ).toBe(false);
    expect(
      createPollSchema.safeParse({ ...base, question: "a".repeat(10) }).success
    ).toBe(true);
    expect(
      createPollSchema.safeParse({ ...base, question: "a".repeat(240) }).success
    ).toBe(true);
    expect(
      createPollSchema.safeParse({ ...base, question: "a".repeat(241) }).success
    ).toBe(false);
  });

  it("enforces closing window between > +1 hour and <= +90 days", () => {
    const base = {
      question: "Valid poll question for testing?",
      categoryId: 1,
      pollType: "single_choice" as const,
      maxChoices: 1,
      options: ["Option A", "Option B"],
    };

    // Under 1 hour (30 minutes)
    expect(
      createPollSchema.safeParse({
        ...base,
        closesAt: futureIso(30 * 60 * 1000),
      }).success
    ).toBe(false);

    // Over 90 days (91 days)
    expect(
      createPollSchema.safeParse({
        ...base,
        closesAt: futureIso(91 * 24 * 60 * 60 * 1000),
      }).success
    ).toBe(false);

    // Valid (24 hours)
    expect(
      createPollSchema.safeParse({
        ...base,
        closesAt: futureIso(24 * 60 * 60 * 1000),
      }).success
    ).toBe(true);
  });

  it("rejects duplicate case-insensitive option labels and invalid option counts", () => {
    const base = {
      question: "Valid poll question for testing?",
      categoryId: 1,
      pollType: "single_choice" as const,
      maxChoices: 1,
      closesAt: validClosing(),
    };

    expect(
      createPollSchema.safeParse({
        ...base,
        options: ["Open Source", "open source"],
      }).success
    ).toBe(false);

    expect(
      createPollSchema.safeParse({
        ...base,
        options: ["Only One"],
      }).success
    ).toBe(false);
  });

  it("enforces single_choice vs multiple_choice maxChoices rules", () => {
    const base = {
      question: "Valid poll question for testing?",
      categoryId: 1,
      closesAt: validClosing(),
      options: ["One", "Two", "Three"],
    };

    expect(
      createPollSchema.safeParse({
        ...base,
        pollType: "single_choice",
        maxChoices: 2,
      }).success
    ).toBe(false);

    expect(
      createPollSchema.safeParse({
        ...base,
        pollType: "multiple_choice",
        maxChoices: 1,
      }).success
    ).toBe(false);

    expect(
      createPollSchema.safeParse({
        ...base,
        pollType: "multiple_choice",
        maxChoices: 4, // > options.length (3)
      }).success
    ).toBe(false);

    expect(
      createPollSchema.safeParse({
        ...base,
        pollType: "multiple_choice",
        maxChoices: 2,
      }).success
    ).toBe(true);
  });
});

describe("castVoteSchema", () => {
  it("validates UUIDs, non-empty unique options, and Turnstile token", () => {
    expect(
      castVoteSchema.safeParse({
        pollId: VALID_POLL_ID,
        optionIds: [VALID_OPT_1, VALID_OPT_2],
        turnstileToken: "token-123",
      }).success
    ).toBe(true);

    expect(
      castVoteSchema.safeParse({
        pollId: "not-a-uuid",
        optionIds: [VALID_OPT_1],
        turnstileToken: "token-123",
      }).success
    ).toBe(false);

    expect(
      castVoteSchema.safeParse({
        pollId: VALID_POLL_ID,
        optionIds: [VALID_OPT_1, VALID_OPT_1],
        turnstileToken: "token-123",
      }).success
    ).toBe(false);

    expect(
      castVoteSchema.safeParse({
        pollId: VALID_POLL_ID,
        optionIds: [],
        turnstileToken: "token-123",
      }).success
    ).toBe(false);
  });
});

describe("reportPollSchema & moderationActionSchema", () => {
  it("validates reportPollSchema bounds and UUIDs", () => {
    expect(
      reportPollSchema.safeParse({
        pollId: VALID_POLL_ID,
        category: "spam",
        reason: "1234",
        turnstileToken: "tok",
      }).success
    ).toBe(false);

    expect(
      reportPollSchema.safeParse({
        pollId: VALID_POLL_ID,
        category: "spam",
        reason: "Repeated commercial spam link",
        turnstileToken: "tok",
      }).success
    ).toBe(true);
  });

  it("requires at least targetPollId or targetUserId and valid audit notes", () => {
    expect(
      moderationActionSchema.safeParse({
        action: "remove_poll",
        notes: "Valid audit note",
      }).success
    ).toBe(false);

    expect(
      moderationActionSchema.safeParse({
        action: "remove_poll",
        targetPollId: VALID_POLL_ID,
        notes: "ok",
      }).success
    ).toBe(false);

    expect(
      moderationActionSchema.safeParse({
        action: "suspend_user",
        targetUserId: VALID_USER_ID,
        notes: "Confirmed automated spam account",
      }).success
    ).toBe(true);
  });
});
