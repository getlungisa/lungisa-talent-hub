import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SHARE_EMAIL } from "@/lungisa/lib/shareContact";
import SharedProfile from "./SharedProfile";

const { rpc, invoke } = vi.hoisted(() => ({ rpc: vi.fn(), invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc, functions: { invoke } } }));

const profile = {
  first_name: "Sipho",
  location: "Langa",
  experience_level: "freshly_trained",
  strengths_summary: "Dependable",
  trained_on: "Coffee",
  work_history: "Cafe",
  proud_of: "Graduating",
  training_partner: "Just Grace",
};

function showPage() {
  return render(
    <MemoryRouter initialEntries={["/p/test-token"]}>
      <Routes><Route path="/p/:token" element={<SharedProfile />} /></Routes>
    </MemoryRouter>,
  );
}

describe("SharedProfile", () => {
  beforeEach(() => {
    rpc.mockReset();
    invoke.mockReset().mockResolvedValue({ data: { status: "available", video_url: null }, error: null });
  });

  it("renders the limited profile and a labelled interview message", async () => {
    rpc.mockResolvedValue({ data: { status: "available", profile, label: "Tamboers Winkel", expires_at: "2027-01-15T12:00:00+00:00" }, error: null });
    showPage();
    expect(await screen.findByRole("heading", { name: "Sipho" })).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith("get_shared_profile", { p_token: "test-token" });
    expect(invoke).toHaveBeenCalledWith("shared-profile-video", { body: { token: "test-token" } });
    expect(screen.getByText("Freshly trained")).toBeInTheDocument();
    expect(screen.getByText("Based on Just Grace's trainer assessment")).toBeInTheDocument();
    expect(screen.getByText("Trained on")).toBeInTheDocument();
    expect(screen.getByText("They told us")).toBeInTheDocument();
    expect(screen.getByText("Shared privately. This link is available until 15 January 2027.")).toBeInTheDocument();
    expect(screen.getByText("Shared with Tamboers Winkel")).toBeInTheDocument();
    const url = new URL(screen.getByRole("link", { name: "I'd like to interview Sipho" }).getAttribute("href")!);
    expect(url.searchParams.get("text")).toBe("Hi Neil, I'd like to interview Sipho (shared with Tamboers Winkel).");
    expect(screen.getByRole("link", { name: "or email" })).toHaveAttribute("href", expect.stringContaining(`mailto:${SHARE_EMAIL}`));
    const card = screen.getByRole("link", { name: "I'd like to interview Sipho" }).closest("aside")!;
    expect(within(card).getByRole("heading", { name: "What happens next" })).toBeInTheDocument();
    expect(within(card).getByText("We'll arrange a time that suits you both, usually within 24 hours. Interviews are free during the pilot.")).toBeInTheDocument();
    expect(within(card).getByText("R1,000 on hire. R3,000 at day 90, only if they're still with you.")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "or email" })).toBeInTheDocument();
  });

  it.each([null, { status: "unavailable" }])("uses the same page for unavailable response %s", async (data) => {
    rpc.mockResolvedValue({ data, error: null });
    showPage();
    expect(await screen.findByText(/This link is no longer available/)).toHaveTextContent("This link is no longer available. Please contact Neil at Lungisa.");
    expect(screen.queryByRole("heading", { name: "Sipho" })).not.toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("shows a signed video with controls and no autoplay", async () => {
    rpc.mockResolvedValue({ data: { status: "available", profile, label: null, expires_at: "2027-01-15T12:00:00Z" }, error: null });
    invoke.mockResolvedValue({ data: { status: "available", video_url: "https://example.test/signed-video" }, error: null });
    const { container } = showPage();
    await screen.findByRole("heading", { name: "Sipho" });
    const video = container.querySelector("video")!;
    expect(video).toHaveAttribute("src", "https://example.test/signed-video");
    expect(video).toHaveAttribute("controls");
    expect(video).not.toHaveAttribute("autoplay");
    expect(video).toHaveAttribute("playsinline");
  });

  it("shows the unavailable page if the share becomes invalid before signing", async () => {
    rpc.mockResolvedValue({ data: { status: "available", profile, label: null, expires_at: "2027-01-15T12:00:00Z" }, error: null });
    invoke.mockResolvedValue({ data: { status: "unavailable" }, error: null });
    const { container } = showPage();
    expect(await screen.findByText(/This link is no longer available/)).toBeInTheDocument();
    expect(container.querySelector("video")).not.toBeInTheDocument();
  });

  it("keeps the profile available if video signing fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: { status: "available", profile, label: null, expires_at: "2027-01-15T12:00:00Z" }, error: null });
    invoke.mockResolvedValue({ data: null, error: new Error("storage failure") });
    const { container } = showPage();
    expect(await screen.findByRole("heading", { name: "Sipho" })).toBeInTheDocument();
    expect(container.querySelector("video")).not.toBeInTheDocument();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("omits a missing label and empty sections", async () => {
    rpc.mockResolvedValue({ data: { status: "available", profile: { ...profile, trained_on: null, work_history: null, proud_of: null }, label: null, expires_at: "2027-01-15T12:00:00Z" }, error: null });
    showPage();
    const button = await screen.findByRole("link", { name: "I'd like to interview Sipho" });
    expect(new URL(button.getAttribute("href")!).searchParams.get("text")).toBe("Hi Neil, I'd like to interview Sipho.");
    expect(screen.queryByText("They told us")).not.toBeInTheDocument();
    expect(screen.queryByText(/Shared with/)).not.toBeInTheDocument();
    expect(document.querySelector("video")).not.toBeInTheDocument();
  });

  it("reports a service failure rather than saying the link has expired", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: "service unavailable" } });
    showPage();
    expect(await screen.findByText(/We could not load this profile/)).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
