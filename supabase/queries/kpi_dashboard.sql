-- =============================================================================
-- Ballot — Read-Only Privacy-Preserving KPI & Health Dashboard Queries
-- Run manually in Supabase Dashboard -> SQL Editor (NOT a migration).
-- INVARIANT: Never join voting_eligibility with ballots or ballot_choices.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Active DAU (24h) & MAU (30d) across voters and poll creators
-- -----------------------------------------------------------------------------
WITH activity_events AS (
  SELECT user_id, voted_at AS active_at
  FROM public.voting_eligibility
  WHERE voted_at >= now() - interval '30 days'
  UNION ALL
  SELECT creator_id AS user_id, created_at AS active_at
  FROM public.polls
  WHERE created_at >= now() - interval '30 days'
)
SELECT
  count(DISTINCT user_id) FILTER (WHERE active_at >= now() - interval '24 hours') AS dau_24h,
  count(DISTINCT user_id) AS mau_30d
FROM activity_events;

-- -----------------------------------------------------------------------------
-- 2. Votes per DAU & Poll Creation Rate (Last 7 Days, UTC)
-- -----------------------------------------------------------------------------
WITH daily_votes AS (
  SELECT
    date_trunc('day', voted_at AT TIME ZONE 'UTC')::date AS day_utc,
    count(*)::integer AS votes_cast,
    count(DISTINCT user_id)::integer AS active_voters
  FROM public.voting_eligibility
  WHERE voted_at >= now() - interval '7 days'
  GROUP BY 1
),
daily_polls AS (
  SELECT
    date_trunc('day', created_at AT TIME ZONE 'UTC')::date AS day_utc,
    count(*)::integer AS polls_created
  FROM public.polls
  WHERE created_at >= now() - interval '7 days'
  GROUP BY 1
)
SELECT
  coalesce(v.day_utc, p.day_utc) AS day_utc,
  coalesce(v.votes_cast, 0) AS votes_cast,
  coalesce(v.active_voters, 0) AS active_voters,
  round(
    coalesce(v.votes_cast, 0)::numeric / nullif(coalesce(v.active_voters, 0), 0),
    2
  ) AS votes_per_active_voter,
  coalesce(p.polls_created, 0) AS polls_created
FROM daily_votes v
FULL OUTER JOIN daily_polls p ON v.day_utc = p.day_utc
ORDER BY day_utc DESC;

-- -----------------------------------------------------------------------------
-- 3. Poll Lifecycle & Closed Participation Distribution
-- -----------------------------------------------------------------------------
SELECT
  status,
  count(*)::integer AS poll_count
FROM public.polls
GROUP BY status
ORDER BY status;

SELECT
  count(*)::integer AS closed_polls,
  coalesce(sum(total_ballots), 0)::bigint AS total_published_ballots,
  round(avg(total_ballots)::numeric, 1) AS avg_ballots_per_closed_poll,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY total_ballots) AS median_ballots,
  percentile_cont(0.9) WITHIN GROUP (ORDER BY total_ballots) AS p90_ballots
FROM public.polls
WHERE status = 'closed';

-- -----------------------------------------------------------------------------
-- 4. D7 Retention Cohort (Users Returning to Vote Days 7–14 After Signup)
-- -----------------------------------------------------------------------------
WITH cohorts AS (
  SELECT
    date_trunc('week', u.created_at AT TIME ZONE 'UTC')::date AS signup_week_utc,
    u.id AS user_id,
    u.created_at
  FROM public.users u
  WHERE u.created_at <= now() - interval '14 days'
    AND u.created_at >= now() - interval '90 days'
)
SELECT
  c.signup_week_utc,
  count(DISTINCT c.user_id)::integer AS cohort_size,
  count(DISTINCT ve.user_id)::integer AS retained_d7_to_d14,
  round(
    (count(DISTINCT ve.user_id)::numeric / nullif(count(DISTINCT c.user_id), 0)) * 100,
    1
  ) AS d7_retention_pct
FROM cohorts c
LEFT JOIN public.voting_eligibility ve
  ON ve.user_id = c.user_id
 AND ve.voted_at >= c.created_at + interval '7 days'
 AND ve.voted_at < c.created_at + interval '14 days'
GROUP BY c.signup_week_utc
ORDER BY c.signup_week_utc DESC;

-- -----------------------------------------------------------------------------
-- 5. Moderation & Abuse Indicators
-- -----------------------------------------------------------------------------
SELECT
  (SELECT count(*)::integer FROM public.reports WHERE status = 'open') AS open_reports,
  (SELECT count(*)::integer FROM public.polls WHERE status = 'under_review') AS polls_under_review,
  (SELECT count(*)::integer FROM public.polls WHERE status = 'removed') AS polls_removed,
  (SELECT count(*)::integer FROM public.users WHERE is_suspended = true) AS suspended_accounts,
  round(
    (SELECT count(*)::numeric FROM public.reports) /
    nullif((SELECT count(*)::numeric FROM public.polls), 0),
    3
  ) AS reports_per_poll_ratio;

-- -----------------------------------------------------------------------------
-- 6. Free-Tier Storage Headroom (500 MB Supabase Cap)
-- -----------------------------------------------------------------------------
SELECT
  pg_size_pretty(pg_database_size(current_database())) AS current_db_size,
  round(
    (pg_database_size(current_database())::numeric / (500 * 1024 * 1024)) * 100,
    2
  ) AS pct_of_500mb_cap;

SELECT
  relname AS table_name,
  pg_size_pretty(pg_total_relation_size(relid)) AS total_size
FROM pg_catalog.pg_statio_user_tables
WHERE schemaname = 'public'
ORDER BY pg_total_relation_size(relid) DESC
LIMIT 12;
