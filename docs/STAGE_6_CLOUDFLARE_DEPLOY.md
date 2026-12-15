# Stage 6 Cloudflare Zero-Cost Deployment Guide — Ballot

This guide explains how to deploy both **Ballot** Workers (`ballot-app` Next.js Worker and `ballot-poll-closer` Cron Worker) on the **Cloudflare Workers Free Plan (`₹0`)** using GitHub Actions.

---

## 1. Verify Zero-Cost Workers Free Plan Status

1. Log in to the [Cloudflare Dashboard](https://dash.cloudflare.com/).
2. Navigate to **Workers & Pages → Plans** (or **Billing → Subscriptions**).
3. Confirm your account is on **Workers Free** (`100,000` requests/day, `10 ms` CPU/invocation, `200,000` observability log events/day, zero credit card required).
4. **Do NOT enable R2 or Workers Paid** — Ballot intentionally omits R2 incremental caching so zero billing method is needed.

---

## 2. Create a Scoped Cloudflare API Token

Never use your Global API Key. Create a least-privilege token:

1. Open **My Profile → API Tokens → Create Token**.
2. Select the **Edit Cloudflare Workers** template.
3. Under **Account Resources**, scope to your specific Cloudflare account (`Include → <Your Account>`).
4. Leave **Zone Resources** empty if deploying solely to `*.workers.dev` (or scope to your domain if attaching a custom route later).
5. Click **Continue to summary → Create Token** and copy the generated token once.
6. Copy your **Account ID** from the right sidebar of **Workers & Pages → Overview**.

---

## 3. Configure GitHub Repository Secrets & Variables

Open your GitHub repository → **Settings → Secrets and variables → Actions**:

### Repository Secrets (Sensitive)
| Name | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Scoped `Edit Cloudflare Workers` API token |
| `CLOUDFLARE_ACCOUNT_ID` | Your Cloudflare Account ID |

### Repository Variables (Non-Secret Public Values)
| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<your-project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Your Supabase project `anon` public key |
| `NEXT_PUBLIC_APP_URL` | `https://ballot-app.<your-subdomain>.workers.dev` |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Your live Turnstile site key (or dummy test key during staging) |

---

## 4. Push Worker Runtime Secrets Once via CLI

Before running live voting/creation or the cron worker, upload runtime secrets directly to Cloudflare (encrypted at rest, never stored in Git or GitHub build args):

```bash
# Authenticate Wrangler locally once
npx wrangler login

# 1. Main Next.js Worker (ballot-app) secret:
npx wrangler secret put TURNSTILE_SECRET_KEY

# 2. Poll-closer Cron Worker (ballot-poll-closer) secrets:
npx wrangler secret put SUPABASE_URL --config workers/poll-closer/wrangler.jsonc
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY --config workers/poll-closer/wrangler.jsonc
# Optional (only if you want authenticated POST manual triggers):
npx wrangler secret put MANUAL_TRIGGER_SECRET --config workers/poll-closer/wrangler.jsonc
```

> Never put `SUPABASE_SERVICE_ROLE_KEY` on `ballot-app` — it belongs strictly on `ballot-poll-closer`.

---

## 5. Trigger Deployment

- **Manual deploy**: Open GitHub → **Actions → Deploy to Cloudflare → Run workflow**, select `all`, `app`, or `cron-worker`, and run.
- **Release tag deploy**: Push a tag matching `v*` (e.g., `git tag v1.0.0 && git push origin v1.0.0`).
- Once deployed, `post-deploy-smoke` automatically polls `${NEXT_PUBLIC_APP_URL}/api/health?check=db` and verifies HTTP `200`, `X-Frame-Options: DENY`, and `X-Content-Type-Options: nosniff`.
