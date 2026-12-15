const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

let loggedDevBypassWarning = false;

type SiteverifyResponse = {
  success?: boolean;
  "error-codes"?: string[];
};

export interface TurnstileVerificationResult {
  ok: boolean;
  errorCode?: string;
}

export async function verifyTurnstileToken(
  token: string | undefined,
  remoteIp?: string | null
): Promise<TurnstileVerificationResult> {
  if (typeof window !== "undefined") {
    throw new Error("verifyTurnstileToken() must only be called on the server.");
  }

  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();

  if (!secret) {
    if (process.env.NODE_ENV !== "production") {
      if (!loggedDevBypassWarning) {
        loggedDevBypassWarning = true;
        console.warn(
          "[turnstile] TURNSTILE_SECRET_KEY is not set; bypassing Turnstile verification in non-production mode."
        );
      }
      return { ok: true };
    }

    return { ok: false, errorCode: "TURNSTILE_NOT_CONFIGURED" };
  }

  const trimmedToken = token?.trim();
  if (!trimmedToken) {
    return { ok: false, errorCode: "MISSING_INPUT_RESPONSE" };
  }

  const body = new URLSearchParams({
    secret,
    response: trimmedToken,
  });

  if (remoteIp && remoteIp.trim().length > 0) {
    body.set("remoteip", remoteIp.trim());
  }

  try {
    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      return { ok: false, errorCode: "SITEVERIFY_HTTP_ERROR" };
    }

    const payload = (await response.json()) as SiteverifyResponse;
    if (!payload.success) {
      return {
        ok: false,
        errorCode: payload["error-codes"]?.[0] ?? "VERIFICATION_FAILED",
      };
    }

    return { ok: true };
  } catch {
    return { ok: false, errorCode: "SITEVERIFY_UNAVAILABLE" };
  }
}
