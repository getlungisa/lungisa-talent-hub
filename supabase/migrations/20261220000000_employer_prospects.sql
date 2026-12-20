-- Employer prospects found by the outreach agent (see
-- .claude/skills/employer-outreach/SKILL.md). The agent writes rows with the
-- service role; admins read and update them through the functions below.
-- Nothing here sends messages: email goes out as Gmail drafts that a person
-- sends, and WhatsApp goes out through tap-to-send links a person sends.
BEGIN;

CREATE TABLE public.employer_prospects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Lower-case website domain, or "name|area" when there is no website.
  dedupe_key text NOT NULL UNIQUE CHECK (dedupe_key = lower(btrim(dedupe_key)) AND dedupe_key <> ''),
  business_name text NOT NULL CHECK (btrim(business_name) <> ''),
  sector text NOT NULL CHECK (sector IN ('coffee_shop', 'hotel')),
  area text NOT NULL,
  website text,
  source_url text NOT NULL,
  contact_email text,
  -- Digits only, international format without "+", e.g. 27821234567.
  whatsapp_number text CHECK (whatsapp_number ~ '^[1-9][0-9]{7,14}$'),
  fit_reason text NOT NULL,
  email_subject text,
  email_body text,
  gmail_draft_id text,
  whatsapp_message text CHECK (char_length(whatsapp_message) <= 1000),
  status text NOT NULL DEFAULT 'drafted' CHECK (status IN (
    'drafted', 'contacted', 'replied', 'interested', 'not_interested', 'opted_out', 'skipped'
  )),
  contacted_at timestamptz,
  notes text,
  CHECK (contact_email IS NOT NULL OR whatsapp_number IS NOT NULL)
);

ALTER TABLE public.employer_prospects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.employer_prospects FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.employer_prospects TO service_role;

CREATE FUNCTION public.admin_list_prospects()
RETURNS TABLE (
  id uuid, created_at timestamptz, business_name text, sector text, area text,
  website text, source_url text, contact_email text, whatsapp_number text,
  fit_reason text, email_subject text, gmail_draft_id text,
  whatsapp_message text, status text, contacted_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.current_user_is_admin() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT p.id, p.created_at, p.business_name, p.sector, p.area, p.website,
         p.source_url, p.contact_email, p.whatsapp_number, p.fit_reason,
         p.email_subject, p.gmail_draft_id, p.whatsapp_message, p.status,
         p.contacted_at
  FROM public.employer_prospects p
  WHERE p.status IN ('drafted', 'contacted', 'replied', 'interested')
  ORDER BY (p.status = 'drafted') DESC, p.created_at DESC;
END;
$$;

CREATE FUNCTION public.admin_set_prospect_status(p_prospect_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.current_user_is_admin() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('contacted', 'replied', 'interested', 'not_interested', 'opted_out', 'skipped') THEN
    RAISE EXCEPTION 'invalid_status';
  END IF;

  UPDATE public.employer_prospects
  SET status = p_status,
      contacted_at = CASE WHEN p_status = 'contacted' THEN coalesce(contacted_at, now()) ELSE contacted_at END,
      updated_at = now()
  WHERE id = p_prospect_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'prospect_not_found';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_prospects() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_set_prospect_status(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_prospects() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_prospect_status(uuid, text) TO authenticated;

COMMIT;
