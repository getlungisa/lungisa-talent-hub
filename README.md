# Welcome to your Lovable project

TODO: Document your project here

## Trainer attestations

Deploy `submit-attestation` and set Supabase secrets `SUBMIT_ATTESTATION_KEY`,
`ATTESTATION_FORM_ORIGIN` (the exact form origin, e.g. `https://form.example`),
`OWNER_ALERT_EMAIL`, and `RESEND_API_KEY`. The function uses Supabase's
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` environment variables. JWT
verification is disabled only for this function.

POST a JSON object with `x-submit-key: <SUBMIT_ATTESTATION_KEY>`. Required
fields are `name`, `whatsapp_number`, and `candidate_consent: true`. Optional
fields are `trainer_name`, `raw_text`, `location`, `entry_route`,
`training_partner_id`, `strengths_summary`, `trained_on`, `work_history`, and
`proud_of`. `entry_route` defaults to `training_school`. `raw_text` is preserved
exactly; other strings are trimmed. Unknown fields are ignored. The body is
limited to 20 KiB and raw text to 10,000 characters.

The shared key is a credential: do not embed it in a public browser form or
commit it to source control. Use a trusted server to hold it. CORS is not an
authentication mechanism and does not prevent non-browser requests.

Review pending rows in the Supabase table editor's `candidate_submissions`
table, including consent and the payload. In the privileged SQL editor, run
`select public.approve_candidate_submission('<id>');` to create the candidate
and available allocation. To reject, run
`select public.reject_candidate_submission('<id>', 'reason');`. Only pending
submissions can be reviewed; approval also requires consent.

If the endpoint reports that a submission was saved but notification failed,
do not resubmit: find the returned submission ID in the table editor and review
it there. A notification failure is logged and cannot undo the saved row.

## Private candidate links

Apply `supabase/migrations/20261215000000_profile_shares.sql` in the Supabase
SQL editor before using the page. It grants only `service_role` access to
creation/revocation; the privileged SQL editor can also call these functions.
The migration assumes the existing live candidate schema, including `name`,
`training_partner_id`, and `is_removed_by_candidate`. Run
`supabase/migrations/20261216000000_shared_profile_video.sql` after the profile
shares and candidate videos migrations. Deploy the `shared-profile-video` edge
function with JWT verification disabled (as configured in `supabase/config.toml`):
`supabase functions deploy shared-profile-video --no-verify-jwt`. It uses the
Supabase-provided `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` and must never
expose the service key to the browser. No storage policy changes are needed.
Run `supabase/tests/profile_shares_verification.sql` on a test database after
applying the migrations; its fixtures are rolled back.

Replace both placeholders in `src/lungisa/lib/shareContact.ts`, then deploy.
The host must honor `public/_redirects` and `public/_headers`: `/p/*` must
serve `share.html`, with noindex, no-referrer and no-store headers. Without the
rewrite, link-preview crawlers may see the ordinary app metadata instead.
Check the deployed URL's HTML and headers before sending any links.

In the privileged SQL editor, substitute the exact full name and label:

```sql
SELECT token, expires_at
FROM public.create_profile_share(
  (SELECT id FROM public.candidates WHERE name = 'Exact candidate name'),
  'Tamboers Winkel',
  14
);
```

An absent name fails and a duplicate name raises an error; resolve duplicates
by using the intended candidate's ID. Copy the token immediately and append it
to `https://app.lungisa.co/p/`. It cannot be recovered from the database.
Treat the full URL as a password: anyone with it can view the profile until it
expires or is revoked, and it may appear in browser history or server logs.

```sql
SELECT public.revoke_profile_share('paste-the-token-or-share-id-here');
```

Revocation returns `true` when an active share was revoked. A valid link stops
returning a profile when the candidate is removed, placed, confirmed, or has
no eligible allocation. Shortlisted and available allocations remain
eligible. Profiles include an intro video when present, using a private storage
URL valid for 10 minutes. A URL already issued remains usable until it expires,
even if the share is revoked or the candidate becomes unavailable in that time.
Review the permitted free-text fields before sharing: they may themselves
contain names or other sensitive information.

## Employer outreach agent

Apply `supabase/migrations/20261220000000_employer_prospects.sql` in the SQL
editor (verify with `supabase/tests/employer_prospects_verification.sql`;
rollback in `supabase/rollback/20261220_employer_prospects_rollback.sql`).

The agent's procedure is `.claude/skills/employer-outreach/SKILL.md`. Each
weekday run finds Cape Town coffee shops and hotels, creates a Gmail draft and
a WhatsApp message for each, and stores them in `employer_prospects`. It never
sends anything: an admin opens `/admin/prospects`, sends each email draft from
Gmail or taps the WhatsApp link (which opens WhatsApp with the message filled
in), then marks the prospect sent. The agent only uses contact details a
business publishes for enquiries, contacts each business once with an opt-out,
and never contacts a business again once it is skipped, not interested or
opted out. Check the outreach wording against POPIA's direct-marketing rules
(section 69) before sending at volume.
