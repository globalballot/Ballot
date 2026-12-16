-- =============================================================================
-- Ballot — Stage 6 Production Table Privileges Fix
-- PostgreSQL evaluates schema USAGE and table GRANT privileges before RLS
-- policies. Ensure anon and authenticated have strictly minimal required access
-- while keeping ballots and ballot_choices permanently locked down.
-- =============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Public read-only tables (row visibility enforced by Stage 2 RLS policies)
GRANT SELECT ON public.categories TO anon, authenticated;
GRANT SELECT ON public.polls TO anon, authenticated;
GRANT SELECT ON public.poll_options TO anon, authenticated;
GRANT SELECT ON public.poll_option_tallies TO anon, authenticated;
GRANT SELECT ON public.poll_country_tallies TO anon, authenticated;

-- Authenticated-only tables (row visibility enforced by Stage 2 RLS policies)
REVOKE ALL ON public.users FROM anon;
REVOKE ALL ON public.voting_eligibility FROM anon;
REVOKE ALL ON public.reports FROM anon;
REVOKE ALL ON public.moderation_actions FROM anon;

GRANT SELECT ON public.users TO authenticated;
GRANT SELECT ON public.voting_eligibility TO authenticated;
GRANT SELECT, INSERT ON public.reports TO authenticated;
GRANT SELECT, INSERT ON public.moderation_actions TO authenticated;

-- Strict ballot anonymity: never grant direct table access to client roles
REVOKE ALL ON public.ballots, public.ballot_choices FROM PUBLIC, anon, authenticated;

-- Service role access for Cron Worker, migrations, and integration tests
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
