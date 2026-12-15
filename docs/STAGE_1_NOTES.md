# Stage 1 Notes — Foundation, Versions & Free-Tier Limits

## Installed Core Versions
- **Next.js**: `16.5.1` (App Router, Turbopack default, `cacheComponents: true` + `partialPrefetching: true`)
- **React / React DOM**: `19.3.1`
- **TypeScript**: `5.9.3`
- **Tailwind CSS**: `4.3.3` (`@tailwindcss/turbopack`)
- **ESLint**: `10.17.0` (`eslint-config-next@16.5.1`)
- **Supabase**: `@supabase/supabase-js@2.120.0`, `@supabase/ssr@0.12.7`
- **Validation**: `zod@4.6.7`
- **Icons**: `lucide-react@1.92.0`
- **Cloudflare Adapter & CLI**: `@opennextjs/cloudflare@1.21.0`, `wrangler@4.160.1`

## Environment & Tooling Notes
- **Next.js 16 Proxy Convention**: `middleware.ts` is deprecated in Next.js 16 in favor of `src/proxy.ts` exporting `proxy(request: NextRequest)`.
- **Node.js Version**: Next.js 16 requires Node `>= 20.9.0`. `@supabase/supabase-js@2.120.0` and `wrangler@4.160.1` specify Node `>= 22.0.0` in `engines`; CI runs on `ubuntu-latest` with Node `22`.
- **Cloudflare Builds on Windows**: Use `npm run dev` and `npm run build` for local Windows development. Run `npm run cf:build`, `npm run cf:preview`, and `npm run cf:deploy` in WSL or Linux CI (`ubuntu-latest`).

## ₹0 Free-Tier Limits to Monitor
1. **Supabase Free Tier**:
   - Database storage: **500 MB** max (keep schemas lean, zero base64 blobs/avatars).
   - Egress: **5 GB/month** cached + uncached (avoid polling/realtime on public poll directory pages).
   - Auth: **50,000 MAU** (lightweight email/password + magic link).
   - Project pausing: Free projects pause after **7 days of inactivity** and have no automatic PITR backups.
2. **Cloudflare Workers Free Tier**:
   - Requests: **100,000 requests/day** (UTC).
   - CPU time: **10 ms CPU time per invocation** (keep edge/SSR logic lightweight, avoid heavy server computation).
   - Worker bundle size: **3 MiB** compressed limit on free plan (monitor `.open-next` bundle size as dependencies grow; avoid heavy UI/date libraries).
   - **No R2 bucket configured**: Incremental R2 caching is intentionally omitted to avoid requiring a Cloudflare billing/payment instrument.
3. **Cloudflare Turnstile Free Tier**:
   - Unlimited free challenges for bot protection on signup, poll creation, and voting (widget placeholder in Stage 1, enforced in Stage 3).
4. **GitHub Actions Free Tier**:
   - Public repositories receive unlimited standard runner minutes; private repositories receive **2,000 free minutes/month** on `ubuntu-latest`.
