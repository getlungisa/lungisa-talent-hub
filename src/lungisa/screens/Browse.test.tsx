import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/contexts/AuthContext";
import { Browse } from "./Browse";

const {
  fetchCandidatesMock,
  fetchDashboardShortlistedMock,
  fetchInterviewRequestedCandidateIdsMock,
  authMock,
} = vi.hoisted(() => ({
  fetchCandidatesMock: vi.fn(),
  fetchDashboardShortlistedMock: vi.fn(),
  fetchInterviewRequestedCandidateIdsMock: vi.fn(),
  authMock: {
    onAuthStateChange: vi.fn(() => ({
      data: { subscription: { unsubscribe: vi.fn() } },
    })),
    getSession: vi.fn(() =>
      Promise.resolve({ data: { session: { user: { id: "test-user" } } } }),
    ),
    signOut: vi.fn(),
  },
}));

vi.mock("../lib/dashboard", () => ({
  fetchCandidates: fetchCandidatesMock,
  fetchDashboardShortlisted: fetchDashboardShortlistedMock,
  fetchInterviewRequestedCandidateIds: fetchInterviewRequestedCandidateIdsMock,
  requestCandidateInterview: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: authMock },
}));

vi.mock("../components/CandidateCard", () => ({
  CandidateCard: ({ candidate }: { candidate: { name: string } }) => (
    <div data-testid="candidate-card">{candidate.name}</div>
  ),
}));

vi.mock("../data", () => ({
  candidates: [
    { id: "ayanda", firstName: "Ayanda" },
    { id: "nomvula", firstName: "Nomvula" },
  ],
}));

function Location() {
  const { search } = useLocation();
  return <div data-testid="location">{search}</div>;
}

function renderBrowse(url = "/") {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <AuthProvider>
        <Browse onOpenCandidate={vi.fn()} />
        <Location />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("Browse", () => {
  beforeEach(() => {
    fetchCandidatesMock.mockReset();
    fetchDashboardShortlistedMock.mockReset().mockResolvedValue([]);
    fetchInterviewRequestedCandidateIdsMock.mockReset().mockResolvedValue(new Set());
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a loading state while candidates are loading", async () => {
    fetchCandidatesMock.mockReturnValue(new Promise(() => {}));

    renderBrowse();

    expect(screen.getByRole("heading", { name: "Candidates" })).toHaveClass(
      "text-[28px]",
      "sm:text-[32px]",
      "font-serif",
      "tracking-[-0.01em]",
    );
    await waitFor(() => expect(fetchCandidatesMock).toHaveBeenCalled());
    expect(await screen.findByText("Loading candidates...")).toBeInTheDocument();
  });

  it("shows an error state when candidates fail to load", async () => {
    fetchCandidatesMock.mockRejectedValue(new Error("boom"));

    renderBrowse();

    expect(
      await screen.findByText("We could not load candidates right now. Please try again shortly."),
    ).toBeInTheDocument();
    expect(screen.queryByText("No candidates available yet - we are vetting more this week.")).not.toBeInTheDocument();
    expect(screen.queryByText("Ayanda")).not.toBeInTheDocument();
    expect(screen.queryByText("Nomvula")).not.toBeInTheDocument();
    expect(screen.queryAllByTestId("candidate-card")).toHaveLength(0);
  });

  it("shows an empty state when no candidates are returned", async () => {
    fetchCandidatesMock.mockResolvedValue([]);

    renderBrowse();

    await waitFor(() => expect(fetchCandidatesMock).toHaveBeenCalled());
    expect(
      await screen.findByText("No candidates available yet - we are vetting more this week."),
    ).toBeInTheDocument();
  });

  it("renders fetched candidates when loading succeeds", async () => {
    fetchCandidatesMock.mockResolvedValue([
      { id: "cand-1", name: "Ayanda", location: "Langa, Cape Town" },
    ]);

    renderBrowse();

    expect(await screen.findByText("Ayanda")).toBeInTheDocument();
  });

  it("filters loaded candidates and restores the selected filter from the URL", async () => {
    fetchCandidatesMock.mockResolvedValue([
      { id: "1", name: "Ayanda", experience_level: "freshly_trained" },
      { id: "2", name: "Sipho", experience_level: "experienced" },
      { id: "3", name: "Nomvula", experience_level: null },
    ]);

    const view = renderBrowse("/?demo=1");
    expect(await screen.findByText("Nomvula")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Freshly trained" }));
    expect(screen.getByText("Ayanda")).toBeInTheDocument();
    expect(screen.queryByText("Sipho")).not.toBeInTheDocument();
    expect(screen.queryByText("Nomvula")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Freshly trained" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("location")).toHaveTextContent("?demo=1&experience=freshly_trained");
    expect(fetchCandidatesMock).toHaveBeenCalledTimes(1);

    view.unmount();
    renderBrowse("/?demo=1&experience=freshly_trained");
    expect(await screen.findByText("Ayanda")).toBeInTheDocument();
    expect(screen.queryByText("Nomvula")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Experienced" }));
    expect(screen.getByText("Sipho")).toBeInTheDocument();
    expect(screen.queryByText("Ayanda")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByText("Nomvula")).toBeInTheDocument();
  });

  it("shows a filter-specific empty state when no candidates match", async () => {
    fetchCandidatesMock.mockResolvedValue([{ id: "1", name: "Ayanda", experience_level: null }]);
    renderBrowse("/?experience=experienced");
    expect(await screen.findByText("No candidates match this filter right now.")).toBeInTheDocument();
  });
});
