-- Run after the employer prospects migration. All fixtures are rolled back.
BEGIN;

DO $$
DECLARE
  failed boolean;
BEGIN
  IF has_table_privilege('authenticated', 'public.employer_prospects', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('anon', 'public.employer_prospects', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_function_privilege('anon', 'public.admin_list_prospects()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.admin_set_prospect_status(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: prospect access granted to client roles';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.employer_prospects'::regclass) THEN
    RAISE EXCEPTION 'FAIL: RLS not enabled';
  END IF;

  INSERT INTO public.employer_prospects
    (dedupe_key, business_name, sector, area, source_url, contact_email, fit_reason)
  VALUES ('example-cafe.co.za', 'Example Cafe', 'coffee_shop', 'Sea Point',
          'https://example-cafe.co.za/contact', 'hello@example-cafe.co.za', 'Fixture');

  BEGIN
    INSERT INTO public.employer_prospects
      (dedupe_key, business_name, sector, area, source_url, contact_email, fit_reason)
    VALUES ('example-cafe.co.za', 'Example Cafe again', 'coffee_shop', 'Sea Point',
            'https://example-cafe.co.za', 'hi@example-cafe.co.za', 'Duplicate');
    failed := false;
  EXCEPTION WHEN unique_violation THEN failed := true;
  END;
  IF NOT failed THEN RAISE EXCEPTION 'FAIL: duplicate prospect accepted'; END IF;

  BEGIN
    INSERT INTO public.employer_prospects
      (dedupe_key, business_name, sector, area, source_url, fit_reason)
    VALUES ('no-contact.co.za', 'No Contact', 'hotel', 'Gardens', 'https://no-contact.co.za', 'Fixture');
    failed := false;
  EXCEPTION WHEN check_violation THEN failed := true;
  END;
  IF NOT failed THEN RAISE EXCEPTION 'FAIL: prospect without contact accepted'; END IF;

  BEGIN
    INSERT INTO public.employer_prospects
      (dedupe_key, business_name, sector, area, source_url, whatsapp_number, fit_reason)
    VALUES ('bad-number.co.za', 'Bad Number', 'hotel', 'Gardens', 'https://bad-number.co.za',
            '+27 82 123 4567', 'Fixture');
    failed := false;
  EXCEPTION WHEN check_violation THEN failed := true;
  END;
  IF NOT failed THEN RAISE EXCEPTION 'FAIL: non-digit WhatsApp number accepted'; END IF;

  -- No auth.uid() here, so the admin check must refuse.
  BEGIN
    PERFORM public.admin_list_prospects();
    failed := false;
  EXCEPTION WHEN insufficient_privilege THEN failed := true;
  END;
  IF NOT failed THEN RAISE EXCEPTION 'FAIL: non-admin listed prospects'; END IF;

  RAISE NOTICE 'PASS: employer prospects verification';
END;
$$;

ROLLBACK;
