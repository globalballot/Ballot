# Ballot — Global Anonymous Voting Platform

## Brand & Identity
- **Product Name**: Ballot
- **Tagline**: Global anonymous voting. Results stay sealed until polls close.
- **Metadata Title Pattern**: `%s | Ballot` (Home: `Ballot — Global Anonymous Voting`)
- **Repository / Package Name**: `ballot`

## Product Invariants (Non-Negotiable)
1. **Access**: Worldwide public browsing; lightweight authenticated account required to create polls or vote.
2. **Anonymity (MVP)**: Public anonymity with strict privacy separation between voter eligibility records (`voting_eligibility`) and cast votes (`ballots`, `ballot_choices`). Never expose voter-to-ballot links in any API, view, or log. Cryptographic anonymity is deferred post-MVP.
3. **Hidden Results**: Poll results MUST remain unreadable until `closes_at` has passed AND poll status transitions to `closed`. Never return partial tallies or vote counts for active polls.
4. **Duplicate Prevention**: Enforce one vote per eligible account per poll via DB-level unique constraints, atomic PostgreSQL transactions, rate limiting, and Cloudflare Turnstile.
5. **Moderation**: All user-created polls support reporting and moderation actions (`reports`, `moderation_actions`).

## Technology Stack (Strict ₹0 Free Tier Only)
- **Framework**: Next.js (App Router, TypeScript) + Tailwind CSS
- **Database & Auth**: Supabase Free Tier (PostgreSQL, Auth, Row-Level Security, Edge Functions)
- **Hosting & Edge**: Cloudflare Workers/Pages via `@opennextjs/cloudflare` (DO NOT use deprecated `@cloudflare/next-on-pages`)
- **Validation**: `zod`
- **Anti-Bot**: Cloudflare Turnstile (Free tier)
- **Explicitly Deferred**: NestJS backend, Redis/Upstash paid tiers, multi-language i18n, public comments, cryptographic zero-knowledge proofs, paid observability/APM tools.

## Engineering Workflow Rules
- Build incrementally by stage. Never generate future-stage features unless explicitly prompted.
- Store all timestamps in UTC (`timestamptz`); convert to the user's local timezone strictly in client display components.
- Never hardcode secrets, service-role keys, or credentials. Keep `SUPABASE_SERVICE_ROLE_KEY` strictly server-side.
- After every coding task, run `npm run typecheck`, `npm run lint`, and `npm run build` and verify clean output before reporting completion.
