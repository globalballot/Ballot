import { NextResponse } from "next/server";
import { z } from "zod";
import { hasSupabaseEnv } from "@/lib/config/env";
import { createClient } from "@/lib/supabase/server";
import { sanitizeNextPath } from "@/lib/validators/auth";

const callbackQuerySchema = z.object({
  code: z.string().min(1).optional(),
  next: z.string().optional(),
});

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const parsedQuery = callbackQuerySchema.safeParse({
    code: requestUrl.searchParams.get("code") ?? undefined,
    next: requestUrl.searchParams.get("next") ?? undefined,
  });

  const safeNext = sanitizeNextPath(
    parsedQuery.success ? parsedQuery.data.next : undefined,
    "/"
  );

  if (!hasSupabaseEnv()) {
    const fallbackUrl = new URL("/login", requestUrl.origin);
    fallbackUrl.searchParams.set("error", "supabase_not_configured");
    return NextResponse.redirect(fallbackUrl, {
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  const code = parsedQuery.success ? parsedQuery.data.code : undefined;
  if (!code) {
    const errorUrl = new URL("/login", requestUrl.origin);
    errorUrl.searchParams.set("error", "missing_auth_code");
    return NextResponse.redirect(errorUrl, {
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    const errorUrl = new URL("/login", requestUrl.origin);
    errorUrl.searchParams.set("error", "auth_callback_failed");
    return NextResponse.redirect(errorUrl, {
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  const destinationUrl = new URL(safeNext, requestUrl.origin);
  return NextResponse.redirect(destinationUrl, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
