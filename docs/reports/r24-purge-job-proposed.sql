-- PROPOSED ONLY: do not apply until the user explicitly approves this exact SQL.
-- The feedback table and its auth.users ON DELETE CASCADE are not modified.

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

GRANT USAGE ON SCHEMA cron TO postgres;
GRANT SELECT ON cron.job, cron.job_run_details TO postgres;

DO $check_feedback_cascade$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS c
    JOIN pg_catalog.pg_attribute AS a
      ON a.attrelid = c.conrelid
     AND a.attnum = ANY (c.conkey)
    WHERE c.conrelid = 'public.check_look_feedback'::regclass
      AND c.confrelid = 'auth.users'::regclass
      AND c.contype = 'f'
      AND c.confdeltype = 'c'
      AND a.attname = 'user_id'
  ) THEN
    RAISE EXCEPTION 'Expected check_look_feedback.user_id ON DELETE CASCADE was not found';
  END IF;
END
$check_feedback_cascade$;

CREATE OR REPLACE FUNCTION public.purge_expired_check_look_feedback()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $purge$
DECLARE
  deleted_count bigint;
BEGIN
  DELETE FROM public.check_look_feedback
  WHERE created_at < statement_timestamp() - interval '12 months';
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RAISE LOG 'check_look_feedback purge succeeded; deleted_rows=%', deleted_count;
  RETURN deleted_count;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'check_look_feedback purge failed; sqlstate=%', SQLSTATE;
    RAISE;
END
$purge$;

REVOKE ALL ON FUNCTION public.purge_expired_check_look_feedback()
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_look_feedback_purge_health()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, cron
AS $health$
  WITH job AS (
    SELECT jobid, active, schedule, command
    FROM cron.job
    WHERE jobname = 'check-look-feedback-12-month-purge'
  ),
  latest_run AS (
    SELECT details.start_time, details.status
    FROM cron.job_run_details AS details
    JOIN job ON job.jobid = details.jobid
    ORDER BY details.start_time DESC
    LIMIT 1
  ),
  purge_function AS (
    SELECT pg_catalog.regexp_replace(
      lower(pg_catalog.pg_get_functiondef(
        'public.purge_expired_check_look_feedback()'::regprocedure
      )),
      '\s+', ' ', 'g'
    ) AS definition
  )
  SELECT jsonb_build_object(
    'scheduled',
    COALESCE((
      SELECT active
        AND schedule = '0 3 * * *'
        AND position('purge_expired_check_look_feedback' IN command) > 0
      FROM job
    ), false),
    'retention_predicate_matches',
    COALESCE((
      SELECT position(
        'where created_at < statement_timestamp() - interval ''12 months'''
        IN definition
      ) > 0
      FROM purge_function
    ), false),
    'last_run_at', (SELECT start_time FROM latest_run),
    'last_run_status', (SELECT status FROM latest_run)
  );
$health$;

REVOKE ALL ON FUNCTION public.check_look_feedback_purge_health()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_look_feedback_purge_health()
  TO service_role;

NOTIFY pgrst, 'reload schema';

SELECT cron.schedule(
  'check-look-feedback-12-month-purge',
  '0 3 * * *',
  'SELECT public.purge_expired_check_look_feedback();'
);
