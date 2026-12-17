import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CandidateCard } from "./CandidateCard";

const { toggleMock, authMock, toastMock, onChanged } = vi.hoisted(() => ({
  toggleMock: vi.fn(), authMock: vi.fn(), toastMock: vi.fn(), onChanged: vi.fn(),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: authMock }));
vi.mock("sonner", () => ({ toast: { error: toastMock } }));
vi.mock("../lib/dashboard", () => ({ toggleCandidateShortlist: toggleMock }));
vi.mock("./Avatar", () => ({ Avatar: ({ name }: { name: string }) => <div>{name}</div> }));
vi.mock("./CandidateVideo", () => ({ CandidateVideo: () => <video data-testid="candidate-video" /> }));

const candidate = {
  id: "candidate-1", name: "Ayanda", location: "Langa, Cape Town",
  experience_level: null,
  strengths_summary: null, training_partner_id: null, training_partner: null, reference_note: null,
};
const props = { candidate, onOpen: vi.fn(), isShortlisted: false, isRequested: false,
  onShortlistChanged: onChanged, onInterviewRequested: vi.fn(async () => true) };

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

describe("CandidateCard shortlist interactions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMock.mockReturnValue({ user: { id: "user-1" } });
  });

  describe("CandidateCard profile preview", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      authMock.mockReturnValue({ user: { id: "user-1" } });
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("clamps summary and work history while keeping omitted sections in the full profile", () => {
      render(<CandidateCard {...props} candidate={{
        ...candidate, strengths_summary: "A short summary", trained_on: "Training",
        work_history: "Experience", proud_of: "Achievement",
      }} />);

      expect(screen.getByText("A short summary")).toHaveClass("line-clamp-2");
      expect(screen.getByText("Experience")).toHaveClass("line-clamp-2");
      expect(screen.queryByText("Training")).not.toBeInTheDocument();
      expect(screen.queryByText("Achievement")).not.toBeInTheDocument();
      expect(screen.queryByText("Trained on")).not.toBeInTheDocument();
      expect(screen.queryByText("Proud of")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Read full profile" })).toBeInTheDocument();
    });

    it("updates the link when overflow changes with the viewport", () => {
      let overflowing = false;
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(48);
      vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(() => overflowing ? 72 : 48);
      render(<CandidateCard {...props} candidate={{ ...candidate, strengths_summary: "Summary" }} />);
      expect(screen.queryByRole("button", { name: "Read full profile" })).not.toBeInTheDocument();

      overflowing = true;
      fireEvent(window, new Event("resize"));
      expect(screen.getByRole("button", { name: "Read full profile" })).toBeInTheDocument();
      overflowing = false;
      fireEvent(window, new Event("resize"));
      expect(screen.queryByRole("button", { name: "Read full profile" })).not.toBeInTheDocument();
    });

    it("reserves inaccessible space for an absent profile link and interview notice", () => {
      render(<CandidateCard {...props} />);

      expect(screen.queryByRole("button", { name: "Read full profile" })).not.toBeInTheDocument();
      expect(screen.getByText("Read full profile")).toHaveAttribute("aria-hidden", "true");
      expect(screen.getByText("We'll be in touch within 24 hours.")).toHaveAttribute("aria-hidden", "true");
    });

    it("opens the unclamped profile and returns focus on Escape", async () => {
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(48);
      vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(72);
      render(<CandidateCard {...props} candidate={{
        ...candidate, strengths_summary: "Full summary", trained_on: "Full training",
        work_history: "Full work history", proud_of: "Full achievement",
        reference_note: "Reference note", video_path: "intro.mp4",
      }} />);

      const trigger = screen.getByRole("button", { name: "Read full profile" });
      act(() => trigger.focus());
      fireEvent.click(trigger);
      const dialog = await screen.findByRole("dialog", { name: "Ayanda" });
      expect(dialog.contains(document.activeElement)).toBe(true);
      for (const text of ["Full summary", "Full training", "Full work history", "Full achievement", "Reference note"]) {
        expect(within(dialog).getByText(text)).not.toHaveClass("line-clamp-2");
        expect(within(dialog).getByText(text)).not.toHaveClass("line-clamp-3");
      }
      expect(within(dialog).getByTestId("candidate-video")).toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: "Request interview" })).toBeInTheDocument();
      toggleMock.mockResolvedValue(true);
      fireEvent.click(within(dialog).getByRole("button", { name: "Save to shortlist" }));
      await waitFor(() => expect(onChanged).toHaveBeenCalledWith(candidate.id, true));
      fireEvent.click(within(dialog).getByRole("button", { name: "Request interview" }));
      expect(props.onInterviewRequested).toHaveBeenCalledWith(candidate.id);
      expect(props.onOpen).not.toHaveBeenCalled();
      fireEvent.keyDown(document, { key: "Escape" });
      await waitFor(() => expect(trigger).toHaveFocus());
    });

    it.each([
      { reference_note: "A reference" },
      { video_path: "intro.mp4" },
      { trained_on: "Training" },
      { proud_of: "Achievement" },
    ])("offers the dialog when extra content is present", (extra) => {
      render(<CandidateCard {...props} candidate={{ ...candidate, ...extra }} />);
      expect(screen.getByRole("button", { name: "Read full profile" })).toBeInTheDocument();
    });

    it("omits empty profile sections from the dialog", async () => {
      render(<CandidateCard {...props} candidate={{ ...candidate, reference_note: "A reference", trained_on: "   " }} />);
      fireEvent.click(screen.getByRole("button", { name: "Read full profile" }));
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).queryByText("Trained on")).not.toBeInTheDocument();
      expect(within(dialog).queryByText("Work history")).not.toBeInTheDocument();
      expect(within(dialog).queryByText("Proud of")).not.toBeInTheDocument();
      expect(within(dialog).queryByText("What stood out")).not.toBeInTheDocument();
    });
  });

  it("renders the candidate location exactly once", () => {
    render(<CandidateCard {...props} />);

    expect(screen.getAllByText("Langa, Cape Town")).toHaveLength(1);
  });

  it.each([null, "", "   "])("omits a blank location %s", (location) => {
    render(<CandidateCard {...props} candidate={{ ...candidate, location }} />);
    expect(screen.queryByText("Location not provided")).not.toBeInTheDocument();
    expect(screen.getByRole("article")).toHaveAttribute("aria-label", "Ayanda");
  });

  it.each([
    ["freshly_trained", "Freshly trained"],
    ["experienced", "Experienced"],
    [null, null],
  ] as const)("shows the experience label %s when present", (level, label) => {
    render(<CandidateCard {...props} candidate={{ ...candidate, experience_level: level }} />);
    if (label) expect(screen.getByText(label)).toBeInTheDocument();
    else {
      expect(screen.queryByText("Freshly trained")).not.toBeInTheDocument();
      expect(screen.queryByText("Experienced")).not.toBeInTheDocument();
    }
  });

  it("shows a video marker without rendering a player on the card", () => {
    render(<CandidateCard {...props} candidate={{ ...candidate, video_path: "intro.mp4" }} />);
    expect(screen.getByText("Video")).toBeInTheDocument();
    expect(screen.queryByTestId("candidate-video")).not.toBeInTheDocument();
    expect(document.querySelector("video")).not.toBeInTheDocument();
  });

  it.each([undefined, null, ""])("omits the video marker when video path is %s", (video_path) => {
    render(<CandidateCard {...props} candidate={{ ...candidate, video_path }} />);
    expect(screen.queryByText("Video")).not.toBeInTheDocument();
  });

  it("updates the parent only after the shortlist request succeeds", async () => {
    const pending = deferred<boolean>();
    toggleMock.mockReturnValue(pending.promise);
    render(<CandidateCard {...props} />);
    const button = screen.getByRole("button", { name: "Save to shortlist" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button).toHaveTextContent("");
    expect(button.querySelector("svg")).toBeInTheDocument();
    fireEvent.click(button);
    expect(toggleMock).toHaveBeenCalledWith({ id: "user-1" }, candidate.id, false);
    expect(props.onOpen).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
    await act(async () => { pending.resolve(true); await pending.promise; });
    expect(onChanged).toHaveBeenCalledWith(candidate.id, true);
  });

  it("prevents repeated clicks while a request is pending", async () => {
    const pending = deferred<boolean>();
    toggleMock.mockReturnValue(pending.promise);
    render(<CandidateCard {...props} />);
    const button = screen.getByRole("button", { name: "Save to shortlist" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(toggleMock).toHaveBeenCalledTimes(1);
    await act(async () => { pending.resolve(true); await pending.promise; });
  });

  it("uses the saved state when removing a candidate", async () => {
    toggleMock.mockResolvedValue(false);
    render(<CandidateCard {...props} isShortlisted />);
    fireEvent.click(screen.getByRole("button", { name: "Remove from shortlist" }));
    await waitFor(() => expect(toggleMock).toHaveBeenCalledWith({ id: "user-1" }, candidate.id, true));
    expect(onChanged).toHaveBeenCalledWith(candidate.id, false);
  });

  it("explains when the candidate was claimed elsewhere", async () => {
    toggleMock.mockRejectedValue(new Error("candidate_already_claimed"));
    render(<CandidateCard {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Save to shortlist" }));
    await waitFor(() => expect(toastMock).toHaveBeenCalledWith("Candidate no longer available", {
      description: "The candidate is no longer available and was not added to your shortlist.",
    }));
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("shows an error without updating the shortlist when the request fails", async () => {
    toggleMock.mockRejectedValue(new Error("offline"));
    render(<CandidateCard {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Save to shortlist" }));
    await waitFor(() => expect(toastMock).toHaveBeenCalledWith("Couldn't update shortlist", { description: "Please try again." }));
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("does not request a change without a signed-in user", async () => {
    authMock.mockReturnValue({ user: null });
    render(<CandidateCard {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Save to shortlist" }));
    expect(toggleMock).not.toHaveBeenCalled();
    expect(toastMock).toHaveBeenCalledWith("Couldn't update shortlist", { description: "Please try again." });
  });

  it("shows a strengths summary preview when it is non-empty", () => {
    render(
      <CandidateCard
        {...props}
        candidate={{
          ...candidate,
          strengths_summary: "  Calm under pressure and consistently warm with customers.  ",
        }}
      />,
    );

    expect(
      screen.getByText("Calm under pressure and consistently warm with customers."),
    ).toBeInTheDocument();
  });

  it("omits the strengths summary preview when it is blank", () => {
    render(
      <CandidateCard
        {...props}
        candidate={{
          ...candidate,
          strengths_summary: "   ",
        }}
      />,
    );

    expect(
      screen.queryByText(/Calm under pressure and consistently warm with customers\./),
    ).not.toBeInTheDocument();
  });
});
