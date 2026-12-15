-- =============================================================================
-- Ballot — Stage 2.2 Row-Level Security (RLS) Policies
-- Deny-by-default across all 11 public tables; zero access to ballots/choices.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. SECURITY DEFINER STABLE Helper Functions (prevents RLS infinite recursion)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_moderator()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = auth.uid()
      AND u.role IN ('moderator', 'admin')
      AND u.is_suspended = false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_voter()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = auth.uid()
      AND u.is_suspended = false
  );
$$;

REVOKE ALL ON FUNCTION public.is_moderator() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_active_voter() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_moderator() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_voter() TO authenticated;

-- -----------------------------------------------------------------------------
-- 2. Enable Row-Level Security on ALL 11 public tables
-- -----------------------------------------------------------------------------

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voting_eligibility ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ballots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ballot_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_option_tallies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_country_tallies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_actions ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 3. Table Policies & Defense-in-Depth Privilege Revocations
-- -----------------------------------------------------------------------------

-- public.users: read own row or moderator read; no client-side writes
DROP POLICY IF EXISTS users_select_self_or_moderator ON public.users;
CREATE POLICY users_select_self_or_moderator
  ON public.users
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR public.is_moderator());

REVOKE INSERT, UPDATE, DELETE ON public.users FROM anon, authenticated;

-- public.categories: public read-only
DROP POLICY IF EXISTS categories_select_public ON public.categories;
CREATE POLICY categories_select_public
  ON public.categories
  FOR SELECT
  TO anon, authenticated
  USING (true);

REVOKE INSERT, UPDATE, DELETE ON public.categories FROM anon, authenticated;

-- public.polls:
-- Split anon vs authenticated SELECT policies so anon never triggers is_moderator()
-- on 'removed' rows when EXECUTE on is_moderator() is revoked from anon.
DROP POLICY IF EXISTS polls_select_anon ON public.polls;
CREATE POLICY polls_select_anon
  ON public.polls
  FOR SELECT
  TO anon
  USING (status IN ('open', 'closed', 'under_review'));

DROP POLICY IF EXISTS polls_select_authenticated ON public.polls;
CREATE POLICY polls_select_authenticated
  ON public.polls
  FOR SELECT
  TO authenticated
  USING (status IN ('open', 'closed', 'under_review') OR public.is_moderator());

-- All poll creation flows atomically through public.create_poll_with_options()
-- in Stage 2.3 so every poll is guaranteed valid verification + 2-10 options.
DROP POLICY IF EXISTS polls_deny_direct_insert ON public.polls;
CREATE POLICY polls_deny_direct_insert
  ON public.polls
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (false);

DROP POLICY IF EXISTS polls_update_moderator_only ON public.polls;
CREATE POLICY polls_update_moderator_only
  ON public.polls
  FOR UPDATE
  TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

REVOKE INSERT, DELETE ON public.polls FROM anon, authenticated;

-- public.poll_options:
-- Readable when parent poll is readable; direct inserts blocked in favor of create_poll_with_options()
DROP POLICY IF EXISTS poll_options_select_anon ON public.poll_options;
CREATE POLICY poll_options_select_anon
  ON public.poll_options
  FOR SELECT
  TO anon
  USING (
    EXISTS (
      SELECT 1
      FROM public.polls p
      WHERE p.id = poll_id
        AND p.status IN ('open', 'closed', 'under_review')
    )
  );

DROP POLICY IF EXISTS poll_options_select_authenticated ON public.poll_options;
CREATE POLICY poll_options_select_authenticated
  ON public.poll_options
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.polls p
      WHERE p.id = poll_id
        AND (p.status IN ('open', 'closed', 'under_review') OR public.is_moderator())
    )
  );

DROP POLICY IF EXISTS poll_options_deny_direct_insert ON public.poll_options;
CREATE POLICY poll_options_deny_direct_insert
  ON public.poll_options
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (false);

REVOKE INSERT, UPDATE, DELETE ON public.poll_options FROM anon, authenticated;

-- public.voting_eligibility:
-- Authenticated voters can inspect only their own voting status; writes via cast_vote() RPC only
DROP POLICY IF EXISTS voting_eligibility_select_own ON public.voting_eligibility;
CREATE POLICY voting_eligibility_select_own
  ON public.voting_eligibility
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE ON public.voting_eligibility FROM anon, authenticated;

-- public.ballots & public.ballot_choices:
-- Zero RLS policies (deny-by-default) + explicit privilege revocation from client roles
REVOKE ALL ON public.ballots, public.ballot_choices FROM PUBLIC, anon, authenticated;

-- public.poll_option_tallies & public.poll_country_tallies:
-- Public read ONLY when parent poll has transitioned to 'closed'; zero client writes
DROP POLICY IF EXISTS poll_option_tallies_select_closed_only ON public.poll_option_tallies;
CREATE POLICY poll_option_tallies_select_closed_only
  ON public.poll_option_tallies
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.polls p
      WHERE p.id = poll_id
        AND p.status = 'closed'
    )
  );

DROP POLICY IF EXISTS poll_country_tallies_select_closed_only ON public.poll_country_tallies;
CREATE POLICY poll_country_tallies_select_closed_only
  ON public.poll_country_tallies
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.polls p
      WHERE p.id = poll_id
        AND p.status = 'closed'
    )
  );

REVOKE INSERT, UPDATE, DELETE ON public.poll_option_tallies, public.poll_country_tallies FROM anon, authenticated;

-- public.reports:
-- Reporter reads own reports; moderators read/update all; active voters can insert open reports
DROP POLICY IF EXISTS reports_select_own_or_moderator ON public.reports;
CREATE POLICY reports_select_own_or_moderator
  ON public.reports
  FOR SELECT
  TO authenticated
  USING (auth.uid() = reporter_id OR public.is_moderator());

DROP POLICY IF EXISTS reports_insert_active_voter ON public.reports;
CREATE POLICY reports_insert_active_voter
  ON public.reports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = reporter_id
    AND public.is_active_voter()
    AND status = 'open'
    AND EXISTS (
      SELECT 1
      FROM public.polls p
      WHERE p.id = poll_id
        AND p.status IN ('open', 'closed', 'under_review')
    )
  );

DROP POLICY IF EXISTS reports_update_moderator_only ON public.reports;
CREATE POLICY reports_update_moderator_only
  ON public.reports
  FOR UPDATE
  TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

REVOKE DELETE ON public.reports FROM anon, authenticated;

-- public.moderation_actions:
-- Append-only audit log accessible only to active moderators/admins
DROP POLICY IF EXISTS moderation_actions_select_moderator_only ON public.moderation_actions;
CREATE POLICY moderation_actions_select_moderator_only
  ON public.moderation_actions
  FOR SELECT
  TO authenticated
  USING (public.is_moderator());

DROP POLICY IF EXISTS moderation_actions_insert_moderator_only ON public.moderation_actions;
CREATE POLICY moderation_actions_insert_moderator_only
  ON public.moderation_actions
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_moderator() AND moderator_id = auth.uid());

REVOKE UPDATE, DELETE ON public.moderation_actions FROM anon, authenticated;
