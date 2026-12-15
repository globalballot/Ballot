// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { logError, logInfo, logWarn } from "@/lib/observability/logger";

describe("structured logger", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("strips sensitive keys recursively across nested objects and arrays", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    logError("vote_rpc_failed", {
      pollId: "11111111-1111-4111-8111-111111111111",
      code: "23505",
      optionIds: ["opt-secret-1"],
      email: "voter@example.com",
      turnstileToken: "cf-secret-token",
      authorization: "Bearer top-secret",
      nested: {
        cookie: "sb-auth=secret",
        ballot_id: "ballot-secret",
        passwordHash: "hash-secret",
        safeField: "kept-value",
      },
      items: [
        {
          secretValue: "do-not-log",
          status: "ok",
        },
      ],
    });

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const rawLine = errorSpy.mock.calls[0]?.[0] as string;
    expect(rawLine).not.toContain("\n");

    const parsed = JSON.parse(rawLine) as Record<string, unknown>;
    expect(parsed.level).toBe("error");
    expect(parsed.event).toBe("vote_rpc_failed");
    expect(typeof parsed.timestampUtc).toBe("string");
    expect(parsed.pollId).toBe("11111111-1111-4111-8111-111111111111");
    expect(parsed.code).toBe("23505");

    expect(rawLine).not.toContain("optionIds");
    expect(rawLine).not.toContain("opt-secret-1");
    expect(rawLine).not.toContain("voter@example.com");
    expect(rawLine).not.toContain("turnstileToken");
    expect(rawLine).not.toContain("cf-secret-token");
    expect(rawLine).not.toContain("authorization");
    expect(rawLine).not.toContain("Bearer top-secret");
    expect(rawLine).not.toContain("sb-auth=secret");
    expect(rawLine).not.toContain("ballot-secret");
    expect(rawLine).not.toContain("hash-secret");
    expect(rawLine).not.toContain("do-not-log");
    expect(rawLine).toContain("kept-value");
  });

  it("emits info and warn logs and prevents overwriting reserved envelope keys", () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    logInfo("poll_created", {
      level: "hacked",
      event: "hacked",
      timestampUtc: "1970",
      pollId: "abc",
    });
    logWarn("health_degraded", { retryCount: 2 });

    const infoPayload = JSON.parse(infoSpy.mock.calls[0]?.[0] as string);
    expect(infoPayload.level).toBe("info");
    expect(infoPayload.event).toBe("poll_created");
    expect(infoPayload.timestampUtc).not.toBe("1970");
    expect(infoPayload.pollId).toBe("abc");

    const warnPayload = JSON.parse(warnSpy.mock.calls[0]?.[0] as string);
    expect(warnPayload.level).toBe("warn");
    expect(warnPayload.event).toBe("health_degraded");
    expect(warnPayload.retryCount).toBe(2);
  });
});
