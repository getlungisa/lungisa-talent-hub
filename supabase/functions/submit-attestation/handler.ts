import { validateSubmission, type Submission } from "./validation.ts";

type Dependencies = {
  key: string;
  origin: string;
  insert: (submission: Submission) => Promise<string>;
  notify: (id: string) => Promise<void>;
};

const MAX_BYTES = 20 * 1024;

async function readBody(req: Request): Promise<unknown> {
  const length = req.headers.get("content-length");
  if (length && Number(length) > MAX_BYTES) throw new Error("Body must be at most 20 KB");
  if (!req.body) throw new Error("Body must be a JSON object");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BYTES) {
        await reader.cancel();
        throw new Error("Body must be at most 20 KB");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error("Body must be valid UTF-8 JSON");
  }
}

export function createHandler(deps: Dependencies) {
  return async (req: Request): Promise<Response> => {
    const requestOrigin = req.headers.get("origin");
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "Vary": "Origin",
    };
    if (requestOrigin === deps.origin && deps.origin) {
      headers["Access-Control-Allow-Origin"] = deps.origin;
      headers["Access-Control-Allow-Headers"] = "content-type, x-submit-key";
      headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    }
    const json = (body: object, status: number) =>
      new Response(JSON.stringify(body), { status, headers });

    if (!deps.key || !deps.origin) {
      console.error("submit-attestation: missing key or origin configuration");
      return json({ error: "Submission service not configured" }, 500);
    }
    if (requestOrigin && requestOrigin !== deps.origin) return json({ error: "Origin not allowed" }, 403);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
    if (req.headers.get("x-submit-key") !== deps.key) return json({ error: "Unauthorized" }, 401);

    let submission: Submission;
    try {
      submission = validateSubmission(await readBody(req));
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Invalid body" }, 400);
    }

    let id: string;
    try {
      id = await deps.insert(submission);
    } catch (error) {
      console.error("submit-attestation: insert failed", error);
      return json({ error: "Unable to save submission" }, 500);
    }
    try {
      await deps.notify(id);
    } catch (error) {
      console.error("submit-attestation: notification failed for submission", id, error);
      return json({ error: "Submission saved, but notification failed; do not resubmit", submission_id: id }, 502);
    }
    return json({ ok: true }, 200);
  };
}
