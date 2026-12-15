# Stage 6 Production Launch Runbook — Ballot (₹0 Free Tier)

Use these 5 checklists to promote Ballot from staging to public production without violating ₹0 limits or anonymity invariants.

---

## A. Supabase Auth Production Hardening

1. **Configure Redirect & Site URLs**:
   - In **Supabase Dashboard → Authentication → URL Configuration**:
     - Set **Site URL** to `https://ballot-app.<your-subdomain>.workers.dev` (or your custom domain).
     - Add `https://ballot-app.<your-subdomain>.workers.dev/auth/callback` to **Redirect URLs**.
2. **Enforce Email Verification**:
   - In **Authentication → Providers → Email**, confirm **Confirm email** is **ON** so unverified accounts cannot satisfy `email_confirmed_at IS NOT NULL` in `create_poll_with_options()` or `cast_vote()`.
3. **Fix Built-In SMTP Limits (Critical Before Public Launch)**:
   - Supabase's default built-in email service is capped at **2 emails/hour** and restricted to **organization team members only** — public signups fail with `"Email address not authorized"` until you configure a custom sender.
   - **Zero-cost fix** (no credit card required):
     1. Create a free transactional SMTP account (e.g., **Brevo** free tier: 300 emails/day, no card required) and verify your sender address/domain.
     2. In **Supabase Dashboard → Project Settings → Authentication → SMTP Settings**, enable **Custom SMTP** and enter your SMTP host, port (`587`), username, and SMTP key (or wire a Supabase **Send Email Auth Hook** Edge Function).
     3. In **Authentication → Rate Limits**, raise **Email Sent** (e.g., `30–60` emails/hour) so public signups and magic links do not throttle immediately.

---

## B. Cloudflare Turnstile Live Cutover

1. Open **Cloudflare Dashboard → Turnstile → Add widget**.
2. Choose **Managed** mode, add your production hostname (`ballot-app.<your-subdomain>.workers.dev`), and copy the live **Site Key** and **Secret Key**.
3. Update `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in **GitHub Repository Variables** (do not leave test key `1x00000000000000000000AA` in production).
4. Push the live secret key to the `ballot-app` Worker:
   ```bash
   npx wrangler secret put TURNSTILE_SECRET_KEY
   ```
5. Re-run **Deploy to Cloudflare (`app`)** so the production bundle embeds the live Site Key.

---

## C. Free-Tier Usage & Failure Playbook

| Symptom / Alert | Root Cause & Limit | Immediate Action |
| --- | --- | --- |
| **Cloudflare `Error 1027` (429 / Quota Exceeded)** | Exceeded **100,000 requests/day** (resets daily at `00:00 UTC`) | Enable Cloudflare WAF rate-limiting rule (free tier allows 1 rule) on `/api/*` or upgrade to Workers Paid (\$5/mo) if sustained traffic exceeds 100k/day. |
| **Cloudflare `1102` / CPU Time Exceeded** | Single request exceeded **10 ms CPU** free limit | Inspect Workers Observability logs (`wrangler tail` or Dashboard Logs); ensure no heavy loops or SSR queries run unbounded without `.limit()`. |
| **Supabase Storage Near 500 MB** | Database approaching **500 MB** free-tier cap | Run `supabase/queries/kpi_dashboard.sql` (Storage Headroom section); check `pg_database_size` and purge old `removed` test polls if needed. |
| **Supabase Egress Near 5 GB/month** | Excessive directory fetches or uncached reads | Verify no polling loops exist on public pages; confirm weekly backups run once weekly and avoid oversized queries. |
| **Supabase MAU Near 50,000** | Approaching **50,000 Monthly Active Users** | Plan upgrade to Supabase Pro (\$25/mo) before hitting auth quota. |
| **Supabase Project Paused (7d Inactivity)** | Free projects pause after 7 days with zero DB activity | Verify `ballot-poll-closer` (`*/5 * * * *`) is deployed and succeeding in Cloudflare Dashboard → Workers → `ballot-poll-closer` → Logs. |

---

## D. Pre-Launch Security Sign-Off

- [ ] `npm run security:check`, `npm run typecheck`, `npm run lint`, `npm run test:unit`, and `npm run build` all pass on `main`.
- [ ] All 4 migrations (`0001_initial_schema.sql` through `0004_moderation_rpc.sql`) applied in Supabase.
- [ ] All 11 `public.*` tables report `rowsecurity = true` in `pg_tables`.
- [ ] `ballots` and `ballot_choices` privileges remain revoked from `anon` and `authenticated`.
- [ ] `SUPABASE_SERVICE_ROLE_KEY` is **not** set on `ballot-app` (only on `ballot-poll-closer` and local `.env.local` for `test:db`).
- [ ] Production admin account promoted in `public.users`, and ephemeral test polls/users purged.
- [ ] Encrypted backup workflow (`weekly-backup.yml`) manually triggered once via `workflow_dispatch` and verified via `scripts/decrypt-backup.mjs`.

---

## E. Post-MVP Upgrade Triggers (When to Leave ₹0)

Leave strict ₹0 constraints only when real usage crosses objective thresholds:
1. **Cloudflare Workers Paid (\$5/mo)**: Sustained daily requests > `80,000/day` or Worker CPU consistently > `8 ms`.
2. **Supabase Pro (\$25/mo)**: Database > `350 MB` (`70%` of 500 MB), egress > `3.5 GB/month`, MAU > `35,000`, or daily automated PITR backups become mandatory.
3. **Post-MVP Feature Roadmap** (explicitly deferred until after stable MVP): cryptographic zero-knowledge / blind-signature ballots, multi-language i18n, and optional moderated discussion threads.
