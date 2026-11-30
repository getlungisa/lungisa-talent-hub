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
