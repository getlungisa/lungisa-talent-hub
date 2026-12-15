import { describe, expect, it, vi } from "vitest";
import { createHandler } from "../../supabase/functions/shared-profile-video/handler";

const token = "a".repeat(43);
function request(value: unknown) {
  return new Request("https://example.test", { method: "POST", body: JSON.stringify(value) });
}

describe("shared profile video endpoint", () => {
  it("signs only the authorized candidate's private video and returns no path field", async () => {
    const getVideoPath = vi.fn().mockResolvedValue({ video_path: "candidate/intro.mp4" });
    const signVideo = vi.fn().mockResolvedValue("https://example.test/signed");
    const response = await createHandler({ getVideoPath, signVideo })(request({ token }));
    expect(getVideoPath).toHaveBeenCalledWith(token);
    expect(signVideo).toHaveBeenCalledWith("candidate/intro.mp4");
    expect(await response.json()).toEqual({ status: "available", video_url: "https://example.test/signed" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it.each([null, { video_path: null }, { video_path: "" }])("does not sign when authorization returns %s", async (result) => {
    const signVideo = vi.fn();
    const response = await createHandler({ getVideoPath: vi.fn().mockResolvedValue(result), signVideo })(request({ token }));
    expect(await response.json()).toEqual(result === null ? { status: "unavailable" } : { status: "available", video_url: null });
    expect(signVideo).not.toHaveBeenCalled();
  });

  it("rejects malformed tokens without a database lookup", async () => {
    const getVideoPath = vi.fn();
    const signVideo = vi.fn();
    const response = await createHandler({ getVideoPath, signVideo })(request({ token: "invalid" }));
    expect(await response.json()).toEqual({ status: "unavailable" });
    expect(getVideoPath).not.toHaveBeenCalled();
    expect(signVideo).not.toHaveBeenCalled();
  });

  it("does not expose errors or paths when signing fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await createHandler({
      getVideoPath: vi.fn().mockResolvedValue({ video_path: "candidate/intro.mp4" }),
      signVideo: vi.fn().mockRejectedValue(new Error("storage failure")),
    })(request({ token }));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Unable to load video" });
    log.mockRestore();
  });
});
