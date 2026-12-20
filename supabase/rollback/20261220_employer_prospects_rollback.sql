BEGIN;
DROP FUNCTION IF EXISTS public.admin_set_prospect_status(uuid, text);
DROP FUNCTION IF EXISTS public.admin_list_prospects();
DROP TABLE IF EXISTS public.employer_prospects;
COMMIT;
