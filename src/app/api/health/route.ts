import { connection, NextResponse } from "next/server";
import { hasSupabaseEnv } from "@/lib/config/env";
import { logWarn } from "@/lib/observability/logger";
import { createClient } from "@/lib/supabase/server";

const HEALTH_DB_TIMEOUT_MS = 3000;
const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

export async function GET(request: Request) {
  await connection();

  const check = new URL(request.url).searchParams.get("check");
  if (check !== "db") {
    return NextResponse.json(
      {
        status: "ok",
        service: "ballot",
        timestampUtc: new Date().toISOString(),
      },
      {
        status: 200,
        headers: NO_STORE_HEADERS,
      }
    );
  }

  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      {
        status: "degraded",
        db: "unreachable",
        timestampUtc: new Date().toISOString(),
      },
      {
        status: 503,
        headers: NO_STORE_HEADERS,
      }
    );
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const supabase = await createClient();

    const dbProbe = supabase
      .from("categories")
      .select("id")
      .limit(1)
      .then(({ error }) =>
        error ? { ok: false as const, errorCode: error.code ?? "db_error" } : { ok: true as const }
      );

    const timeoutProbe = new Promise<{ ok: false; errorCode: string }>((resolve) => {
      timeoutId = setTimeout(
        () => resolve({ ok: false, errorCode: "timeout" }),
        HEALTH_DB_TIMEOUT_MS
      );
    });

    const result = await Promise.race([dbProbe, timeoutProbe]);

    if (!result.ok) {
      logWarn("health_db_unreachable", { errorCode: result.errorCode });
      return NextResponse.json(
        {
          status: "degraded",
          db: "unreachable",
          timestampUtc: new Date().toISOString(),
        },
        {
          status: 503,
          headers: NO_STORE_HEADERS,
        }
      );
    }

    return NextResponse.json(
      {
        status: "ok",
        db: "reachable",
        timestampUtc: new Date().toISOString(),
      },
      {
        status: 200,
        headers: NO_STORE_HEADERS,
      }
    );
  } catch {
    logWarn("health_db_probe_failed");
    return NextResponse.json(
      {
        status: "degraded",
        db: "unreachable",
        timestampUtc: new Date().toISOString(),
      },
      {
        status: 503,
        headers: NO_STORE_HEADERS,
      }
    );
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}
