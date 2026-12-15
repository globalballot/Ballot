-- =============================================================================
-- Ballot — Stage 4.3 Atomic Moderation RPCs & Privilege Guard Update
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Update prevent_user_privilege_escalation()
--    Allows is_suspended updates ONLY inside scoped moderation RPC context
--    (when role itself does NOT change), or by service_role / active admin.
-- -----------------------------------------------------------------------------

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

  -- Allow scoped suspension updates initiated strictly by apply_moderation_action()
  -- while NEVER permitting role changes via moderation context.
  IF NEW.role IS NOT DISTINCT FROM OLD.role
     AND current_setting('ballot.moderation_context', true) = 'true'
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

-- -----------------------------------------------------------------------------
-- 2. public.apply_moderation_action(...)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.apply_moderation_action(
  p_action public.moderation_action_type,
  p_notes text,
  p_target_poll_id uuid DEFAULT NULL,
  p_target_user_id uuid DEFAULT NULL,
  p_resolve_reports boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_mod_id uuid;
  v_mod_role public.user_role;
  v_notes text;
  v_poll record;
  v_target_user record;
BEGIN
  v_mod_id := auth.uid();
  IF v_mod_id IS NULL OR NOT public.is_moderator() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT u.role
  INTO v_mod_role
  FROM public.users u
  WHERE u.id = v_mod_id;

  v_notes := trim(coalesce(p_notes, ''));
  IF char_length(v_notes) < 3 OR char_length(v_notes) > 1000 THEN
    RAISE EXCEPTION 'INVALID_NOTES' USING ERRCODE = '22023';
  END IF;

  IF p_action = 'flag_under_review' THEN
    IF p_target_poll_id IS NULL THEN
      RAISE EXCEPTION 'INVALID_TARGET' USING ERRCODE = '22023';
    END IF;

    SELECT p.id, p.status, p.closes_at
    INTO v_poll
    FROM public.polls p
    WHERE p.id = p_target_poll_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'POLL_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;

    IF v_poll.status <> 'open' THEN
      RAISE EXCEPTION 'INVALID_STATE' USING ERRCODE = '22023';
    END IF;

    UPDATE public.polls
    SET status = 'under_review'
    WHERE id = p_target_poll_id;

  ELSIF p_action = 'restore_poll' THEN
    IF p_target_poll_id IS NULL THEN
      RAISE EXCEPTION 'INVALID_TARGET' USING ERRCODE = '22023';
    END IF;

    SELECT p.id, p.status, p.closes_at
    INTO v_poll
    FROM public.polls p
    WHERE p.id = p_target_poll_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'POLL_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;

    IF v_poll.status NOT IN ('under_review', 'removed') THEN
      RAISE EXCEPTION 'INVALID_STATE' USING ERRCODE = '22023';
    END IF;

    UPDATE public.polls
    SET status = 'open'
    WHERE id = p_target_poll_id;

    IF now() >= v_poll.closes_at THEN
      PERFORM public.close_poll_and_publish(p_target_poll_id);
    END IF;

  ELSIF p_action = 'remove_poll' THEN
    IF p_target_poll_id IS NULL THEN
      RAISE EXCEPTION 'INVALID_TARGET' USING ERRCODE = '22023';
    END IF;

    SELECT p.id, p.status
    INTO v_poll
    FROM public.polls p
    WHERE p.id = p_target_poll_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'POLL_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;

    IF v_poll.status = 'removed' THEN
      RAISE EXCEPTION 'INVALID_STATE' USING ERRCODE = '22023';
    END IF;

    UPDATE public.polls
    SET status = 'removed'
    WHERE id = p_target_poll_id;

  ELSIF p_action IN ('suspend_user', 'unsuspend_user') THEN
    IF p_target_user_id IS NULL THEN
      RAISE EXCEPTION 'INVALID_TARGET' USING ERRCODE = '22023';
    END IF;

    IF p_target_user_id = v_mod_id THEN
      RAISE EXCEPTION 'CANNOT_MODERATE_SELF' USING ERRCODE = '42501';
    END IF;

    SELECT u.id, u.role, u.is_suspended
    INTO v_target_user
    FROM public.users u
    WHERE u.id = p_target_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'USER_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;

    IF v_target_user.role = 'admin' AND v_mod_role <> 'admin' THEN
      RAISE EXCEPTION 'CANNOT_MODERATE_ADMIN' USING ERRCODE = '42501';
    END IF;

    PERFORM set_config('ballot.moderation_context', 'true', true);
    UPDATE public.users
    SET is_suspended = (p_action = 'suspend_user')
    WHERE id = p_target_user_id;
    PERFORM set_config('ballot.moderation_context', 'false', true);

  ELSE
    RAISE EXCEPTION 'INVALID_ACTION' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.moderation_actions (
    moderator_id,
    target_poll_id,
    target_user_id,
    action,
    notes
  )
  VALUES (
    v_mod_id,
    p_target_poll_id,
    p_target_user_id,
    p_action,
    v_notes
  );

  IF coalesce(p_resolve_reports, true) AND p_target_poll_id IS NOT NULL THEN
    UPDATE public.reports
    SET status = CASE
      WHEN p_action = 'restore_poll' THEN 'dismissed'::public.report_status
      ELSE 'resolved'::public.report_status
    END
    WHERE poll_id = p_target_poll_id
      AND status = 'open';
  END IF;

  RETURN jsonb_build_object(
    'status', 'applied',
    'action', p_action
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_moderation_action(
  public.moderation_action_type, text, uuid, uuid, boolean
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.apply_moderation_action(
  public.moderation_action_type, text, uuid, uuid, boolean
) TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. public.dismiss_report(...)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.dismiss_report(
  p_report_id uuid,
  p_notes text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_mod_id uuid;
  v_notes text;
  v_report record;
BEGIN
  v_mod_id := auth.uid();
  IF v_mod_id IS NULL OR NOT public.is_moderator() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  v_notes := trim(coalesce(p_notes, ''));
  IF char_length(v_notes) < 3 OR char_length(v_notes) > 1000 THEN
    RAISE EXCEPTION 'INVALID_NOTES' USING ERRCODE = '22023';
  END IF;

  SELECT r.id, r.status
  INTO v_report
  FROM public.reports r
  WHERE r.id = p_report_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'REPORT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_report.status <> 'open' THEN
    RAISE EXCEPTION 'INVALID_STATE' USING ERRCODE = '22023';
  END IF;

  UPDATE public.reports
  SET status = 'dismissed'
  WHERE id = p_report_id;

  RETURN jsonb_build_object(
    'status', 'dismissed',
    'report_id', p_report_id,
    'notes', v_notes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.dismiss_report(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dismiss_report(uuid, text) TO authenticated;
