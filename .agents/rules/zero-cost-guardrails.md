---
trigger: always_on
description: "Enforce strict ₹0 free-tier constraints and block paid SDKs or premature backend bloat."
---
# Zero-Cost & Scope Guardrails
1. **Zero Spend**: Never install or integrate paid APIs, paid SaaS SDKs (e.g., Sentry paid tiers, Auth0, Clerk, Vercel KV, paid Redis, paid email providers), or services requiring a credit card.
2. **No Backend Creep**: Do not scaffold NestJS, Express, Prisma, or separate backend microservices. Use Next.js Route Handlers / Server Actions + Supabase PostgreSQL RPC/RLS + Cloudflare Workers only.
3. **Free-Tier Awareness**:
   - Keep Supabase database schemas lean (500 MB free-tier cap) and avoid storing large blobs or base64 images in PostgreSQL.
   - Minimize unnecessary polling/realtime subscriptions on public pages to protect Supabase egress and connection limits.
   - Never assume automatic Supabase backups or always-warm instances (free projects pause after inactivity).
4. **No Scope Drift**: Do not add comments, social feeds, user profiles with avatars, or multi-language translation frameworks during Stage 1–3.
