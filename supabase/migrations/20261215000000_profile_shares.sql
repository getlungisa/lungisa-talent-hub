BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TABLE public.profile_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_id uuid NOT NULL REFERENCES public.candidates(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  label text,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  view_count integer NOT NULL DEFAULT 0,
  first_viewed_at timestamptz,
  last_viewed_at timestamptz
);

ALTER TABLE public.profile_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.profile_shares FROM PUBLIC, anon, authenticated;
REVOKE ALL (id, candidate_id, token_hash, label, expires_at, revoked_at,
  created_at, view_count, first_viewed_at, last_viewed_at)
  ON public.profile_shares FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.profile_shares TO service_role;

CREATE FUNCTION public.create_profile_share(
  p_candidate_id uuid, p_label text, p_days integer DEFAULT 14
)
RETURNS TABLE(token text, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_token text;
  v_expires_at timestamptz;
  v_crypto_schema name;
BEGIN
  IF p_days IS NULL OR p_days <= 0 THEN
    RAISE EXCEPTION 'p_days must be a positive integer';
  END IF;

  SELECT n.nspname INTO STRICT v_crypto_schema
  FROM pg_catalog.pg_extension e
  JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
  WHERE e.extname = 'pgcrypto';
  EXECUTE pg_catalog.format(
    'SELECT rtrim(translate(encode(%I.gen_random_bytes(32), ''base64''), ''+/'', ''-_''), ''='')',
    v_crypto_schema
  ) INTO v_token;
  v_expires_at := now() + p_days * interval '1 day';

  INSERT INTO public.profile_shares (candidate_id, token_hash, label, expires_at)
  VALUES (p_candidate_id, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
          nullif(btrim(p_label), ''), v_expires_at);
  RETURN QUERY SELECT v_token, v_expires_at;
END;
$$;

CREATE FUNCTION public.revoke_profile_share(p_token_or_id text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.profile_shares
  SET revoked_at = now()
  WHERE revoked_at IS NULL
    AND (id::text = p_token_or_id
      OR token_hash = encode(sha256(convert_to(p_token_or_id, 'UTF8')), 'hex'));
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.get_shared_profile(p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_share public.profile_shares%ROWTYPE;
  v_profile jsonb;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[A-Za-z0-9_-]{43}$' THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_share FROM public.profile_shares
  WHERE token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    AND revoked_at IS NULL AND expires_at > now()
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
    'first_name', substring(c.name from '[^[:space:]]+'),
    'location', c.location,
    'experience_level', c.experience_level,
    'strengths_summary', c.strengths_summary,
    'trained_on', c.trained_on,
    'work_history', c.work_history,
    'proud_of', c.proud_of,
    'training_partner', b.name
  ) INTO v_profile
  FROM public.candidates c
  LEFT JOIN public.businesses b ON b.id = c.training_partner_id
  WHERE c.id = v_share.candidate_id
    AND c.is_removed_by_candidate = false
    AND EXISTS (
      SELECT 1 FROM public.candidate_allocations a
      WHERE a.candidate_id = c.id AND a.status IN ('available', 'shortlisted')
    );
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'unavailable');
  END IF;

  UPDATE public.profile_shares
  SET view_count = view_count + 1,
      first_viewed_at = coalesce(first_viewed_at, now()),
      last_viewed_at = now()
  WHERE id = v_share.id;
  RETURN jsonb_build_object('status', 'available', 'profile', v_profile,
    'label', v_share.label, 'expires_at', v_share.expires_at);
END;
$$;

REVOKE ALL ON FUNCTION public.create_profile_share(uuid, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_profile_share(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_shared_profile(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_profile_share(uuid, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.revoke_profile_share(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_shared_profile(text) TO anon, authenticated, service_role;

COMMIT;
