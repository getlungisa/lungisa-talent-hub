import { supabase } from "@/integrations/supabase/client";

type RpcResult<T> = Promise<{ data: T | null; error: { message?: string } | null }>;

// The generated Supabase types predate these functions; keep the RPC calls
// typed locally (same approach as business.ts).
const rpc = supabase as unknown as {
  rpc: <T = unknown>(fn: string, args?: Record<string, unknown>) => RpcResult<T>;
};

export type ProspectStatus =
  | "drafted" | "contacted" | "replied" | "interested"
  | "not_interested" | "opted_out" | "skipped";

export type Prospect = {
  id: string;
  created_at: string;
  business_name: string;
  sector: "coffee_shop" | "hotel";
  area: string;
  website: string | null;
  source_url: string;
  contact_email: string | null;
  whatsapp_number: string | null;
  fit_reason: string;
  email_subject: string | null;
  gmail_draft_id: string | null;
  whatsapp_message: string | null;
  status: ProspectStatus;
  contacted_at: string | null;
};

export async function fetchProspects(): Promise<Prospect[]> {
  const { data, error } = await rpc.rpc<Prospect[]>("admin_list_prospects");
  if (error) throw new Error(error.message ?? "admin_list_prospects_failed");
  return data ?? [];
}

export async function setProspectStatus(
  prospectId: string,
  status: Exclude<ProspectStatus, "drafted">,
): Promise<void> {
  const { error } = await rpc.rpc("admin_set_prospect_status", {
    p_prospect_id: prospectId,
    p_status: status,
  });
  if (error) throw new Error(error.message ?? "admin_set_prospect_status_failed");
}

// Tap-to-send WhatsApp link: opens a chat with the message filled in; the
// person still presses send. Returns null for anything but a plain
// international number (digits only, no leading 0).
export function whatsappLink(number: string | null, message: string | null): string | null {
  if (!number || !/^[1-9][0-9]{7,14}$/.test(number)) return null;
  const text = message?.trim();
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

// Opens Gmail's drafts folder; the agent's draft is there to review and send.
export const GMAIL_DRAFTS_URL = "https://mail.google.com/mail/u/0/#drafts";

export const SECTOR_LABELS: Record<Prospect["sector"], string> = {
  coffee_shop: "Coffee shop",
  hotel: "Hotel",
};
