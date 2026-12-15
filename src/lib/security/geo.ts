const ISO_COUNTRY_REGEX = /^[A-Z]{2}$/;
const EXCLUDED_CF_CODES = new Set(["XX", "T1"]);

export function extractCountryCode(headers: Headers): string {
  if (typeof window !== "undefined") {
    throw new Error("extractCountryCode() must only be called on the server.");
  }

  const raw = headers.get("cf-ipcountry")?.trim().toUpperCase();
  if (!raw || !ISO_COUNTRY_REGEX.test(raw) || EXCLUDED_CF_CODES.has(raw)) {
    return "XX";
  }

  return raw;
}

export function extractClientIp(headers: Headers): string | null {
  if (typeof window !== "undefined") {
    throw new Error("extractClientIp() must only be called on the server.");
  }

  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) {
    return cfIp;
  }

  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor.split(",")[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }

  return null;
}
