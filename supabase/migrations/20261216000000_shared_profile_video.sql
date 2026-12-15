BEGIN;

-- Only the trusted signing function may obtain the object path.
CREATE FUNCTION public.get_shared_profile_video_path(p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_path text;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[A-Za-z0-9_-]{43}$' THEN
    RETURN NULL;
  END IF;

  SELECT c.video_path INTO v_path
  FROM public.profile_shares s
  JOIN public.candidates c ON c.id = s.candidate_id
  WHERE s.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    AND s.revoked_at IS NULL AND s.expires_at > now()
    AND c.is_removed_by_candidate = false
    AND EXISTS (
      SELECT 1 FROM public.candidate_allocations a
      WHERE a.candidate_id = c.id AND a.status IN ('available', 'shortlisted')
    );
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object('video_path', v_path);
END;
$$;

REVOKE ALL ON FUNCTION public.get_shared_profile_video_path(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_shared_profile_video_path(text) TO service_role;

COMMIT;
