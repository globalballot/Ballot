# Stage 6 Backup & Recovery Guide — Ballot

Supabase Free Tier does **not** include automated daily backups or Point-in-Time Recovery (PITR). Ballot compensates with a zero-cost encrypted weekly backup workflow (`.github/workflows/weekly-backup.yml`) stored as private GitHub Actions artifacts (30-day retention).

---

## 1. Configure Backup Secrets

Open your GitHub repository → **Settings → Secrets and variables → Actions → Repository secrets**:

| Secret Name | Source / Format |
| --- | --- |
| `SUPABASE_DB_URL` | **IPv4 Session Pooler** connection URI (`postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`) |
| `BACKUP_ENCRYPTION_PASSPHRASE` | Strong random passphrase (`openssl rand -base64 32`), stored in your password manager |

### Why You Must Use the IPv4 Session Pooler URL
- GitHub Actions `ubuntu-latest` runners do not have outbound IPv6 connectivity by default.
- Supabase's direct host (`db.<ref>.supabase.co:5432`) resolves to IPv6 unless you pay for the IPv4 add-on.
- In **Supabase Dashboard → Connect → Session pooler**, copy the **Session mode** (`port 5432`, `*.pooler.supabase.com`) URI, which is IPv4-compatible at ₹0 and supports `pg_dump` / `supabase db dump`.

---

## 2. Why Backups Are Encrypted & Never Committed to Git

- `data.sql` includes `auth.users` (voter email addresses and password hashes) alongside `public.*` tables.
- Committing plaintext `.sql` dumps or `.tar.gz.enc` files into Git permanently embeds user data in repository history.
- Ballot's workflow encrypts the archive using `AES-256-CBC` with `PBKDF2` (`600,000` iterations) inside `$RUNNER_TEMP`, deletes all plaintext SQL immediately, and uploads only `ballot-backup-YYYY-MM-DD.tar.gz.enc` as a private GitHub artifact.

---

## 3. Supabase Free-Tier Egress Budget

- Supabase Free Tier allows **5 GB/month** cached + uncached egress.
- A lean Ballot schema (under 500 MB total DB size) compresses with gzip to a few kilobytes to a few megabytes per weekly dump (`~4` dumps/month ≈ `< 0.5%` of monthly egress).
- The cron schedule `17 3 * * 0` (Sunday 03:17 UTC) avoids top-of-hour runner congestion.

---

## 4. Local Restore Drill (Required Before Relying on Backups)

1. Download the latest `ballot-backup-YYYY-MM-DD.tar.gz.enc` artifact from **GitHub → Actions → Weekly Encrypted Supabase Backup**.
2. Decrypt locally without committing the output (ignored under `backups/`):

   ```bash
   # Preferred: pass passphrase via environment variable
   node scripts/decrypt-backup.mjs ./ballot-backup-2026-12-15.tar.gz.enc
   ```

3. Restore into a **fresh staging PostgreSQL / Supabase project** (never overwrite production directly without verifying staging first):

   ```bash
   psql "$STAGING_DB_URL" --single-transaction --variable ON_ERROR_STOP=1 -f backups/<dir>/roles.sql
   psql "$STAGING_DB_URL" --single-transaction --variable ON_ERROR_STOP=1 -f backups/<dir>/schema.sql
   psql "$STAGING_DB_URL" --single-transaction --variable ON_ERROR_STOP=1 -f backups/<dir>/data.sql
   ```

4. Verify row counts (`categories`, `polls`, `poll_options`, `voting_eligibility`, `ballots`) and delete the decrypted `backups/` directory immediately afterward.
