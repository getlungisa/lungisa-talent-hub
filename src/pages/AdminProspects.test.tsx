import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminProspects from "./AdminProspects";

const { fetchIsAdminMock, fetchProspectsMock, setStatusMock, auth } = vi.hoisted(() => ({
  auth: { user: { id: "admin" } },
  fetchIsAdminMock: vi.fn(),
  fetchProspectsMock: vi.fn(),
  setStatusMock: vi.fn(),
}));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/lungisa/lib/business", () => ({ fetchIsAdmin: fetchIsAdminMock }));
vi.mock("@/lungisa/lib/prospects", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lungisa/lib/prospects")>()),
  fetchProspects: fetchProspectsMock,
  setProspectStatus: setStatusMock,
}));

const prospect = {
  id: "p1",
  created_at: new Date().toISOString(),
  business_name: "<img src=x onerror=alert(1)> Roastery",
  sector: "coffee_shop",
  area: "Woodstock",
  website: "javascript:alert(1)",
  source_url: "https://roastery.example/contact",
  contact_email: "hello@roastery.example",
  whatsapp_number: "27821234567",
  fit_reason: "Hiring baristas for a second branch",
  email_subject: "Trained baristas for your new branch",
  gmail_draft_id: "r-123",
  whatsapp_message: "Hi, it's Neil from Lungisa",
  status: "drafted",
  contacted_at: null,
};

describe("AdminProspects", () => {
  beforeEach(() => {
    fetchIsAdminMock.mockReset().mockResolvedValue(true);
    fetchProspectsMock.mockReset().mockResolvedValue([prospect]);
    setStatusMock.mockReset().mockResolvedValue(undefined);
  });

  it("does not list prospects for non-admins", async () => {
    fetchIsAdminMock.mockResolvedValue(false);
    render(<AdminProspects />);
    await screen.findByText("Page not found.");
    expect(fetchProspectsMock).not.toHaveBeenCalled();
  });

  it("shows send links and keeps untrusted text inert", async () => {
    render(<AdminProspects />);
    await screen.findByText(prospect.business_name);
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText("javascript:alert(1)").closest("a")).toBeNull();
    expect(screen.getByRole("link", { name: "Send on WhatsApp" })).toHaveAttribute(
      "href", "https://wa.me/27821234567?text=Hi%2C%20it's%20Neil%20from%20Lungisa",
    );
    expect(screen.getByRole("link", { name: "Open email draft" })).toHaveAttribute(
      "href", "https://mail.google.com/mail/u/0/#drafts",
    );
  });

  it("marks a prospect sent and moves it to the next actions", async () => {
    render(<AdminProspects />);
    fireEvent.click(await screen.findByRole("button", { name: "Mark sent" }));
    await waitFor(() => expect(setStatusMock).toHaveBeenCalledWith("p1", "contacted"));
    expect(await screen.findByRole("button", { name: "Replied" })).toBeInTheDocument();
    expect(screen.getByText("Contacted")).toBeInTheDocument();
  });

  it("removes skipped prospects from the list", async () => {
    render(<AdminProspects />);
    fireEvent.click(await screen.findByRole("button", { name: "Skip" }));
    await waitFor(() => expect(screen.queryByText(prospect.business_name)).toBeNull());
  });

  it("shows an error and keeps the prospect when the update fails", async () => {
    setStatusMock.mockRejectedValue(new Error("nope"));
    render(<AdminProspects />);
    fireEvent.click(await screen.findByRole("button", { name: "Skip" }));
    await screen.findByText("That didn't work. Please try again.");
    expect(screen.getByText(prospect.business_name)).toBeInTheDocument();
  });
});
