BEGIN;

CREATE TABLE public.candidate_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  trainer_name text,
  raw_text text CHECK (char_length(raw_text) <= 10000),
  payload jsonb NOT NULL,
  candidate_consent boolean NOT NULL,
  consent_recorded_at timestamptz,
  reviewed_at timestamptz,
  candidate_id uuid REFERENCES public.candidates(id),
  reject_reason text
);

ALTER TABLE public.candidate_submissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.candidate_submissions FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.candidate_submissions TO service_role;

CREATE FUNCTION public.approve_candidate_submission(submission_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  submission public.candidate_submissions%ROWTYPE;
  new_candidate_id uuid;
BEGIN
  SELECT * INTO submission
  FROM public.candidate_submissions
  WHERE id = submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Candidate submission not found';
  END IF;
  IF submission.status <> 'pending' THEN
    RAISE EXCEPTION 'Candidate submission is not pending';
  END IF;
  IF NOT submission.candidate_consent THEN
    RAISE EXCEPTION 'Candidate consent is required';
  END IF;
  IF nullif(btrim(submission.payload->>'name'), '') IS NULL
     OR nullif(btrim(submission.payload->>'whatsapp_number'), '') IS NULL THEN
    RAISE EXCEPTION 'Candidate name and whatsapp_number are required';
  END IF;

  INSERT INTO public.candidates (
    name, whatsapp_number, location, entry_route, training_partner_id,
    strengths_summary, trained_on, work_history, proud_of
  ) VALUES (
    btrim(submission.payload->>'name'),
    btrim(submission.payload->>'whatsapp_number'),
    submission.payload->>'location',
    coalesce(nullif(btrim(submission.payload->>'entry_route'), ''), 'training_school'),
    nullif(submission.payload->>'training_partner_id', '')::uuid,
    submission.payload->>'strengths_summary',
    submission.payload->>'trained_on',
    submission.payload->>'work_history',
    submission.payload->>'proud_of'
  ) RETURNING id INTO new_candidate_id;

  INSERT INTO public.candidate_allocations (candidate_id, status)
  VALUES (new_candidate_id, 'available')
  ON CONFLICT (candidate_id) DO NOTHING;

  UPDATE public.candidate_submissions
  SET status = 'approved', candidate_id = new_candidate_id, reviewed_at = now()
  WHERE id = submission_id;

  RETURN new_candidate_id;
END;
$$;

CREATE FUNCTION public.reject_candidate_submission(submission_id uuid, reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  UPDATE public.candidate_submissions
  SET status = 'rejected', reject_reason = reason, reviewed_at = now()
  WHERE id = submission_id AND status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Candidate submission not found or not pending';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_candidate_submission(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reject_candidate_submission(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_candidate_submission(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.reject_candidate_submission(uuid, text) TO service_role;

COMMIT;
