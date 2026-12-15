interface Env {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  MANUAL_TRIGGER_SECRET?: string;
}

interface ScheduledController {
  scheduledTime: number;
  cron: string;
  noRetry?: () => void;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?: () => void;
}

const BATCH_LIMIT = 50;
const MAX_BATCHES = 5;
const REQUEST_TIMEOUT_MS = 10_000;

async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);

  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);

  let diff = a.length ^ b.length;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }

  return diff === 0;
}

async function runCloseExpiredPolls(env: Env): Promise<{
  closedCount: number;
  batches: number;
  executedAtUtc: string;
}> {
  const supabaseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY Worker secret."
    );
  }

  const rpcEndpoint = `${supabaseUrl}/rest/v1/rpc/close_expired_polls`;
  let closedCount = 0;
  let batches = 0;

  for (let i = 0; i < MAX_BATCHES; i++) {
    const response = await fetch(rpcEndpoint, {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_batch_limit: BATCH_LIMIT }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`PostgREST RPC returned HTTP ${response.status}.`);
    }

    const result: unknown = await response.json();
    const batchClosed =
      typeof result === "number" && Number.isFinite(result) ? result : 0;

    closedCount += batchClosed;
    batches += 1;

    if (batchClosed < BATCH_LIMIT) {
      break;
    }
  }

  const summary = {
    closedCount,
    batches,
    executedAtUtc: new Date().toISOString(),
  };

  console.log(JSON.stringify(summary));
  return summary;
}

const worker = {
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext
  ): Promise<void> {
    ctx.waitUntil(runCloseExpiredPolls(env));
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== "POST") {
      return new Response(
        JSON.stringify({ error: "Method Not Allowed" }),
        {
          status: 405,
          headers: {
            Allow: "POST",
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
          },
        }
      );
    }

    const expectedSecret = env.MANUAL_TRIGGER_SECRET?.trim();
    const authHeader = request.headers.get("Authorization") ?? "";
    const providedSecret = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";

    if (
      !expectedSecret ||
      !providedSecret ||
      !(await timingSafeEqual(providedSecret, expectedSecret))
    ) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      });
    }

    try {
      const summary = await runCloseExpiredPolls(env);
      return new Response(JSON.stringify({ status: "ok", ...summary }), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Poll closure failed.";
      return new Response(
        JSON.stringify({ status: "error", message }),
        {
          status: 500,
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
          },
        }
      );
    }
  },
};

export default worker;
