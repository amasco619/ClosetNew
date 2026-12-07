-- DRAFT ONLY: run only after separately approved rollback conditions are met.
BEGIN;

DO $rollback$
BEGIN
  IF EXISTS (SELECT 1 FROM public.check_look_reveal_state)
     OR EXISTS (SELECT 1 FROM public.check_look_submissions) THEN
    RAISE EXCEPTION 'Refusing rollback while first-reveal or idempotency data exists';
  END IF;
END;
$rollback$;

SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname = 'check-look-submissions-48-hour-purge';

REVOKE ALL ON FUNCTION
  public.check_look_submission_lookup(uuid, text, text),
  public.check_look_submission_claim(uuid, text, text),
  public.check_look_submission_release(uuid, text, text),
  public.check_look_submission_finalize(uuid, text, text, integer, jsonb, boolean, boolean)
  FROM PUBLIC, anon, authenticated, service_role;

DROP FUNCTION public.check_look_submission_finalize(uuid, text, text, integer, jsonb, boolean, boolean);
DROP FUNCTION public.check_look_submission_release(uuid, text, text);
DROP FUNCTION public.check_look_submission_claim(uuid, text, text);
DROP FUNCTION public.check_look_submission_lookup(uuid, text, text);
DROP TABLE public.check_look_reveal_state;
DROP TABLE public.check_look_submissions;

COMMIT;
