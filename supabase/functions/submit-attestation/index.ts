import { createClient } from "npm:@supabase/supabase-js@2";
import { createHandler } from "./handler.ts";

Deno.serve(createHandler({
  key: Deno.env.get("SUBMIT_ATTESTATION_KEY") ?? "",
  origin: Deno.env.get("ATTESTATION_FORM_ORIGIN") ?? "",
  async insert(submission) {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const ownerEmail = Deno.env.get("OWNER_ALERT_EMAIL")?.trim();
    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (!url || !serviceKey || !ownerEmail || !resendKey) {
      throw new Error("Required Supabase or notification configuration missing");
    }
    const admin = createClient(url, serviceKey);
    const { data, error } = await admin.from("candidate_submissions")
      .insert(submission).select("id").single();
    if (error) throw error;
    return data.id;
  },
  async notify(id) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Lungisa <hi@lungisa.co>",
        to: [Deno.env.get("OWNER_ALERT_EMAIL")?.trim()],
        subject: "New candidate submission pending review",
        html: `<p>A candidate submission is pending review. Submission ID: ${id}</p>`,
      }),
    });
    if (!res.ok) throw new Error(`Resend returned ${res.status}`);
  },
}));
