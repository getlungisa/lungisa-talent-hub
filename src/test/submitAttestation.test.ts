import { describe, expect, it, vi } from "vitest";
import { createHandler } from "../../supabase/functions/submit-attestation/handler";
import { validateSubmission } from "../../supabase/functions/submit-attestation/validation";

const valid = {
  name: "  Candidate Name  ",
  whatsapp_number: " +27 82 123 4567 ",
  candidate_consent: true,
};

function setup() {
  const insert = vi.fn().mockResolvedValue("00000000-0000-0000-0000-000000000001");
  const notify = vi.fn().mockResolvedValue(undefined);
  const handler = createHandler({ key: "secret", origin: "https://form.example", insert, notify });
  const request = (body: string, key = "secret", origin = "https://form.example") =>
    handler(new Request("https://api.example/submit", {
      method: "POST", headers: { "x-submit-key": key, origin }, body,
    }));
  return { insert, notify, handler, request };
}

describe("attestation validation", () => {
  it("trims fields, retains raw text exactly, defaults route and drops unknown fields", () => {
    const result = validateSubmission({
      ...valid, trainer_name: " Trainer ", raw_text: "  pasted\n",
      trained_on: " Training ", ignored: "private",
    });
    expect(result.trainer_name).toBe("Trainer");
    expect(result.raw_text).toBe("  pasted\n");
    expect(result.payload).toEqual({
      name: "Candidate Name", whatsapp_number: "+27 82 123 4567", location: null,
      entry_route: "training_school", training_partner_id: null, strengths_summary: null,
      trained_on: "Training", work_history: null, proud_of: null,
    });
    expect(result.candidate_consent).toBe(true);
    expect(Date.parse(result.consent_recorded_at)).not.toBeNaN();
  });

  it.each([
    [{ ...valid, candidate_consent: false }, "candidate_consent"],
    [{ ...valid, candidate_consent: "true" }, "candidate_consent"],
    [{ ...valid, name: " " }, "name"],
    [{ ...valid, whatsapp_number: "not a phone" }, "whatsapp_number"],
    [{ ...valid, whatsapp_number: "123" }, "whatsapp_number"],
    [{ ...valid, training_partner_id: "invalid" }, "training_partner_id"],
    [{ ...valid, location: 42 }, "location"],
    [{ ...valid, trainer_name: ["trainer"] }, "trainer_name"],
    [{ ...valid, raw_text: "x".repeat(10001) }, "raw_text"],
    [{ ...valid, trained_on: "x".repeat(301) }, "trained_on"],
    [{ ...valid, work_history: "x".repeat(401) }, "work_history"],
    [{ ...valid, proud_of: "x".repeat(201) }, "proud_of"],
    [{ ...valid, name: "x\0y" }, "name"],
    [{ ...valid, name: "\ud800" }, "name"],
  ])("rejects invalid input for %s", (body, field) => {
    expect(() => validateSubmission(body)).toThrow(field);
  });

  it("accepts PostgreSQL character-count boundaries, including Unicode", () => {
    expect(validateSubmission({
      ...valid, raw_text: "x".repeat(10000), trained_on: "😀".repeat(300),
      work_history: "x".repeat(400), proud_of: "x".repeat(200),
      training_partner_id: "00000000-0000-0000-0000-000000000001",
    }).payload.trained_on).toHaveLength(600);
  });
});

describe("submit attestation endpoint", () => {
  it("inserts one pending submission and notifies with its id", async () => {
    const { request, insert, notify } = setup();
    const response = await request(JSON.stringify(valid));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(insert).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith("00000000-0000-0000-0000-000000000001");
    expect(response.headers.get("access-control-allow-origin")).toBe("https://form.example");
  });

  it("does not insert for bad keys, missing consent, invalid JSON or oversized bodies", async () => {
    const { handler, request, insert, notify } = setup();
    expect((await handler(new Request("https://api.example/submit", {
      method: "POST", body: JSON.stringify(valid),
    }))).status).toBe(401);
    expect((await request(JSON.stringify(valid), "bad")).status).toBe(401);
    expect((await request(JSON.stringify({ ...valid, candidate_consent: false }))).status).toBe(400);
    expect((await request("{")).status).toBe(400);
    expect((await request(JSON.stringify({ ...valid, ignored: "x".repeat(20 * 1024) }))).status).toBe(400);
    expect(insert).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it("checks byte size even with a misleading content length", async () => {
    const { handler, insert } = setup();
    const response = await handler(new Request("https://api.example/submit", {
      method: "POST", headers: { "x-submit-key": "secret", "content-length": "1" },
      body: JSON.stringify({ ...valid, ignored: "😀".repeat(6000) }),
    }));
    expect(response.status).toBe(400);
    expect(insert).not.toHaveBeenCalled();
  });

  it("handles CORS preflight, disallowed origins and methods", async () => {
    const { handler, request, insert } = setup();
    const preflight = await handler(new Request("https://api.example/submit", {
      method: "OPTIONS", headers: { origin: "https://form.example" },
    }));
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-headers")).toContain("x-submit-key");
    const denied = await request(JSON.stringify(valid), "secret", "https://other.example");
    expect(denied.status).toBe(403);
    expect(denied.headers.get("access-control-allow-origin")).toBeNull();
    expect((await handler(new Request("https://api.example/submit"))).status).toBe(405);
    expect(insert).not.toHaveBeenCalled();
  });

  it("reports notification failure without inviting a duplicate submission", async () => {
    const { request, insert, notify } = setup();
    notify.mockRejectedValue(new Error("network"));
    const response = await request(JSON.stringify(valid));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: "Submission saved, but notification failed; do not resubmit",
      submission_id: "00000000-0000-0000-0000-000000000001",
    });
    expect(insert).toHaveBeenCalledOnce();
  });

  it("does not notify if saving fails", async () => {
    const { request, insert, notify } = setup();
    insert.mockRejectedValue(new Error("database unavailable"));
    const response = await request(JSON.stringify(valid));
    expect(response.status).toBe(500);
    expect(notify).not.toHaveBeenCalled();
  });
});
