// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { extractCountryCode } from "@/lib/security/geo";
import { verifyTurnstileToken } from "@/lib/security/turnstile";
import { sanitizeNextPath } from "@/lib/validators/auth";

describe("extractCountryCode", () => {
  it("accepts valid 2-letter ISO codes and normalizes case", () => {
    expect(extractCountryCode(new Headers({ "cf-ipcountry": "in" }))).toBe(
      "IN"
    );
    expect(extractCountryCode(new Headers({ "cf-ipcountry": "US" }))).toBe(
      "US"
    );
  });

  it("rejects XX, T1, missing headers, numbers, and spoofed strings", () => {
    expect(extractCountryCode(new Headers({ "cf-ipcountry": "XX" }))).toBe(
      "XX"
    );
    expect(extractCountryCode(new Headers({ "cf-ipcountry": "T1" }))).toBe(
      "XX"
    );
    expect(extractCountryCode(new Headers({ "cf-ipcountry": "123" }))).toBe(
      "XX"
    );
    expect(extractCountryCode(new Headers())).toBe("XX");
    expect(
      extractCountryCode(new Headers({ "cf-ipcountry": "US; DROP TABLE" }))
    ).toBe("XX");
  });
});

describe("verifyTurnstileToken", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("fails closed in production when TURNSTILE_SECRET_KEY is missing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");

    const result = await verifyTurnstileToken("any-token", "1.2.3.4");
    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe("TURNSTILE_NOT_CONFIGURED");
  });

  it("allows dev bypass when non-production and TURNSTILE_SECRET_KEY is unset", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await verifyTurnstileToken("dev-bypass-token");
    expect(result.ok).toBe(true);
  });

  it("returns ok=true on valid Cloudflare siteverify response", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "test-secret");

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await verifyTurnstileToken("valid-token", "203.0.113.10");
    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify"
    );
  });

  it("returns ok=false on invalid siteverify response or timeout", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "test-secret");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            success: false,
            "error-codes": ["invalid-input-response"],
          }),
          { status: 200 }
        )
      )
    );

    const invalidResult = await verifyTurnstileToken("bad-token");
    expect(invalidResult).toEqual({
      ok: false,
      errorCode: "invalid-input-response",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new DOMException("Timed out", "TimeoutError"))
    );

    const timeoutResult = await verifyTurnstileToken("slow-token");
    expect(timeoutResult).toEqual({
      ok: false,
      errorCode: "SITEVERIFY_UNAVAILABLE",
    });
  });
});

describe("sanitizeNextPath", () => {
  it("blocks external, protocol-relative, backslash, and script URLs", () => {
    expect(sanitizeNextPath("//evil.com")).toBe("/");
    expect(sanitizeNextPath("https://evil.com/phish")).toBe("/");
    expect(sanitizeNextPath("javascript:alert(1)")).toBe("/");
    expect(sanitizeNextPath("/\\evil.com")).toBe("/");
    expect(sanitizeNextPath("")).toBe("/");
    expect(sanitizeNextPath(null)).toBe("/");
  });

  it("allows internal relative routes and query parameters", () => {
    expect(sanitizeNextPath("/polls/test-slug")).toBe("/polls/test-slug");
    expect(sanitizeNextPath("/create?step=1")).toBe("/create?step=1");
  });
});
