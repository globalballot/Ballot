import { z } from "zod";

const emptyToUndefined = (value: unknown) => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
};

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z
    .string({ error: "NEXT_PUBLIC_SUPABASE_URL is required." })
    .url("NEXT_PUBLIC_SUPABASE_URL must be a valid URL."),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z
    .string({ error: "NEXT_PUBLIC_SUPABASE_ANON_KEY is required." })
    .min(1, "NEXT_PUBLIC_SUPABASE_ANON_KEY cannot be empty."),
  NEXT_PUBLIC_APP_URL: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .url("NEXT_PUBLIC_APP_URL must be a valid URL.")
      .default("http://localhost:3000")
  ),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.preprocess(
    emptyToUndefined,
    z.string().optional()
  ),
});

const serverEnvSchema = publicEnvSchema.extend({
  TURNSTILE_SECRET_KEY: z.preprocess(
    emptyToUndefined,
    z.string().min(1).optional()
  ),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

export type EnvResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; missingKeys: string[] };

function readRawPublicEnv() {
  return {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
  };
}

function formatEnvError(issues: z.ZodIssue[], scope: "public" | "server"): {
  message: string;
  missingKeys: string[];
} {
  const missingKeys = Array.from(
    new Set(
      issues
        .map((issue) => issue.path[0])
        .filter((key): key is string => typeof key === "string")
    )
  );
  const details = issues
    .map((issue) => `- ${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("\n");

  return {
    missingKeys,
    message: [
      `Invalid or missing ${scope} environment configuration.`,
      "If running locally, copy .env.example to .env.local and fill in the required values:",
      details,
    ].join("\n"),
  };
}

export function tryGetPublicEnv(): EnvResult<PublicEnv> {
  const parsed = publicEnvSchema.safeParse(readRawPublicEnv());
  if (!parsed.success) {
    const formatted = formatEnvError(parsed.error.issues, "public");
    return {
      ok: false,
      error: formatted.message,
      missingKeys: formatted.missingKeys,
    };
  }
  return { ok: true, data: parsed.data };
}

export function getPublicEnv(): PublicEnv {
  const result = tryGetPublicEnv();
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.data;
}

export function hasSupabaseEnv(): boolean {
  return tryGetPublicEnv().ok;
}

export function getTurnstileSiteKey(): string | undefined {
  const raw = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  return raw && raw.trim().length > 0 ? raw.trim() : undefined;
}

export function tryGetServerEnv(): EnvResult<ServerEnv> {
  if (typeof window !== "undefined") {
    return {
      ok: false,
      error: "getServerEnv() must never be called in browser/client code.",
      missingKeys: [],
    };
  }

  const parsed = serverEnvSchema.safeParse({
    ...readRawPublicEnv(),
    TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
  });

  if (!parsed.success) {
    const formatted = formatEnvError(parsed.error.issues, "server");
    return {
      ok: false,
      error: formatted.message,
      missingKeys: formatted.missingKeys,
    };
  }

  return { ok: true, data: parsed.data };
}

export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must never be called in browser/client code.");
  }
  const result = tryGetServerEnv();
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.data;
}
