"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getPublicEnv, tryGetPublicEnv } from "@/lib/config/env";
import type { Database } from "@/types/database";

export function createClient(): SupabaseClient<Database> {
  const env = getPublicEnv();
  return createBrowserClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function tryCreateClient():
  | { ok: true; client: SupabaseClient<Database> }
  | { ok: false; error: string } {
  const envResult = tryGetPublicEnv();
  if (!envResult.ok) {
    return { ok: false, error: envResult.error };
  }

  return {
    ok: true,
    client: createBrowserClient<Database>(
      envResult.data.NEXT_PUBLIC_SUPABASE_URL,
      envResult.data.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ),
  };
}
