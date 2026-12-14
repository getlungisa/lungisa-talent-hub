import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import Index from "./Index";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/lungisa/store", () => ({ LungisaProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/lungisa/components/Shell", () => ({ Shell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/lungisa/screens/Dashboard", () => ({ Dashboard: () => <div>Dashboard screen</div> }));
vi.mock("@/lungisa/screens/Browse", () => ({ Browse: () => <div>Candidates screen</div> }));
vi.mock("@/lungisa/screens/Activity", () => ({ Activity: () => null }));
vi.mock("@/lungisa/screens/Placements", () => ({ Placements: () => null }));
vi.mock("@/lungisa/screens/CandidateDetail", () => ({ CandidateDetail: () => null, CandidateInterviewBar: () => null }));
vi.mock("@/lungisa/lib/dashboard", () => ({ fetchBusiness: vi.fn(), requestCandidateInterview: vi.fn() }));

describe("Index", () => {
  it.each(["all", "freshly_trained", "experienced"])("restores Candidates on refresh with experience=%s", async (experience) => {
    render(<MemoryRouter initialEntries={[`/?experience=${experience}`]}><Index /></MemoryRouter>);
    expect(await screen.findByText("Candidates screen")).toBeInTheDocument();
  });

  it("opens the dashboard without an experience filter", async () => {
    render(<MemoryRouter initialEntries={["/"]}><Index /></MemoryRouter>);
    expect(await screen.findByText("Dashboard screen")).toBeInTheDocument();
  });
});
