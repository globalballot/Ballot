---
trigger: model_decision
description: "Apply whenever creating or modifying Supabase clients, authentication, SQL migrations, RLS policies, or database queries."
---
# Supabase Security & Privacy Rules
1. Use `@supabase/ssr` for Next.js App Router cookie-based session handling across Server Components, Client Components, and Route Handlers.
2. Never import or expose `SUPABASE_SERVICE_ROLE_KEY` in client components (`"use client"`) or `NEXT_PUBLIC_*` environment variables.
3. Every PostgreSQL table MUST enable Row-Level Security (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`) with explicit deny-by-default policies.
4. Never query `ballots` or `ballot_choices` directly from client components for active polls; aggregate reads are permitted only after `status = 'closed'`.
5. Use `supabase.auth.getUser()` (never trust `getSession()` alone) on the server when verifying authentication for protected routes or mutations.
