-- DRAFT ONLY: do not apply until separately approved.
BEGIN;

CREATE TABLE public.check_look_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 100),
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  status text NOT NULL CHECK (status IN ('pending', 'complete')),
  response_status integer,
  response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '48 hours',
  CONSTRAINT check_look_submissions_response_state CHECK (
    (status = 'pending' AND response_status IS NULL AND response IS NULL)
    OR (status = 'complete' AND response_status BETWEEN 100 AND 599 AND response IS NOT NULL)
  ),
  CONSTRAINT check_look_submissions_owner_key UNIQUE (user_id, idempotency_key)
);

CREATE INDEX check_look_submissions_expiry ON public.check_look_submissions (expires_at);

CREATE TABLE public.check_look_reveal_state (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_at timestamptz NOT NULL DEFAULT now(),
  submission_id uuid NOT NULL
);

ALTER TABLE public.check_look_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.check_look_reveal_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.check_look_submissions, public.check_look_reveal_state
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.check_look_submissions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.check_look_reveal_state TO service_role;

CREATE FUNCTION public.check_look_submission_lookup(
  p_user_id uuid, p_idempotency_key text, p_request_hash text
)
RETURNS TABLE(submission_state text, response_status integer, response_body jsonb)
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  RETURN QUERY
  SELECT
    CASE WHEN s.request_hash <> p_request_hash THEN 'conflict' ELSE s.status END,
    s.response_status,
    s.response
  FROM public.check_look_submissions AS s
  WHERE s.user_id = p_user_id
    AND s.idempotency_key = p_idempotency_key
    AND s.expires_at > pg_catalog.now();
END;
$function$;

CREATE FUNCTION public.check_look_submission_claim(
  p_user_id uuid, p_idempotency_key text, p_request_hash text
)
RETURNS TABLE(submission_state text, response_status integer, response_body jsonb)
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_id uuid;
  v_hash text;
  v_status text;
  v_response_status integer;
  v_response jsonb;
BEGIN
  DELETE FROM public.check_look_submissions
  WHERE user_id = p_user_id
    AND idempotency_key = p_idempotency_key
    AND expires_at <= pg_catalog.now();

  INSERT INTO public.check_look_submissions (user_id, idempotency_key, request_hash, status)
  VALUES (p_user_id, p_idempotency_key, p_request_hash, 'pending')
  ON CONFLICT (user_id, idempotency_key) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NOT NULL THEN
    RETURN QUERY SELECT 'claimed'::text, NULL::integer, NULL::jsonb;
    RETURN;
  END IF;

  SELECT s.id, s.request_hash, s.status, s.response_status, s.response
  INTO v_id, v_hash, v_status, v_response_status, v_response
  FROM public.check_look_submissions AS s
  WHERE s.user_id = p_user_id AND s.idempotency_key = p_idempotency_key
  FOR UPDATE;

  IF v_id IS NULL THEN
    RETURN QUERY SELECT 'missing'::text, NULL::integer, NULL::jsonb;
  ELSIF v_hash <> p_request_hash THEN
    RETURN QUERY SELECT 'conflict'::text, NULL::integer, NULL::jsonb;
  ELSE
    RETURN QUERY SELECT v_status, v_response_status, v_response;
  END IF;
END;
$function$;

CREATE FUNCTION public.check_look_submission_release(
  p_user_id uuid, p_idempotency_key text, p_request_hash text
)
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $function$
  DELETE FROM public.check_look_submissions
  WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key
    AND request_hash = p_request_hash AND status = 'pending';
$function$;

CREATE FUNCTION public.check_look_submission_finalize(
  p_user_id uuid,
  p_idempotency_key text,
  p_request_hash text,
  p_response_status integer,
  p_response_body jsonb,
  p_is_premium boolean,
  p_reveal_eligible boolean
)
RETURNS TABLE(submission_state text, response_status integer, response_body jsonb)
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_id uuid;
  v_hash text;
  v_status text;
  v_existing_status integer;
  v_existing_response jsonb;
  v_response jsonb;
  v_inserted integer;
  v_has_reason boolean;
BEGIN
  SELECT s.id, s.request_hash, s.status, s.response_status, s.response
  INTO v_id, v_hash, v_status, v_existing_status, v_existing_response
  FROM public.check_look_submissions AS s
  WHERE s.user_id = p_user_id AND s.idempotency_key = p_idempotency_key
  FOR UPDATE;

  IF v_id IS NULL OR v_hash <> p_request_hash THEN
    RAISE EXCEPTION 'Check My Look submission claim unavailable';
  END IF;
  IF v_status = 'complete' THEN
    RETURN QUERY SELECT 'complete'::text, v_existing_status, v_existing_response;
    RETURN;
  END IF;
  IF p_response_status < 100 OR p_response_status > 599 OR
     pg_catalog.jsonb_typeof(p_response_body) <> 'object' THEN
    RAISE EXCEPTION 'Invalid Check My Look response';
  END IF;

  v_response := p_response_body;
  v_has_reason := p_response_body->>'useLocalCheck' IS DISTINCT FROM 'true'
    AND pg_catalog.jsonb_typeof(p_response_body->'reason') = 'string'
    AND pg_catalog.length(pg_catalog.btrim(p_response_body->>'reason')) > 0;

  IF p_is_premium THEN
    v_response := v_response - 'reasonAccess' - 'askWithheld';
    IF v_has_reason THEN
      v_response := v_response || pg_catalog.jsonb_build_object('reasonAccess', 'premium');
    END IF;
  ELSIF p_reveal_eligible AND v_has_reason
      AND p_response_body->>'verdict' IN ('Works', 'Almost', 'Rethink')
      AND p_response_status = 200 THEN
    INSERT INTO public.check_look_reveal_state (user_id, submission_id)
    VALUES (p_user_id, v_id)
    ON CONFLICT (user_id) DO NOTHING;
    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    IF v_inserted = 1 THEN
      v_response := (v_response - 'reasonAccess' - 'askWithheld')
        || pg_catalog.jsonb_build_object('reasonAccess', 'first-look');
    ELSE
      v_response := (v_response - 'reason' - 'reasonAccess' - 'askWithheld'
        - 'question' - 'missing_fact' - 'swapSuggestion')
        || pg_catalog.jsonb_build_object('reasonAccess', 'locked');
    END IF;
  ELSE
    IF p_response_body->>'useLocalCheck' = 'true' THEN
      v_response := v_response - 'reasonAccess' - 'askWithheld'
        - 'question' - 'missing_fact' - 'swapSuggestion';
    ELSE
      v_response := v_response - 'reason' - 'reasonAccess'
        - 'question' - 'missing_fact' - 'swapSuggestion';
    END IF;
    IF p_response_body->>'verdict' <> 'Can''t judge'
       OR p_response_body->'askWithheld' IS DISTINCT FROM 'true'::jsonb THEN
      v_response := v_response - 'askWithheld';
    END IF;
  END IF;

  UPDATE public.check_look_submissions AS s
  SET status = 'complete', response_status = p_response_status, response = v_response
  WHERE s.id = v_id;

  RETURN QUERY SELECT 'complete'::text, p_response_status, v_response;
END;
$function$;

REVOKE ALL ON FUNCTION
  public.check_look_submission_lookup(uuid, text, text),
  public.check_look_submission_claim(uuid, text, text),
  public.check_look_submission_release(uuid, text, text),
  public.check_look_submission_finalize(uuid, text, text, integer, jsonb, boolean, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.check_look_submission_lookup(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.check_look_submission_claim(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.check_look_submission_release(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION
  public.check_look_submission_finalize(uuid, text, text, integer, jsonb, boolean, boolean)
  TO service_role;

SELECT cron.schedule(
  'check-look-submissions-48-hour-purge',
  '*/15 * * * *',
  $cron$DELETE FROM public.check_look_submissions WHERE expires_at <= now();$cron$
);

COMMENT ON TABLE public.check_look_reveal_state IS
  'Server-only lifetime marker for the account’s first delivered eligible reason.';
COMMENT ON TABLE public.check_look_submissions IS
  'Server-only idempotency responses, retained for 48 hours; exact response bodies are not exposed to clients.';

COMMIT;
