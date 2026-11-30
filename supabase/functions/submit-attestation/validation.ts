const payloadFields = [
  "name", "whatsapp_number", "location", "entry_route", "training_partner_id",
  "strengths_summary", "trained_on", "work_history", "proud_of",
] as const;

type PayloadField = typeof payloadFields[number];
export type Submission = {
  trainer_name: string | null;
  raw_text: string | null;
  payload: Record<PayloadField, string | null>;
  candidate_consent: true;
  consent_recorded_at: string;
};

const limits: Partial<Record<PayloadField, number>> = {
  trained_on: 300, work_history: 400, proud_of: 200,
};

export function validateSubmission(input: unknown): Submission {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Body must be a JSON object");
  }
  const body = input as Record<string, unknown>;
  if (body.candidate_consent !== true) throw new Error("candidate_consent must be true");

  function text(key: string, max?: number, preserve = false): string | null {
    const value = body[key];
    if (value === undefined || value === null) return null;
    if (typeof value !== "string") throw new Error(`${key} must be a string`);
    if (value.includes("\0") || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value)) {
      throw new Error(`${key} contains an invalid character`);
    }
    const result = preserve ? value : value.trim();
    if (max !== undefined && Array.from(result).length > max) {
      throw new Error(`${key} must be at most ${max} characters`);
    }
    return preserve ? result : result || null;
  }

  const payload = Object.fromEntries(
    payloadFields.map((field) => [field, text(field, limits[field])]),
  ) as Record<PayloadField, string | null>;
  if (!payload.name) throw new Error("name is required");
  if (!payload.whatsapp_number) throw new Error("whatsapp_number is required");
  if (!/^\+?[0-9][0-9 ()-]*$/.test(payload.whatsapp_number) ||
      payload.whatsapp_number.replace(/\D/g, "").length < 7 ||
      payload.whatsapp_number.replace(/\D/g, "").length > 15) {
    throw new Error("whatsapp_number must be a valid phone number");
  }
  if (payload.training_partner_id &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.training_partner_id)) {
    throw new Error("training_partner_id must be a UUID");
  }
  payload.entry_route ||= "training_school";

  return {
    trainer_name: text("trainer_name"),
    raw_text: text("raw_text", 10000, true),
    payload,
    candidate_consent: true,
    consent_recorded_at: new Date().toISOString(),
  };
}
