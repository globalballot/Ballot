# Stage 5 Acceptance Tests & Security Verification — Ballot

This guide documents all automated verification suites for **Ballot** across static security hygiene, offline unit tests, Supabase PostgreSQL RLS/concurrency tests, Playwright E2E smoke checks, and Cloudflare Worker bundle size verification.

---

## 1. Static Security Hygiene & Build Checks (Offline)

Run before every commit:

```bash
npm run security:check
npm run typecheck
npm run lint
npm run build
```

What `npm run security:check` enforces across `src/`:
- Zero occurrences of `SUPABASE_SERVICE_ROLE_KEY` in `src/`.
- No `"use client"` component imports `src/lib/security/` or `src/lib/supabase/server`.
- No `dangerouslySetInnerHTML` usage.
- No vote route logging `optionIds` or `p_option_ids`.

---

## 2. Offline Unit & Component Regression Suite (Vitest)

Runs in `jsdom` / Node with zero network calls or Supabase credentials:

```bash
npm run test:unit
```

Covers:
- `tests/unit/validators.test.ts` — Zod boundary checks for `createPollSchema`, `castVoteSchema`, `reportPollSchema`, and `moderationActionSchema`.
- `tests/unit/security.test.ts` — `extractCountryCode()`, `verifyTurnstileToken()` (fail-closed in production, dev bypass, `siteverify` responses & timeouts), and `sanitizeNextPath()` open-redirect prevention.
- `tests/unit/local-time-display.test.tsx` — `LocalTimeDisplay` UTC ISO & invalid-date rendering without `RangeError`.
- `tests/unit/poll-results-view.test.tsx` — `PollResultsView` 0-ballot guard, tie-breaking sort, k-anonymity region list (`Other / Unclassified regions` last), and privacy/non-representativeness disclosures.

---

## 3. PostgreSQL RLS, Anonymity & Concurrency Suite (Supabase)

Requires a **test/staging Supabase project** with migrations `0001`–`0004` applied and `.env.local` (or exported env vars) containing `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`:

```bash
# Load env vars from .env.local if needed, then run:
npm run test:db
```

If required environment variables are absent, `npm run test:db` skips cleanly with exit code `0`.

Verifies all 8 invariants with ephemeral users and full `afterAll` cleanup:
1. Unverified email blocks poll creation & voting (`EMAIL_NOT_VERIFIED`).
2. 10 concurrent `cast_vote` calls produce exactly `1` recorded ballot and `9` `ALREADY_VOTED` errors.
3. `anon` and `voter` clients cannot read `ballots`, `ballot_choices`, or tallies on `open` polls.
4. Cross-user `voting_eligibility` isolation.
5. Privilege escalation (`users.role`) and poll tampering (`polls.question` / `closes_at`) blocked.
6. Non-moderator RPC lockout (`FORBIDDEN`) and moderator self-suspension block (`CANNOT_MODERATE_SELF`).
7. `under_review` lock stops voting (`POLL_CLOSED`) and records `moderation_actions` audit entries.
8. `close_expired_polls(50)` publishes option tallies and groups sub-threshold (`< 10`) countries under k-anonymity privacy rules.

---

## 4. Playwright E2E Smoke Suite

Install Chromium once locally:

```bash
npx playwright install chromium
```

Run against local dev server (auto-started) or a deployed URL:

```bash
# Local dev server:
npm run test:e2e

# Deployed staging / workers.dev URL:
PLAYWRIGHT_BASE_URL=https://ballot-app.<your-subdomain>.workers.dev npm run test:e2e
```

Covers `/api/health` headers (`nosniff`, `DENY`, `no-store`), `/` rendering with zero console/page errors, `/create` and `/admin/moderation` redirects to `/login?next=...`, unauthenticated `POST /api/polls` `401`, and sealed-results lock notice on open polls.

---

## 5. Cloudflare Bundle Size Verification (WSL / Linux / CI)

Run in WSL or Linux CI (`ubuntu-latest`):

```bash
npm run cf:build
npm run cf:size-check
```

### Interpreting `wrangler deploy --dry-run` Output
Wrangler prints a summary such as:
```text
Total Upload: X MiB / gzip: Y MiB
```
- **Free plan limit**: Cloudflare Workers Free plan enforces a **3 MiB compressed (`gzip`)** upload limit (and **64 MiB** uncompressed max across Worker plans).
- Keep the compressed Worker upload comfortably below **3 MiB** by avoiding heavy client/server UI libraries or charting SDKs.
