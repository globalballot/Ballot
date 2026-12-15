-- =============================================================================
-- Ballot — Stage 2.1 Initial PostgreSQL Schema Migration
-- Strictly PostgreSQL 15+ / Supabase compatible, UTC timestamps, privacy-separated
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Custom PostgreSQL Enums (idempotent)
-- -----------------------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('voter', 'moderator', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.poll_status AS ENUM ('open', 'closed', 'under_review', 'removed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.poll_type AS ENUM ('single_choice', 'multiple_choice');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.report_status AS ENUM ('open', 'resolved', 'dismissed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.moderation_action_type AS ENUM (
    'flag_under_review',
    'restore_poll',
    'remove_poll',
    'suspend_user',
    'unsuspend_user'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Core Tables
-- -----------------------------------------------------------------------------

-- Lightweight user accounts without duplicating raw PII/email from auth.users
CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.user_role NOT NULL DEFAULT 'voter',
  is_suspended boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.categories (
  id smallserial PRIMARY KEY,
  slug text UNIQUE NOT NULL,
  name text UNIQUE NOT NULL,
  description text,
  sort_order smallint NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  creator_id uuid NOT NULL REFERENCES public.users(id),
  category_id smallint NOT NULL REFERENCES public.categories(id),
  question text NOT NULL CHECK (char_length(trim(question)) BETWEEN 10 AND 240),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  poll_type public.poll_type NOT NULL DEFAULT 'single_choice',
  max_choices smallint NOT NULL DEFAULT 1 CHECK (max_choices BETWEEN 1 AND 10),
  status public.poll_status NOT NULL DEFAULT 'open',
  opens_at timestamptz NOT NULL DEFAULT now(),
  closes_at timestamptz NOT NULL,
  closed_at timestamptz,
  total_ballots integer CHECK (total_ballots IS NULL OR total_ballots >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT polls_closing_window_check CHECK (
    closes_at > opens_at + interval '1 hour'
    AND closes_at <= opens_at + interval '90 days'
  ),
  CONSTRAINT polls_type_max_choices_check CHECK (
    (poll_type = 'single_choice' AND max_choices = 1)
    OR (poll_type = 'multiple_choice' AND max_choices >= 2)
  )
);

CREATE TABLE IF NOT EXISTS public.poll_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (char_length(trim(label)) BETWEEN 1 AND 120),
  position smallint NOT NULL CHECK (position >= 0),
  CONSTRAINT idx_poll_options_poll_position UNIQUE (poll_id, position),
  UNIQUE (poll_id, id)
);

-- Voter eligibility ledger (strictly separated from anonymous ballots)
CREATE TABLE IF NOT EXISTS public.voting_eligibility (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  voted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (poll_id, user_id)
);

-- Anonymous cast ballots (STRICT: NO user_id column; 15-minute bucket mitigates timing correlation)
CREATE TABLE IF NOT EXISTS public.ballots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  country_code char(2) NOT NULL DEFAULT 'XX' CHECK (country_code ~ '^[A-Z]{2}$'),
  cast_bucket timestamptz NOT NULL DEFAULT (
    date_trunc('hour', now()) + floor(extract(minute FROM now()) / 15) * interval '15 minutes'
  ),
  UNIQUE (poll_id, id)
);

-- Selected options per ballot; composite FKs guarantee same-poll integrity
CREATE TABLE IF NOT EXISTS public.ballot_choices (
  ballot_id uuid NOT NULL,
  poll_id uuid NOT NULL,
  option_id uuid NOT NULL,
  PRIMARY KEY (ballot_id, option_id),
  CONSTRAINT ballot_choices_ballot_fk
    FOREIGN KEY (poll_id, ballot_id) REFERENCES public.ballots(poll_id, id) ON DELETE CASCADE,
  CONSTRAINT ballot_choices_option_fk
    FOREIGN KEY (poll_id, option_id) REFERENCES public.poll_options(poll_id, id) ON DELETE CASCADE
);

-- Sealed tallies populated/exposed only when poll closes
CREATE TABLE IF NOT EXISTS public.poll_option_tallies (
  poll_id uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  option_id uuid NOT NULL REFERENCES public.poll_options(id) ON DELETE CASCADE,
  vote_count integer NOT NULL DEFAULT 0 CHECK (vote_count >= 0),
  PRIMARY KEY (poll_id, option_id)
);

CREATE TABLE IF NOT EXISTS public.poll_country_tallies (
  poll_id uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  country_code text NOT NULL CHECK (country_code ~ '^([A-Z]{2}|OTHER)$'),
  ballot_count integer NOT NULL DEFAULT 0 CHECK (ballot_count >= 0),
  PRIMARY KEY (poll_id, country_code)
);

CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 5 AND 500),
  status public.report_status NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (poll_id, reporter_id)
);

CREATE TABLE IF NOT EXISTS public.moderation_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  moderator_id uuid NOT NULL REFERENCES public.users(id),
  target_poll_id uuid REFERENCES public.polls(id) ON DELETE SET NULL,
  target_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  action public.moderation_action_type NOT NULL,
  notes text NOT NULL CHECK (char_length(trim(notes)) BETWEEN 3 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (target_poll_id IS NOT NULL OR target_user_id IS NOT NULL)
);

-- -----------------------------------------------------------------------------
-- 3. Performance Indexes (lean for Supabase 500 MB free tier)
--    Note: poll_options(poll_id, position) is indexed by idx_poll_options_poll_position.
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_polls_status_closes_at
  ON public.polls (status, closes_at);

CREATE INDEX IF NOT EXISTS idx_polls_category_created_at
  ON public.polls (category_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_polls_creator_id
  ON public.polls (creator_id);

CREATE INDEX IF NOT EXISTS idx_ballots_poll_country
  ON public.ballots (poll_id, country_code);

CREATE INDEX IF NOT EXISTS idx_ballot_choices_poll_option
  ON public.ballot_choices (poll_id, option_id);

CREATE INDEX IF NOT EXISTS idx_reports_status_created_at
  ON public.reports (status, created_at DESC);

-- -----------------------------------------------------------------------------
-- 4. Integrity Triggers
-- -----------------------------------------------------------------------------

-- Automatically provision a voter row in public.users when a new auth user signs up
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.users (id, role, is_suspended)
  VALUES (NEW.id, 'voter', false)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- Prevent non-service-role / non-admin updates to role or is_suspended
CREATE OR REPLACE FUNCTION public.prevent_user_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  jwt_role text;
  caller_is_admin boolean;
BEGIN
  IF NEW.role IS NOT DISTINCT FROM OLD.role
     AND NEW.is_suspended IS NOT DISTINCT FROM OLD.is_suspended
  THEN
    RETURN NEW;
  END IF;

  jwt_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  );

  -- Allow Supabase service_role requests and direct DB admin sessions (e.g., SQL Editor / migrations)
  IF jwt_role = 'service_role'
     OR current_setting('role', true) = 'service_role'
     OR (jwt_role IS NULL AND session_user IN ('postgres', 'supabase_admin'))
  THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = auth.uid()
      AND u.role = 'admin'
      AND u.is_suspended = false
  )
  INTO caller_is_admin;

  IF caller_is_admin THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Only service role or active administrators may modify role or suspension status.'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_user_privilege_escalation ON public.users;
CREATE TRIGGER trg_prevent_user_privilege_escalation
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_user_privilege_escalation();

-- Prevent post-creation tampering of core poll parameters
CREATE OR REPLACE FUNCTION public.prevent_poll_tampering()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.question IS DISTINCT FROM OLD.question
     OR NEW.poll_type IS DISTINCT FROM OLD.poll_type
     OR NEW.max_choices IS DISTINCT FROM OLD.max_choices
     OR NEW.opens_at IS DISTINCT FROM OLD.opens_at
     OR NEW.closes_at IS DISTINCT FROM OLD.closes_at
     OR NEW.creator_id IS DISTINCT FROM OLD.creator_id
  THEN
    RAISE EXCEPTION 'Immutable poll fields (question, poll_type, max_choices, opens_at, closes_at, creator_id) cannot be changed after creation.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_poll_tampering ON public.polls;
CREATE TRIGGER trg_prevent_poll_tampering
  BEFORE UPDATE ON public.polls
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_poll_tampering();

-- -----------------------------------------------------------------------------
-- 5. Enable Row-Level Security (Deny-by-Default; Policies Added in Stage 2.2)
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
-- 6. Seed 8 Global Categories
-- -----------------------------------------------------------------------------

INSERT INTO public.categories (slug, name, description, sort_order)
VALUES
  ('global-affairs', 'Global Affairs', 'International coordination, treaties, and cross-border civic topics.', 1),
  ('technology', 'Technology', 'Software standards, artificial intelligence, security, and digital infrastructure.', 2),
  ('science-climate', 'Science & Climate', 'Research priorities, energy transition, and environmental stewardship.', 3),
  ('economy-work', 'Economy & Work', 'Labor models, trade, public finance, and economic policy.', 4),
  ('culture-media', 'Culture & Media', 'Arts, journalism, open knowledge, and digital media norms.', 5),
  ('sports', 'Sports', 'Global competitions, governance, and fair-play rules.', 6),
  ('society-policy', 'Society & Policy', 'Education, public health, urban planning, and civic governance.', 7),
  ('everyday-life', 'Everyday Life', 'Practical daily habits, consumer preferences, and community choices.', 8)
ON CONFLICT (slug) DO NOTHING;
