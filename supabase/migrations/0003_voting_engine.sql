-- =============================================================================
-- Ballot — Stage 2.3 Atomic Voting, Poll Creation & Closure Engine
-- All functions run as SECURITY DEFINER with locked search_path and explicit ACLs.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. create_poll_with_options(...)
--    Atomically creates a poll + 2..10 distinct options for a verified voter.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_poll_with_options(
  p_category_id smallint,
  p_question text,
  p_description text,
  p_poll_type public.poll_type,
  p_max_choices smallint,
  p_closes_at timestamptz,
  p_options text[]
)
RETURNS TABLE (poll_id uuid, slug text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_email_confirmed boolean;
  v_is_suspended boolean;
  v_question text;
  v_description text;
  v_opens_at timestamptz;
  v_clean_options text[] := ARRAY[]::text[];
  v_seen_lower text[] := ARRAY[]::text[];
  v_raw_opt text;
  v_opt text;
  v_opt_count integer;
  v_base_slug text;
  v_candidate_slug text;
  v_poll_id uuid;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT (u.email_confirmed_at IS NOT NULL)
  INTO v_email_confirmed
  FROM auth.users u
  WHERE u.id = v_user_id;

  IF NOT coalesce(v_email_confirmed, false) THEN
    RAISE EXCEPTION 'EMAIL_NOT_VERIFIED' USING ERRCODE = '42501';
  END IF;

  -- Ensure profile row exists if auth user predated trigger, then verify status
  INSERT INTO public.users (id)
  VALUES (v_user_id)
  ON CONFLICT (id) DO NOTHING;

  SELECT u.is_suspended
  INTO v_is_suspended
  FROM public.users u
  WHERE u.id = v_user_id;

  IF coalesce(v_is_suspended, false) THEN
    RAISE EXCEPTION 'USER_SUSPENDED' USING ERRCODE = '42501';
  END IF;

  v_question := trim(coalesce(p_question, ''));
  IF char_length(v_question) < 10 OR char_length(v_question) > 240 THEN
    RAISE EXCEPTION 'INVALID_QUESTION' USING ERRCODE = '22023';
  END IF;

  v_description := nullif(trim(coalesce(p_description, '')), '');
  IF v_description IS NOT NULL AND char_length(v_description) > 2000 THEN
    RAISE EXCEPTION 'INVALID_DESCRIPTION' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.categories c WHERE c.id = p_category_id) THEN
    RAISE EXCEPTION 'INVALID_CATEGORY' USING ERRCODE = '22023';
  END IF;

  IF p_options IS NULL
     OR array_ndims(p_options) <> 1
     OR array_length(p_options, 1) < 2
     OR array_length(p_options, 1) > 10
  THEN
    RAISE EXCEPTION 'INVALID_OPTIONS_COUNT' USING ERRCODE = '22023';
  END IF;

  FOREACH v_raw_opt IN ARRAY p_options LOOP
    v_opt := trim(coalesce(v_raw_opt, ''));
    IF char_length(v_opt) < 1 OR char_length(v_opt) > 120 THEN
      RAISE EXCEPTION 'INVALID_OPTION_LABEL' USING ERRCODE = '22023';
    END IF;

    IF lower(v_opt) = ANY(v_seen_lower) THEN
      RAISE EXCEPTION 'DUPLICATE_OPTION_LABEL' USING ERRCODE = '22023';
    END IF;

    v_seen_lower := array_append(v_seen_lower, lower(v_opt));
    v_clean_options := array_append(v_clean_options, v_opt);
  END LOOP;

  v_opt_count := array_length(v_clean_options, 1);

  IF (p_poll_type = 'single_choice' AND p_max_choices <> 1)
     OR (p_poll_type = 'multiple_choice' AND (p_max_choices < 2 OR p_max_choices > least(10, v_opt_count)))
  THEN
    RAISE EXCEPTION 'INVALID_MAX_CHOICES' USING ERRCODE = '22023';
  END IF;

  v_opens_at := now();
  IF p_closes_at IS NULL
     OR p_closes_at <= v_opens_at + interval '1 hour'
     OR p_closes_at > v_opens_at + interval '90 days'
  THEN
    RAISE EXCEPTION 'INVALID_CLOSING_TIME' USING ERRCODE = '22023';
  END IF;

  v_base_slug := trim(
    both '-' FROM left(
      regexp_replace(
        regexp_replace(lower(v_question), '[^a-z0-9]+', '-', 'g'),
        '-{2,}',
        '-',
        'g'
      ),
      64
    )
  );
  IF v_base_slug = '' THEN
    v_base_slug := 'poll';
  END IF;

  LOOP
    v_candidate_slug := v_base_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.polls p WHERE p.slug = v_candidate_slug);
  END LOOP;

  INSERT INTO public.polls (
    slug,
    creator_id,
    category_id,
    question,
    description,
    poll_type,
    max_choices,
    status,
    opens_at,
    closes_at
  )
  VALUES (
    v_candidate_slug,
    v_user_id,
    p_category_id,
    v_question,
    v_description,
    p_poll_type,
    p_max_choices,
    'open',
    v_opens_at,
    p_closes_at
  )
  RETURNING id INTO v_poll_id;

  INSERT INTO public.poll_options (poll_id, label, position)
  SELECT
    v_poll_id,
    opt.label,
    (opt.ord - 1)::smallint
  FROM unnest(v_clean_options) WITH ORDINALITY AS opt(label, ord);

  RETURN QUERY SELECT v_poll_id, v_candidate_slug;
END;
$$;

REVOKE ALL ON FUNCTION public.create_poll_with_options(
  smallint, text, text, public.poll_type, smallint, timestamptz, text[]
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_poll_with_options(
  smallint, text, text, public.poll_type, smallint, timestamptz, text[]
) TO authenticated;

-- -----------------------------------------------------------------------------
-- 2. cast_vote(...)
--    Enforces 1-vote-per-account via voting_eligibility while keeping the cast
--    ballot unlinked in ballots + ballot_choices. Never returns ballot_id.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cast_vote(
  p_poll_id uuid,
  p_option_ids uuid[],
  p_country_code text DEFAULT 'XX'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_email_confirmed boolean;
  v_is_suspended boolean;
  v_poll record;
  v_unique_options uuid[];
  v_option_count integer;
  v_valid_option_count integer;
  v_country text;
  v_ballot_id uuid;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT (u.email_confirmed_at IS NOT NULL)
  INTO v_email_confirmed
  FROM auth.users u
  WHERE u.id = v_user_id;

  IF NOT coalesce(v_email_confirmed, false) THEN
    RAISE EXCEPTION 'EMAIL_NOT_VERIFIED' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.users (id)
  VALUES (v_user_id)
  ON CONFLICT (id) DO NOTHING;

  SELECT u.is_suspended
  INTO v_is_suspended
  FROM public.users u
  WHERE u.id = v_user_id;

  IF coalesce(v_is_suspended, false) THEN
    RAISE EXCEPTION 'USER_SUSPENDED' USING ERRCODE = '42501';
  END IF;

  SELECT p.id, p.status, p.closes_at, p.poll_type, p.max_choices
  INTO v_poll
  FROM public.polls p
  WHERE p.id = p_poll_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'POLL_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_poll.status <> 'open' OR now() >= v_poll.closes_at THEN
    RAISE EXCEPTION 'POLL_CLOSED' USING ERRCODE = '22023';
  END IF;

  IF p_option_ids IS NULL OR array_length(p_option_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'INVALID_OPTION' USING ERRCODE = '22023';
  END IF;

  SELECT array_agg(DISTINCT opt_id)
  INTO v_unique_options
  FROM unnest(p_option_ids) AS opt_id
  WHERE opt_id IS NOT NULL;

  v_option_count := coalesce(array_length(v_unique_options, 1), 0);

  IF v_option_count = 0 THEN
    RAISE EXCEPTION 'INVALID_OPTION' USING ERRCODE = '22023';
  END IF;

  IF v_poll.poll_type = 'single_choice' AND v_option_count <> 1 THEN
    RAISE EXCEPTION 'INVALID_OPTION' USING ERRCODE = '22023';
  END IF;

  IF v_poll.poll_type = 'multiple_choice'
     AND (v_option_count < 1 OR v_option_count > v_poll.max_choices)
  THEN
    RAISE EXCEPTION 'INVALID_OPTION' USING ERRCODE = '22023';
  END IF;

  SELECT count(*)::integer
  INTO v_valid_option_count
  FROM public.poll_options po
  WHERE po.poll_id = p_poll_id
    AND po.id = ANY(v_unique_options);

  IF v_valid_option_count <> v_option_count THEN
    RAISE EXCEPTION 'INVALID_OPTION' USING ERRCODE = '22023';
  END IF;

  v_country := upper(trim(coalesce(p_country_code, 'XX')));
  IF v_country !~ '^[A-Z]{2}$' THEN
    v_country := 'XX';
  END IF;

  BEGIN
    INSERT INTO public.voting_eligibility (poll_id, user_id)
    VALUES (p_poll_id, v_user_id);
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'ALREADY_VOTED' USING ERRCODE = '23505';
  END;

  -- Detached anonymous ballot (default 15-minute cast_bucket, no user_id)
  INSERT INTO public.ballots (poll_id, country_code)
  VALUES (p_poll_id, v_country::char(2))
  RETURNING id INTO v_ballot_id;

  INSERT INTO public.ballot_choices (ballot_id, poll_id, option_id)
  SELECT v_ballot_id, p_poll_id, opt_id
  FROM unnest(v_unique_options) AS opt_id;

  RETURN jsonb_build_object(
    'status', 'recorded',
    'poll_id', p_poll_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cast_vote(uuid, uuid[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cast_vote(uuid, uuid[], text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. close_poll_and_publish(...)
--    Publishes sealed tallies ONLY after closes_at <= now() and status = 'open'.
--    Applies k-anonymity threshold to country tallies to protect small cohorts.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.close_poll_and_publish(
  p_poll_id uuid,
  p_min_country_threshold integer DEFAULT 10
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_poll record;
  v_total_ballots integer;
  v_threshold integer;
  v_other_count integer;
BEGIN
  SELECT p.id, p.status, p.closes_at
  INTO v_poll
  FROM public.polls p
  WHERE p.id = p_poll_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'status', 'not_found',
      'poll_id', p_poll_id
    );
  END IF;

  IF v_poll.status <> 'open' OR v_poll.closes_at > now() THEN
    RETURN jsonb_build_object(
      'status', 'skipped',
      'poll_id', p_poll_id,
      'reason', v_poll.status
    );
  END IF;

  v_threshold := greatest(coalesce(p_min_country_threshold, 10), 1);

  SELECT count(*)::integer
  INTO v_total_ballots
  FROM public.ballots b
  WHERE b.poll_id = p_poll_id;

  -- Populate option tallies for ALL options (including zero-vote options)
  INSERT INTO public.poll_option_tallies (poll_id, option_id, vote_count)
  SELECT
    po.poll_id,
    po.id,
    count(bc.ballot_id)::integer AS vote_count
  FROM public.poll_options po
  LEFT JOIN public.ballot_choices bc
    ON bc.poll_id = po.poll_id
   AND bc.option_id = po.id
  WHERE po.poll_id = p_poll_id
  GROUP BY po.poll_id, po.id
  ON CONFLICT (poll_id, option_id)
  DO UPDATE SET vote_count = EXCLUDED.vote_count;

  -- K-anonymity privacy rule for geographic breakdown:
  -- 1. Known ISO country codes (country_code <> 'XX') meeting >= v_threshold are published directly.
  -- 2. Unknown ('XX') and sub-threshold country ballots are pooled into 'OTHER'.
  -- 3. If the pooled 'OTHER' count is between 1 and (v_threshold - 1), omit 'OTHER'
  --    so tiny single-country cohorts cannot be inferred from small polls.
  DELETE FROM public.poll_country_tallies
  WHERE poll_id = p_poll_id;

  INSERT INTO public.poll_country_tallies (poll_id, country_code, ballot_count)
  SELECT
    p_poll_id,
    b.country_code::text,
    count(*)::integer
  FROM public.ballots b
  WHERE b.poll_id = p_poll_id
    AND b.country_code <> 'XX'
  GROUP BY b.country_code
  HAVING count(*) >= v_threshold;

  SELECT coalesce(sum(sub.cnt), 0)::integer
  INTO v_other_count
  FROM (
    SELECT b.country_code, count(*)::integer AS cnt
    FROM public.ballots b
    WHERE b.poll_id = p_poll_id
    GROUP BY b.country_code
    HAVING b.country_code = 'XX' OR count(*) < v_threshold
  ) sub;

  IF v_other_count >= v_threshold THEN
    INSERT INTO public.poll_country_tallies (poll_id, country_code, ballot_count)
    VALUES (p_poll_id, 'OTHER', v_other_count)
    ON CONFLICT (poll_id, country_code)
    DO UPDATE SET ballot_count = EXCLUDED.ballot_count;
  END IF;

  UPDATE public.polls
  SET status = 'closed',
      closed_at = now(),
      total_ballots = v_total_ballots
  WHERE id = p_poll_id;

  RETURN jsonb_build_object(
    'status', 'closed',
    'poll_id', p_poll_id,
    'total_ballots', v_total_ballots
  );
END;
$$;

REVOKE ALL ON FUNCTION public.close_poll_and_publish(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.close_poll_and_publish(uuid, integer) TO service_role;

-- -----------------------------------------------------------------------------
-- 4. close_expired_polls(...)
--    Batch worker entrypoint that safely closes expired open polls without lock contention.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.close_expired_polls(
  p_batch_limit integer DEFAULT 50
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_limit integer;
  v_poll_id uuid;
  v_result jsonb;
  v_closed_count integer := 0;
BEGIN
  v_limit := least(greatest(coalesce(p_batch_limit, 50), 1), 500);

  FOR v_poll_id IN
    SELECT p.id
    FROM public.polls p
    WHERE p.status = 'open'
      AND p.closes_at <= now()
    ORDER BY p.closes_at ASC
    LIMIT v_limit
    FOR UPDATE SKIP LOCKED
  LOOP
    v_result := public.close_poll_and_publish(v_poll_id);
    IF (v_result ->> 'status') = 'closed' THEN
      v_closed_count := v_closed_count + 1;
    END IF;
  END LOOP;

  RETURN v_closed_count;
END;
$$;

REVOKE ALL ON FUNCTION public.close_expired_polls(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.close_expired_polls(integer) TO service_role;
