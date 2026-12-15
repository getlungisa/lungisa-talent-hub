-- Run on a test database after the migration, as a privileged SQL editor role.
-- All fixtures and changes are rolled back. Requires the live-shaped schema.
BEGIN;
DO $$
DECLARE
  cid uuid;
  bid uuid := gen_random_uuid();
  uid uuid := gen_random_uuid();
  token text;
  second_token text;
  expiry timestamptz;
  result jsonb;
  col text;
  share_id uuid;
  first_seen timestamptz;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.profile_shares'::regclass) THEN
    RAISE EXCEPTION 'profile_shares RLS is disabled';
  END IF;
  FOREACH col IN ARRAY ARRAY['id','candidate_id','token_hash','label','expires_at','revoked_at','created_at','view_count','first_viewed_at','last_viewed_at'] LOOP
    IF has_column_privilege('anon', 'public.profile_shares', col, 'SELECT,INSERT,UPDATE,REFERENCES')
      OR has_column_privilege('authenticated', 'public.profile_shares', col, 'SELECT,INSERT,UPDATE,REFERENCES') THEN
      RAISE EXCEPTION 'client can access column %', col;
    END IF;
  END LOOP;
  IF has_table_privilege('anon', 'public.profile_shares', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    OR has_table_privilege('authenticated', 'public.profile_shares', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    OR has_function_privilege('anon', 'public.create_profile_share(uuid,text,integer)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.create_profile_share(uuid,text,integer)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.revoke_profile_share(text)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.revoke_profile_share(text)', 'EXECUTE')
    OR NOT has_function_privilege('service_role', 'public.create_profile_share(uuid,text,integer)', 'EXECUTE')
    OR NOT has_function_privilege('service_role', 'public.revoke_profile_share(text)', 'EXECUTE')
    OR NOT has_function_privilege('anon', 'public.get_shared_profile(text)', 'EXECUTE')
    OR NOT has_function_privilege('authenticated', 'public.get_shared_profile(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'incorrect client grants';
  END IF;
  IF has_function_privilege('anon', 'public.get_shared_profile_video_path(text)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.get_shared_profile_video_path(text)', 'EXECUTE')
    OR NOT has_function_privilege('service_role', 'public.get_shared_profile_video_path(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'incorrect video path function grants';
  END IF;

  INSERT INTO auth.users (id, email) VALUES (uid, uid::text || '@example.test');
  INSERT INTO public.businesses (id, user_id, name, "contact email", status)
  VALUES (bid, uid, 'Test business', 'test@example.test', 'approved');
  INSERT INTO public.candidates (name, whatsapp_number, entry_route, strengths_summary)
  VALUES (E'  Test\tSurname', '0000000000', 'training_school', 'Reliable')
  RETURNING id INTO cid;
  INSERT INTO public.candidate_allocations (candidate_id, status)
  VALUES (cid, 'available') ON CONFLICT (candidate_id) DO NOTHING;
  SELECT s.token, s.expires_at INTO token, expiry
  FROM public.create_profile_share(cid, 'Test business', 14) s;
  IF public.get_shared_profile_video_path(token) IS DISTINCT FROM '{"video_path":null}'::jsonb THEN
    RAISE EXCEPTION 'missing video not handled';
  END IF;
  UPDATE public.candidates SET video_path = 'verification/intro.mp4' WHERE id = cid;
  IF public.get_shared_profile_video_path(token) IS DISTINCT FROM '{"video_path":"verification/intro.mp4"}'::jsonb
    OR public.get_shared_profile_video_path('invalid') IS NOT NULL
    OR public.get_shared_profile_video_path(repeat('x', 43)) IS NOT NULL THEN
    RAISE EXCEPTION 'incorrect video authorization';
  END IF;
  IF token !~ '^[A-Za-z0-9_-]{43}$' OR expiry <= now()
    OR NOT EXISTS (SELECT 1 FROM public.profile_shares WHERE candidate_id = cid
      AND token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex') AND token_hash <> token) THEN
    RAISE EXCEPTION 'incorrect token or expiry';
  END IF;
  EXECUTE 'SET LOCAL ROLE anon';
  result := public.get_shared_profile(token);
  RESET ROLE;
  IF result->>'status' <> 'available' OR result->'profile'->>'first_name' <> 'Test'
    OR result->>'label' <> 'Test business'
    OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(result->'profile') k)
      <> ARRAY['experience_level','first_name','location','proud_of','strengths_summary','trained_on','training_partner','work_history'] THEN
    RAISE EXCEPTION 'unexpected profile: %', result;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profile_shares WHERE candidate_id = cid AND view_count = 1
    AND first_viewed_at IS NOT NULL AND last_viewed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'view was not recorded';
  END IF;
  SELECT first_viewed_at INTO first_seen FROM public.profile_shares WHERE candidate_id = cid;
  UPDATE public.candidate_allocations SET status = 'shortlisted', business_id = bid WHERE candidate_id = cid;
  IF public.get_shared_profile_video_path(token) IS DISTINCT FROM '{"video_path":"verification/intro.mp4"}'::jsonb THEN
    RAISE EXCEPTION 'shortlisted video unavailable';
  END IF;
  EXECUTE 'SET LOCAL ROLE authenticated';
  result := public.get_shared_profile(token);
  RESET ROLE;
  IF result->>'status' <> 'available' OR NOT EXISTS (
    SELECT 1 FROM public.profile_shares WHERE candidate_id = cid AND view_count = 2
      AND first_viewed_at = first_seen AND last_viewed_at >= first_seen
  ) THEN RAISE EXCEPTION 'shortlisted candidate or view count incorrect'; END IF;
  IF public.get_shared_profile(repeat('x', 43)) IS NOT NULL THEN
    RAISE EXCEPTION 'invalid token accepted';
  END IF;
  UPDATE public.candidate_allocations SET status = 'placed',
    business_id = bid WHERE candidate_id = cid;
  IF public.get_shared_profile(token) <> '{"status":"unavailable"}'::jsonb THEN
    RAISE EXCEPTION 'placed candidate exposed';
  END IF;
  IF public.get_shared_profile_video_path(token) IS NOT NULL THEN
    RAISE EXCEPTION 'placed candidate video exposed';
  END IF;
  DELETE FROM public.candidate_allocations WHERE candidate_id = cid;
  IF public.get_shared_profile_video_path(token) IS NOT NULL THEN
    RAISE EXCEPTION 'candidate without allocation video exposed';
  END IF;
  INSERT INTO public.candidate_allocations (candidate_id, status) VALUES (cid, 'available');
  UPDATE public.candidate_allocations SET status = 'available', business_id = NULL WHERE candidate_id = cid;
  UPDATE public.candidates SET is_removed_by_candidate = true WHERE id = cid;
  IF public.get_shared_profile(token) <> '{"status":"unavailable"}'::jsonb THEN
    RAISE EXCEPTION 'removed candidate exposed';
  END IF;
  IF public.get_shared_profile_video_path(token) IS NOT NULL THEN
    RAISE EXCEPTION 'removed candidate video exposed';
  END IF;
  UPDATE public.candidates SET is_removed_by_candidate = false WHERE id = cid;
  UPDATE public.profile_shares SET expires_at = now() WHERE candidate_id = cid;
  IF public.get_shared_profile(token) IS NOT NULL THEN
    RAISE EXCEPTION 'expired token accepted';
  END IF;
  IF public.get_shared_profile_video_path(token) IS NOT NULL THEN
    RAISE EXCEPTION 'expired token exposed video';
  END IF;
  UPDATE public.profile_shares SET expires_at = expiry WHERE candidate_id = cid;
  IF NOT public.revoke_profile_share(token) OR public.get_shared_profile(token) IS NOT NULL THEN
    RAISE EXCEPTION 'revoked token accepted';
  END IF;
  IF public.get_shared_profile_video_path(token) IS NOT NULL THEN
    RAISE EXCEPTION 'revoked token exposed video';
  END IF;
  SELECT s.token INTO second_token FROM public.create_profile_share(cid, NULL) s;
  SELECT id INTO share_id FROM public.profile_shares
  WHERE token_hash = encode(sha256(convert_to(second_token, 'UTF8')), 'hex');
  IF NOT public.revoke_profile_share(share_id::text)
    OR public.get_shared_profile(second_token) IS NOT NULL
    OR public.revoke_profile_share(share_id::text) THEN
    RAISE EXCEPTION 'revocation by id failed';
  END IF;
  BEGIN
    PERFORM public.create_profile_share(cid, NULL, 0);
    RAISE EXCEPTION 'non-positive lifetime accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'p_days must be a positive integer' THEN RAISE; END IF;
  END;
END
$$;
ROLLBACK;
