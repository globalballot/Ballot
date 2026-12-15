import type { SupabaseClient, User } from "@supabase/supabase-js";
import { hasSupabaseEnv } from "@/lib/config/env";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

export type ModeratorContext = {
  supabase: SupabaseClient<Database>;
  user: User;
  role: "moderator" | "admin";
};

export type ModeratorAuthState =
  | { status: "unauthenticated" }
  | { status: "forbidden"; user: User }
  | ({ status: "authorized" } & ModeratorContext);

export async function getModeratorAuthState(): Promise<ModeratorAuthState> {
  if (typeof window !== "undefined") {
    throw new Error("getModeratorAuthState() must only be called on the server.");
  }

  if (!hasSupabaseEnv()) {
    return { status: "unauthenticated" };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { status: "unauthenticated" };
  }

  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select("role, is_suspended")
    .eq("id", user.id)
    .maybeSingle();

  if (
    profileError ||
    !profile ||
    profile.is_suspended ||
    (profile.role !== "moderator" && profile.role !== "admin")
  ) {
    return { status: "forbidden", user };
  }

  return {
    status: "authorized",
    supabase,
    user,
    role: profile.role,
  };
}

export async function requireModerator(): Promise<ModeratorContext | null> {
  const state = await getModeratorAuthState();
  if (state.status !== "authorized") {
    return null;
  }

  return {
    supabase: state.supabase,
    user: state.user,
    role: state.role,
  };
}
