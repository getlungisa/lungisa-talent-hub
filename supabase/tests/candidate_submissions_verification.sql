-- Run against the live-shaped schema after the candidate submissions migration.
-- All fixtures are rolled back.
BEGIN;

DO $$
DECLARE
  sid uuid;
  cid uuid;
  other_id uuid;
  n bigint;
  denied boolean;
BEGIN
  IF has_table_privilege('authenticated', 'public.candidate_submissions', 'SELECT')
     OR has_table_privilege('anon', 'public.candidate_submissions', 'SELECT')
     OR has_table_privilege('authenticated', 'public.candidate_submissions', 'INSERT,UPDATE,DELETE')
     OR has_table_privilege('anon', 'public.candidate_submissions', 'INSERT,UPDATE,DELETE')
     OR has_function_privilege('authenticated', 'public.approve_candidate_submission(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.approve_candidate_submission(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.reject_candidate_submission(uuid,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.reject_candidate_submission(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: submission access granted to client roles';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.candidate_submissions'::regclass)
     OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'candidate_submissions') THEN
    RAISE EXCEPTION 'FAIL: submission RLS configuration';
  END IF;
  IF has_column_privilege('authenticated', 'public.candidates', 'whatsapp_number', 'SELECT') THEN
    RAISE EXCEPTION 'FAIL: authenticated can read whatsapp_number';
  END IF;

  INSERT INTO public.candidate_submissions (payload, candidate_consent, raw_text)
  VALUES ('{"name":" Test Candidate ","whatsapp_number":" 0123456789 ","location":"Cape Town","strengths_summary":"Reliable","trained_on":"Coffee","work_history":"Cafe","proud_of":"Training"}', true, 'raw')
  RETURNING id INTO sid;
  cid := public.approve_candidate_submission(sid);
  IF NOT EXISTS (
    SELECT 1 FROM public.candidates WHERE id = cid AND name = 'Test Candidate'
      AND whatsapp_number = '0123456789' AND entry_route = 'training_school'
      AND location = 'Cape Town' AND strengths_summary = 'Reliable'
      AND trained_on = 'Coffee' AND work_history = 'Cafe' AND proud_of = 'Training'
  ) THEN RAISE EXCEPTION 'FAIL: candidate fields'; END IF;
  SELECT count(*) INTO n FROM public.candidate_allocations
  WHERE candidate_id = cid AND status = 'available' AND business_id IS NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: allocation'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.candidate_submissions
                 WHERE id = sid AND status = 'approved' AND candidate_id = cid AND reviewed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FAIL: submission approval'; END IF;

  denied := false;
  BEGIN
    PERFORM public.approve_candidate_submission(sid);
  EXCEPTION WHEN raise_exception THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: duplicate approval'; END IF;
  SELECT count(*) INTO n FROM public.candidates WHERE name = 'Test Candidate' AND whatsapp_number = '0123456789';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: duplicate candidate'; END IF;

  INSERT INTO public.candidate_submissions (payload, candidate_consent)
  VALUES ('{"name":"No Consent","whatsapp_number":"0123456789"}', false) RETURNING id INTO other_id;
  denied := false;
  BEGIN
    PERFORM public.approve_candidate_submission(other_id);
  EXCEPTION WHEN raise_exception THEN denied := true;
  END;
  IF NOT denied OR NOT EXISTS (SELECT 1 FROM public.candidate_submissions WHERE id = other_id AND status = 'pending') THEN
    RAISE EXCEPTION 'FAIL: consent check'; END IF;
  PERFORM public.reject_candidate_submission(other_id, 'Not suitable');
  IF NOT EXISTS (SELECT 1 FROM public.candidate_submissions WHERE id = other_id
                 AND status = 'rejected' AND reject_reason = 'Not suitable' AND reviewed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FAIL: rejection'; END IF;
  denied := false;
  BEGIN
    PERFORM public.approve_candidate_submission(other_id);
  EXCEPTION WHEN raise_exception THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: approved rejected submission'; END IF;
  denied := false;
  BEGIN
    PERFORM public.reject_candidate_submission(other_id, 'Again');
  EXCEPTION WHEN raise_exception THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: duplicate rejection'; END IF;

  INSERT INTO public.candidate_submissions (payload, candidate_consent)
  VALUES ('{"name":" ","whatsapp_number":"0123456789"}', true) RETURNING id INTO other_id;
  denied := false;
  BEGIN
    PERFORM public.approve_candidate_submission(other_id);
  EXCEPTION WHEN raise_exception THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: blank name accepted'; END IF;

  INSERT INTO public.candidate_submissions (payload, candidate_consent)
  VALUES (jsonb_build_object('name', 'Over Limit', 'whatsapp_number', '0123456789', 'proud_of', repeat('x', 201)), true)
  RETURNING id INTO other_id;
  denied := false;
  BEGIN
    PERFORM public.approve_candidate_submission(other_id);
  EXCEPTION WHEN check_violation THEN denied := true;
  END;
  IF NOT denied OR NOT EXISTS (SELECT 1 FROM public.candidate_submissions WHERE id = other_id AND status = 'pending')
     OR EXISTS (SELECT 1 FROM public.candidates WHERE name = 'Over Limit') THEN
    RAISE EXCEPTION 'FAIL: approval must roll back on candidate constraint failure'; END IF;
END
$$;

SELECT 'CANDIDATE SUBMISSION CHECKS PASSED' AS result;
ROLLBACK;
