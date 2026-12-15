# Stage 4 Cron Worker — `ballot-poll-closer`

Ballot uses an isolated, zero-dependency Cloudflare Worker under `workers/poll-closer/` to close expired polls every 5 minutes via `public.close_expired_polls(50)`.

---

## 1. Free-Tier Cost & Keep-Alive Budget
- **Schedule**: `*/5 * * * *` (every 5 minutes) = `12 × 24 × 30 ≈ 8,640` invocations/month.
- **Cloudflare Workers Free Limit**: `100,000` invocations/day (`3,000,000/month`) — well under `0.3%` of free capacity.
- **Database Size & Keep-Alive**: Zero Supabase SDK bundled (`fetch` directly to PostgREST RPC), and periodic RPC pings keep the Supabase free-tier database active so it does not auto-pause after 7 days of inactivity.

---

## 2. Configure Cloudflare Worker Secrets (Production)

Never place secrets inside `wrangler.jsonc`. Upload them encrypted via Wrangler:

```bash
npx wrangler secret put SUPABASE_URL --config workers/poll-closer/wrangler.jsonc
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY --config workers/poll-closer/wrangler.jsonc
# Optional (only needed if you want to trigger closure manually via POST):
npx wrangler secret put MANUAL_TRIGGER_SECRET --config workers/poll-closer/wrangler.jsonc
```

Deploy the Worker:

```bash
npm run worker:deploy
```

---

## 3. Local Smoke Testing

Create a temporary git-ignored `.dev.vars` inside `workers/poll-closer/.dev.vars` (note `.gitignore` ignores `.dev.vars`? Add `workers/poll-closer/.dev.vars` to `.gitignore` if creating locally, never commit secrets):

```env
SUPABASE_URL=https://<your-project-ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
MANUAL_TRIGGER_SECRET=local-dev-secret
```

Start the local Worker with scheduled triggers enabled:

```bash
npm run worker:dev
```

Trigger the cron handler locally:

```bash
curl "http://localhost:8787/__scheduled?cron=*/5+*+*+*+*"
```

Or test the manual POST endpoint:

```bash
curl -X POST http://localhost:8787/ \
  -H "Authorization: Bearer local-dev-secret"
```

Expected log/response summary (zero PII or keys):

```json
{
  "status": "ok",
  "closedCount": 0,
  "batches": 1,
  "executedAtUtc": "2026-12-15T10:00:00.000Z"
}
```
