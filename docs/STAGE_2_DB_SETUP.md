# Stage 2 Database Setup Guide — Ballot (Supabase Free Tier)

This guide covers applying Ballot's PostgreSQL schema, Row-Level Security (RLS) policies, and atomic voting/closure functions to a **free Supabase project** (`₹0`).

---

## Migration Order

Always apply the migrations in strict numerical order:

1. `supabase/migrations/0001_initial_schema.sql` — Enums, 11 core tables, lean indexes, integrity triggers, deny-by-default RLS enablement, and 8 seeded global categories.
2. `supabase/migrations/0002_rls_policies.sql` — `is_moderator()` / `is_active_voter()` helpers, explicit table RLS policies, and privilege revocations protecting `ballots` and `ballot_choices`.
3. `supabase/migrations/0003_voting_engine.sql` — `SECURITY DEFINER` RPCs (`create_poll_with_options`, `cast_vote`, `close_poll_and_publish`, `close_expired_polls`).

---

## Option A: Apply via Supabase Dashboard (SQL Editor — Zero Local Tooling Needed)

1. Sign in to the [Supabase Dashboard](https://supabase.com/dashboard) and open your free project.
2. Navigate to **SQL Editor → New query**.
3. Copy the full contents of `supabase/migrations/0001_initial_schema.sql` and click **Run**. Confirm zero errors.
4. Open a fresh query tab, paste `supabase/migrations/0002_rls_policies.sql`, and click **Run**.
5. Open a fresh query tab, paste `supabase/migrations/0003_voting_engine.sql`, and click **Run**.

---

## Option B: Apply via Free Supabase CLI

> Uses `npx supabase` without installing paid services.

```bash
# 1. Authenticate CLI (opens browser)
npx supabase login

# 2. Link this repo to your Supabase project ref (Project Settings -> General -> Reference ID)
npx supabase link --project-ref <your-project-ref>

# 3. Push all 3 migrations in supabase/migrations/
npx supabase db push
```

---

## Verify Migration & RLS Security

Run this verification query in **Supabase SQL Editor**:

```sql
-- 1. Confirm RLS is enabled on all 11 public tables
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 2. Confirm 8 global categories were seeded
SELECT id, slug, name, sort_order
FROM public.categories
ORDER BY sort_order;
```

Expected check:
- Every table in `public` (`users`, `categories`, `polls`, `poll_options`, `voting_eligibility`, `ballots`, `ballot_choices`, `poll_option_tallies`, `poll_country_tallies`, `reports`, `moderation_actions`) reports `rowsecurity = true`.
- `categories` contains 8 rows (`global-affairs` through `everyday-life`).

---

## Promote Your Account to `'admin'` (Bootstrap)

Ballot's `prevent_user_privilege_escalation()` trigger blocks client/API updates to `role` and `is_suspended`. To promote your own account after signing up in `/signup`:

1. Sign up and confirm your email address in Ballot (so your row exists in `auth.users` and `public.users`).
2. Find your `id` in **Supabase Dashboard → Authentication → Users** (or query `auth.users` in SQL Editor).
3. Run the following in **Supabase Dashboard → SQL Editor** (runs as `postgres`, which the trigger permits when no client JWT is attached):

```sql
UPDATE public.users
SET role = 'admin',
    is_suspended = false
WHERE id = '<YOUR-AUTH-USER-UUID>';
```

4. Verify your promotion:

```sql
SELECT id, role, is_suspended, created_at
FROM public.users
WHERE id = '<YOUR-AUTH-USER-UUID>';
```

---

## Configure Local `.env.local`

Copy `.env.example` to `.env.local` and paste your Supabase project keys from **Project Settings → API**:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (strictly server-only; never expose in client code)
