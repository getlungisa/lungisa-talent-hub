type Dependencies = {
  getVideoPath: (token: string) => Promise<{ video_path: string | null } | null>;
  signVideo: (path: string) => Promise<string>;
};

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
};

export function createHandler(deps: Dependencies) {
  return async (req: Request): Promise<Response> => {
    const json = (body: object, status = 200) =>
      new Response(JSON.stringify(body), { status, headers });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ status: "unavailable" });
    }
    if (!body || typeof body !== "object" || !("token" in body)
      || typeof body.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.token)) {
      return json({ status: "unavailable" });
    }

    try {
      const result = await deps.getVideoPath(body.token);
      if (!result) return json({ status: "unavailable" });
      if (!result.video_path) return json({ status: "available", video_url: null });
      const url = await deps.signVideo(result.video_path);
      return json({ status: "available", video_url: url });
    } catch (error) {
      console.error("shared-profile-video: unable to load video", error);
      return json({ error: "Unable to load video" }, 500);
    }
  };
}
