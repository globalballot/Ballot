type LogLevel = "info" | "warn" | "error";

const SENSITIVE_KEY_PATTERN =
  /option|ballot|email|token|secret|password|authorization|cookie/i;

const MAX_SANITIZE_DEPTH = 6;

function sanitizeValue(
  value: unknown,
  seen: WeakSet<object>,
  depth: number
): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (depth >= MAX_SANITIZE_DEPTH) {
    return "[Truncated]";
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
    };
  }

  if (Array.isArray(value)) {
    if (seen.has(value)) return "[Circular]";
    seen.add(value);
    return value.map((item) => sanitizeValue(item, seen, depth + 1));
  }

  if (typeof value === "object") {
    if (seen.has(value)) return "[Circular]";
    seen.add(value);

    const sanitized: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(
      value as Record<string, unknown>
    )) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        continue;
      }
      sanitized[key] = sanitizeValue(entry, seen, depth + 1);
    }
    return sanitized;
  }

  return String(value);
}

function sanitizeMeta(
  meta?: Record<string, unknown>
): Record<string, unknown> {
  if (!meta) return {};
  const result = sanitizeValue(meta, new WeakSet<object>(), 0);
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    return {};
  }
  const clean = { ...(result as Record<string, unknown>) };
  delete clean.level;
  delete clean.event;
  delete clean.timestampUtc;
  return clean;
}

function emitLog(
  level: LogLevel,
  event: string,
  meta?: Record<string, unknown>
): void {
  if (typeof window !== "undefined") {
    throw new Error("Structured server logger must not run in browser code.");
  }

  const line = JSON.stringify({
    level,
    event,
    timestampUtc: new Date().toISOString(),
    ...sanitizeMeta(meta),
  });

  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
}

export function logInfo(event: string, meta?: Record<string, unknown>): void {
  emitLog("info", event, meta);
}

export function logWarn(event: string, meta?: Record<string, unknown>): void {
  emitLog("warn", event, meta);
}

export function logError(event: string, meta?: Record<string, unknown>): void {
  emitLog("error", event, meta);
}
