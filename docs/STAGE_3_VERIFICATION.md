# Stage 3 Verification Guide — Ballot

This guide explains how to configure `.env.local`, test Cloudflare Turnstile locally with official free dummy test keys, and verify Ballot's end-to-end poll creation, anonymous voting, and closed-results flow.

---

## 1. Local Environment Setup (`.env.local`)

Copy `.env.example` to `.env.local` in the project root:

```bash
cp .env.example .env.local
```

Fill in your free Supabase keys (from **Supabase Dashboard → Project Settings → API**) and optional Cloudflare Turnstile keys:

```env
NEXT_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-supabase-anon-key>
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Optional for dev: leave blank to use dev bypass mode,
# OR use Cloudflare's official dummy test keys below:
NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA

# Server-only (keep strictly out of client components):
SUPABASE_SERVICE_ROLE_KEY=<your-supabase-service-role-key>
```

### Official Cloudflare Turnstile Test Keys

| Purpose | Site Key (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`) | Secret Key (`TURNSTILE_SECRET_KEY`) |
| --- | --- | --- |
| Always passes (visible widget) | `1x00000000000000000000AA` | `1x0000000000000000000000000000000AA` |
| Always fails (negative test) | `2x00000000000000000000AB` | `2x0000000000000000000000000000000AA` |

> Leave both Turnstile keys blank in non-production to use Ballot's automatic `"dev-bypass-token"` mode. In production (`NODE_ENV === "production"`), missing `TURNSTILE_SECRET_KEY` fails closed.

---

## 2. Start Local Development Server

Make sure you have already applied all 3 migrations in `supabase/migrations/` (see `docs/STAGE_2_DB_SETUP.md`), then run:

```bash
npm run dev
```

---

## 3. Manual UI & API Verification Checklist

### A. Health Endpoint
```bash
curl -s http://localhost:3000/api/health
```
Expected: HTTP `200` with `{"status":"ok","timestampUtc":"..."}`.

### B. Unauthenticated API Guardrails
```bash
curl -i -X POST http://localhost:3000/api/polls \
  -H "Content-Type: application/json" \
  -d '{}'
```
Expected: HTTP `401` (`UNAUTHENTICATED`) with `Cache-Control: no-store`.

### C. Sign Up, Verify Email & Create Poll
1. Open `http://localhost:3000/signup` and create an account; click the confirmation link in your email.
2. Navigate to `http://localhost:3000/create`.
3. Fill out a question (10–240 chars), choose a category, add 2–4 unique options, select a closing preset (e.g., `24 hours`), confirm Turnstile passes, and submit.
4. Expected: Redirects to `/polls/<slug>`, showing the **"Results remain hidden until closure"** lock banner, local closing time + countdown, and voting controls.

### D. Cast Anonymous Ballot & Duplicate Prevention (`409`)
1. On `/polls/<slug>`, select an option and click **Submit Anonymous Ballot**.
2. Expected: `POST /api/polls/<pollId>/vote` returns HTTP `201` with `{"status":"recorded","pollId":"..."}` (no `ballot_id` and no tally counts), and the UI locks into `"Your anonymous ballot has been recorded."`
3. Reload the page: the ballot remains locked (`voting_eligibility` check), without revealing which option was chosen.
4. Replaying `POST /api/polls/<pollId>/vote` with a valid session cookie returns HTTP `409` (`ALREADY_VOTED`).

### E. Closed Results & K-Anonymity Country Breakdown
To test closed poll rendering locally on a test poll:
1. In Supabase SQL Editor, backdate `closes_at` on a test poll to `now() - interval '1 minute'` (or test after a poll expires naturally) and execute:
   ```sql
   SELECT public.close_expired_polls(50);
   ```
2. Visit `/polls/<slug>` and `/?status=closed`.
3. Expected:
   - `PollResultsView` displays total ballots, closed timestamp in local timezone, sorted progress bars (`role="progressbar"`), percentages to 1 decimal place, and region breakdown.
   - Countries with fewer than 10 ballots are pooled under `Other / Unclassified regions` (or suppressed if the pooled bucket is 1–9).
   - Opening the poll while `status = 'open'` never returns `poll_option_tallies` or `poll_country_tallies`.
