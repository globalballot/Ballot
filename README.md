# Ballot — Global Anonymous Voting Platform

> **Global anonymous voting. Results stay sealed until polls close.**

Ballot is a zero-cost (`₹0` free-tier) global polling platform built with Next.js App Router, TypeScript, Tailwind CSS, Supabase (PostgreSQL + Auth + RLS), and Cloudflare Workers (`@opennextjs/cloudflare` + Turnstile).

---

## Core Architectural Invariants

1. **Worldwide Public Access**: Anyone can browse open and closed polls; a lightweight email-verified account is required to create polls or cast ballots.
2. **Publicly Anonymous Ballots (MVP)**: Voter eligibility (`public.voting_eligibility`) is strictly separated from cast votes (`public.ballots` + `public.ballot_choices`). `ballots` has no `user_id` column, rounds timestamps into 15-minute `cast_bucket`s, and is revoked from `anon` and `authenticated` roles.
3. **Results Sealed Until Closure**: Active poll tallies are unreadable while `status <> 'closed'`. Only after `closes_at` passes and the `ballot-poll-closer` Cron Worker executes `close_expired_polls()` do option and k-anonymous (`>= 10` threshold) country tallies publish.
4. **Duplicate Prevention**: One vote per eligible account per poll enforced by `UNIQUE (poll_id, user_id)`, atomic PostgreSQL transactions (`cast_vote()`), per-user rate quotas, and Cloudflare Turnstile.
5. **Community Moderation**: Verified users can report polls (`POST /api/polls/[pollId]/report`); moderators triage queues and log immutable actions at `/admin/moderation` via `apply_moderation_action()` and `dismiss_report()`.

---

## Local Development Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure local environment variables
cp .env.example .env.local
# Populate NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
# and optional Turnstile keys (see docs/STAGE_3_VERIFICATION.md).

# 3. Apply SQL migrations 0001 -> 0004 in Supabase (see docs/STAGE_2_DB_SETUP.md)

# 4. Start Next.js development server
npm run dev
```

---

## Verification, Testing & Deployment Commands

```bash
# Static security hygiene, types, lint, and production build
npm run security:check
npm run typecheck
npm run lint
npm run build

# Offline Vitest unit & regression suite
npm run test:unit

# Supabase PostgreSQL RLS & concurrency suite (requires .env.local credentials)
npm run test:db

# Playwright E2E smoke suite (requires: npx playwright install chromium)
npm run test:e2e

# Cloudflare Workers (run inside WSL or Linux CI)
npm run cf:build
npm run cf:size-check
npm run worker:dev
```

---

## Documentation Index

- [Stage 1 Notes — Versions & Free-Tier Limits](docs/STAGE_1_NOTES.md)
- [Stage 2 Database Setup & Admin Bootstrap](docs/STAGE_2_DB_SETUP.md)
- [Stage 3 Verification & Turnstile Test Keys](docs/STAGE_3_VERIFICATION.md)
- [Stage 4 Cron Worker (`ballot-poll-closer`)](docs/STAGE_4_CRON_WORKER.md)
- [Stage 5 Acceptance Tests & Security Hygiene](docs/STAGE_5_ACCEPTANCE_TESTS.md)
- [Stage 6 Cloudflare Deployment Pipeline](docs/STAGE_6_CLOUDFLARE_DEPLOY.md)
- [Stage 6 Encrypted Backup & Restore Drill](docs/STAGE_6_BACKUP_RECOVERY.md)
- [Stage 6 Production Launch Runbook](docs/STAGE_6_PRODUCTION_RUNBOOK.md)
- [Privacy-Preserving KPI Dashboard SQL](supabase/queries/kpi_dashboard.sql)
